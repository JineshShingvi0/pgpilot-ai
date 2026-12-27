"""Cryptographic primitives: Argon2id passwords, pinned JWTs, and constant-time HMAC."""

from __future__ import annotations

import hashlib
import hmac
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import get_settings

_password_hasher = PasswordHash((Argon2Hasher(),))

_UPPER_RE = re.compile(r"[A-Z]")
_LOWER_RE = re.compile(r"[a-z]")
_DIGIT_RE = re.compile(r"[0-9]")

TokenKind = Literal["access", "refresh"]
UserRole = Literal["owner", "student"]


class SecurityError(Exception):
    """Raised on authentication, token, or signature validation failures."""


@dataclass(frozen=True, slots=True)
class TokenPayload:
    """Validated JWT claims."""

    user_id: str
    role: UserRole
    token_type: TokenKind
    jti: str
    exp: datetime
    sid: str | None = None


def validate_password_strength(password: str) -> None:
    """Enforce strong password rules before hashing."""
    if len(password) < 8 or len(password) > 128:
        raise ValueError("Password must be between 8 and 128 characters")
    if not (_UPPER_RE.search(password) and _LOWER_RE.search(password) and _DIGIT_RE.search(password)):
        raise ValueError(
            "Password must include at least one uppercase letter, one lowercase letter, and one digit"
        )


def hash_password(password: str) -> str:
    """Hash a plaintext password with Argon2id."""
    validate_password_strength(password)
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a password against its stored Argon2id hash."""
    try:
        return _password_hasher.verify(plain_password, password_hash)
    except Exception:
        return False


def _create_token(
    user_id: str,
    role: UserRole,
    token_type: TokenKind,
    expires_delta: timedelta,
    session_id: str | None = None,
) -> tuple[str, str, int]:
    settings = get_settings()
    now = datetime.now(UTC)
    jti = str(uuid.uuid4())
    exp = now + expires_delta
    payload: dict[str, object] = {
        "sub": user_id,
        "role": role,
        "type": token_type,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    if session_id:
        payload["sid"] = session_id
    encoded = jwt.encode(
        payload,
        settings.JWT_SECRET_KEY.get_secret_value(),
        algorithm=settings.JWT_ALGORITHM,
    )
    return encoded, jti, int(expires_delta.total_seconds())


def create_access_token(
    user_id: str, role: UserRole, *, session_id: str | None = None
) -> tuple[str, str, int]:
    """Issue a short-lived JWT access token."""
    settings = get_settings()
    return _create_token(
        user_id=user_id,
        role=role,
        token_type="access",  # noqa: S106
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        session_id=session_id,
    )


def create_refresh_token(
    user_id: str, role: UserRole, *, session_id: str | None = None
) -> tuple[str, str, int]:
    """Issue a revocable JWT refresh token."""
    settings = get_settings()
    return _create_token(
        user_id=user_id,
        role=role,
        token_type="refresh",  # noqa: S106
        expires_delta=timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        session_id=session_id,
    )


def decode_token(token: str, expected_type: TokenKind) -> TokenPayload:
    """Decode and strictly verify a JWT's signature, algorithm, claims, and type."""
    settings = get_settings()
    try:
        claims = jwt.decode(
            token,
            settings.JWT_SECRET_KEY.get_secret_value(),
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "role", "type", "jti", "exp", "iat"]},
        )
    except jwt.PyJWTError as exc:
        raise SecurityError("Invalid or expired authentication token") from exc

    token_type = claims.get("type")
    role = claims.get("role")
    sub = claims.get("sub")
    jti = claims.get("jti")
    exp_ts = claims.get("exp")

    if token_type != expected_type:
        raise SecurityError("Unexpected token type")
    if role not in ("owner", "student"):
        raise SecurityError("Invalid token role")
    if not isinstance(sub, str) or not sub or not isinstance(jti, str) or not jti:
        raise SecurityError("Malformed token subject")

    sid = claims.get("sid")
    return TokenPayload(
        user_id=sub,
        role=role,
        token_type=token_type,
        jti=jti,
        exp=datetime.fromtimestamp(int(exp_ts), tz=UTC),
        sid=str(sid) if isinstance(sid, str) and sid else None,
    )


