"""SSRF protection for outbound link fetches and external URL validation."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlsplit

from app.core.config import get_settings

_BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata",
    "169.254.169.254",
    "100.100.100.200",
}

_ALLOWED_PORTS = {80, 443}


class SSRFBlockedError(Exception):
    """Raised when a URL targets an internal, metadata, or unsafe network endpoint."""


def _assert_public_ip(ip_str: str) -> None:
    addr = ipaddress.ip_address(ip_str)
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    if (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
        or not addr.is_global
    ):
        raise SSRFBlockedError(f"Destination IP {addr} is not publicly routable")


def validate_external_url(
    url: str,
    *,
    require_https: bool = True,
    resolve_dns: bool = True,
) -> str:
    """Validate that an external URL cannot target internal networks or cloud metadata."""
    cleaned = url.strip()
    if not cleaned or any(ord(c) < 32 or ord(c) == 127 for c in cleaned):
        raise SSRFBlockedError("URL contains invalid control characters")

    parsed = urlsplit(cleaned)
    scheme = parsed.scheme.lower()
    allowed_schemes = ("https",) if require_https else ("https", "http")
    if scheme not in allowed_schemes:
        raise SSRFBlockedError(f"URL scheme '{scheme}' is not permitted")

    if parsed.username or parsed.password:
        raise SSRFBlockedError("Embedded URL credentials are forbidden")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise SSRFBlockedError("URL must contain a valid hostname")

    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(
        (".local", ".internal", ".localhost", ".arpa")
    ):
        raise SSRFBlockedError(f"Hostname '{hostname}' is blocked by SSRF policy")

    if parsed.port is not None and parsed.port not in _ALLOWED_PORTS:
        raise SSRFBlockedError(f"Port {parsed.port} is outside allowed outbound ports")

    settings = get_settings()
    if not settings.SSRF_BLOCK_PRIVATE_IPS:
        return cleaned

    parsed_ip: ipaddress.IPv4Address | ipaddress.IPv6Address | None = None
    try:
        parsed_ip = ipaddress.ip_address(hostname)
    except ValueError:
        parsed_ip = None

    if parsed_ip is not None:
        _assert_public_ip(hostname)
        return cleaned

    if not resolve_dns:
        return cleaned

    try:
        infos = socket.getaddrinfo(
            hostname,
            parsed.port or (443 if scheme == "https" else 80),
            type=socket.SOCK_STREAM,
        )
    except socket.gaierror as exc:
        raise SSRFBlockedError(f"Unable to resolve destination host '{hostname}'") from exc

    if not infos:
        raise SSRFBlockedError(f"Hostname '{hostname}' resolved to no addresses")

    for info in infos:
        ip_candidate = str(info[4][0]).split("%")[0]
        _assert_public_ip(ip_candidate)

    return cleaned
