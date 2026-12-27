"""Application Web Application Firewall (WAF) blocking SQLi, XSS, traversal & scanners."""

from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import unquote_plus

from fastapi import Request

_SENSITIVE_SKIP_KEYS = {
    "password",
    "new_password",
    "current_password",
    "id_token",
    "parent_google_id_token",
    "refresh_token",
    "upi_qr_image",
}

_SCANNER_UA_RE = re.compile(
    r"(sqlmap|nikto|nmap|masscan|gobuster|dirbuster|wpscan|acunetix|zgrab|nessus|openvas)",
    re.IGNORECASE,
)

_ATTACK_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "SQLI",
        re.compile(
            r"(?i)(\bunion\b\s+(all\s+)?\bselect\b|\bor\b\s+1\s*=\s*1|\band\b\s+1\s*=\s*1"
            r"|;\s*(drop|truncate|alter|delete)\s+table\b|\b(sleep|pg_sleep|benchmark)\s*\()"
        ),
    ),
    (
        "XSS",
        re.compile(
            r"(?i)(<\s*script\b|javascript\s*:|on(error|load|click|mouseover)\s*=|<\s*iframe\b)"
        ),
    ),
    (
        "PATH_TRAVERSAL",
        re.compile(r"(?i)(\.\./|\.\.\\|%2e%2e|%252e|/etc/passwd|/proc/self/environ)"),
    ),
    (
        "INJECTION",
        re.compile(r"(?i)(\$\{jndi:|<\?php|\b__import__\s*\()"),
    ),
)


def inspect_text_for_attacks(text: str) -> str | None:
    """Return attack rule name if suspicious payload is detected, else None."""
    if not text:
        return None
    if "\x00" in text:
        return "NULL_BYTE"
    for rule_name, pattern in _ATTACK_PATTERNS:
        if pattern.search(text):
            return rule_name
    return None


def _inspect_json_node(node: Any) -> str | None:
    if isinstance(node, dict):
        for key, value in node.items():
            key_str = str(key)
            if key_str.startswith("$"):
                return "NOSQL_OPERATOR"
            if key_str in _SENSITIVE_SKIP_KEYS:
                if isinstance(value, str) and "\x00" in value:
                    return "NULL_BYTE"
                if key_str == "upi_qr_image" and isinstance(value, str) and "<script" in value.lower():
                    return "XSS"
                continue
            hit = _inspect_json_node(value)
            if hit:
                return hit
        return None
    if isinstance(node, list):
        for item in node:
            hit = _inspect_json_node(item)
            if hit:
                return hit
        return None
    if isinstance(node, str):
        return inspect_text_for_attacks(node)
    return None


def inspect_request_waf(request: Request, body_bytes: bytes | None = None) -> str | None:
    """Inspect request line, headers, query string, and body for malicious patterns."""
    ua = request.headers.get("user-agent", "")
    if ua and _SCANNER_UA_RE.search(ua):
        return "SCANNER_USER_AGENT"

    raw_target = f"{unquote_plus(request.url.path)} {unquote_plus(request.url.query)}"
    target_hit = inspect_text_for_attacks(raw_target)
    if target_hit:
        return f"URI_{target_hit}"

    for hdr in ("x-forwarded-host", "referer"):
        hdr_val = request.headers.get(hdr, "")
        if hdr_val:
            hdr_hit = inspect_text_for_attacks(unquote_plus(hdr_val))
            if hdr_hit:
                return f"HEADER_{hdr_hit}"

    if body_bytes:
        content_type = request.headers.get("content-type", "").lower()
        decoded = body_bytes.decode("utf-8", errors="ignore")
        if "application/json" in content_type:
            try:
                parsed = json.loads(decoded)
            except ValueError:
                return None
            return _inspect_json_node(parsed)
        body_hit = inspect_text_for_attacks(decoded)
        if body_hit:
            return f"BODY_{body_hit}"

    return None
