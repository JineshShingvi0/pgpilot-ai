"""Strict outbound traffic allowlist (egress firewall) + SSRF-hardened HTTP client."""

from __future__ import annotations

from urllib.parse import urlsplit

import httpx

from app.core.config import get_settings
from app.core.ssrf import validate_external_url


class OutboundEgressError(PermissionError):
    """Raised when an outbound destination is blocked by the egress allowlist."""


def _host_matches_allowlist(hostname: str, allowed_hosts: list[str]) -> bool:
    host = hostname.lower().rstrip(".")
    for raw_rule in allowed_hosts:
        rule = raw_rule.strip().lower().rstrip(".")
        if not rule:
            continue
        if rule.startswith("."):
            if host == rule.lstrip(".") or host.endswith(rule):
                return True
        elif host == rule:
            return True
    return False


def assert_egress_allowed(url: str, *, resolve_dns: bool = True) -> str:
    """Enforce strict outbound host allowlist + SSRF validation before making any HTTP call."""
    settings = get_settings()
    parsed = urlsplit(url.strip())
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise OutboundEgressError("Outbound URL missing destination host")

    if not _host_matches_allowlist(hostname, settings.EGRESS_ALLOWED_HOSTS):
        raise OutboundEgressError(
            f"Outbound traffic to '{hostname}' is blocked by egress allowlist"
        )

    require_https = settings.APP_ENV in ("production", "staging")
    return validate_external_url(url, require_https=require_https, resolve_dns=resolve_dns)


def create_safe_egress_client(*, timeout: float = 10.0) -> httpx.AsyncClient:
    """Create an httpx client with redirects disabled and optional mTLS client certificate."""
    settings = get_settings()
    cert: tuple[str, str] | None = None
    verify: bool | str = True
    if settings.MTLS_ENABLED:
        if settings.MTLS_CA_CERT_PATH:
            verify = settings.MTLS_CA_CERT_PATH
        if settings.MTLS_CLIENT_CERT_PATH and settings.MTLS_CLIENT_KEY_PATH:
            cert = (settings.MTLS_CLIENT_CERT_PATH, settings.MTLS_CLIENT_KEY_PATH)

    return httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        verify=verify,
        cert=cert,
    )