def mask_ip_address(ip: str | None) -> str:
    """Partially mask IPv4/IPv6 client IP for device listings and audit logs."""
    if not ip:
        return "unknown"
    clean = ip.strip()
    if "." in clean:
        parts = clean.split(".")
        if len(parts) == 4:
            return f"{parts[0]}.{parts[1]}.*.*"
    if ":" in clean:
        parts = clean.split(":")
        return ":".join(parts[:3]) + "::*"
    return clean[:8] + "***"


def summarize_user_agent(user_agent: str | None) -> str:
    """Derive a human-friendly device label from a raw User-Agent string."""
    ua = (user_agent or "").lower()
    if not ua:
        return "Web Browser"
    browser = "Browser"
    if "edg/" in ua:
        browser = "Edge"
    elif "chrome/" in ua and "chromium" not in ua:
        browser = "Chrome"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "safari/" in ua and "chrome/" not in ua:
        browser = "Safari"
    elif "curl" in ua or "httpx" in ua:
        browser = "API Client"

    os_name = "Desktop"
    if "iphone" in ua or "ipad" in ua:
        os_name = "iOS"
    elif "android" in ua:
        os_name = "Android"
    elif "mac os" in ua or "macintosh" in ua:
        os_name = "macOS"
    elif "windows" in ua:
        os_name = "Windows"
    elif "linux" in ua:
        os_name = "Linux"
    return f"{browser} on {os_name}"


@dataclass(frozen=True, slots=True)
class GoogleIdentity:
    """Cryptographically verified Google account claims."""

    sub: str
    email: str
    full_name: str


def verify_google_id_token(raw_token: str) -> GoogleIdentity:
    """Verify Google ID token signature, audience, issuer, and verified email claim."""
    settings = get_settings()
    client_id = settings.GOOGLE_CLIENT_ID.strip()
    if not client_id or "CHANGE_ME" in client_id:
        raise SecurityError("Google Sign-In is not configured")

    try:
        idinfo = google_id_token.verify_oauth2_token(
            raw_token,
            google_requests.Request(),
            audience=client_id,
        )
    except Exception as exc:
        raise SecurityError("Invalid or expired Google ID token") from exc

    issuer = idinfo.get("iss")
    if issuer not in ("accounts.google.com", "https://accounts.google.com"):
        raise SecurityError("Invalid Google token issuer")

    if idinfo.get("email_verified") is not True:
        raise SecurityError("Google account email is not verified")

    sub = idinfo.get("sub")
    email = idinfo.get("email")
    name = idinfo.get("name") or (str(email).split("@")[0] if email else "PGPilot User")
    if not isinstance(sub, str) or not sub or not isinstance(email, str) or not email:
        raise SecurityError("Malformed Google identity payload")

    return GoogleIdentity(
        sub=sub,
        email=email.lower().strip(),
        full_name=str(name).strip()[:120],
    )


def compute_hmac_sha256_hex(message: bytes, secret: str) -> str:
    """Compute hex-encoded HMAC-SHA256 digest."""
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_hmac_sha256(message: bytes, provided_signature: str, secret: str) -> bool:
    """Constant-time HMAC-SHA256 signature verification."""
    if not provided_signature or not secret:
        return False
    expected = compute_hmac_sha256_hex(message, secret)
    return hmac.compare_digest(expected, provided_signature.strip())


def mask_secret(value: str | None, keep_prefix: int = 4) -> str:
    """Redact a secret for safe diagnostic output."""
    if not value:
        return "<unset>"
    if len(value) <= keep_prefix:
        return "***"
    return f"{value[:keep_prefix]}***"
