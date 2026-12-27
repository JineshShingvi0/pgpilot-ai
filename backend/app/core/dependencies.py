"""Authentication, single-device session, RBAC, mTLS, and Admin Access Gateway dependencies."""

from __future__ import annotations

import hmac
import ipaddress
from datetime import UTC, datetime
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.ddos import resolve_client_ip
from app.core.mongo import MongoAuditRepository
from app.core.quotas import enforce_customer_rpm_quota
from app.core.redis_client import (
    get_active_user_session,
    is_jti_revoked,
    is_session_revoked,
)
from app.core.security import SecurityError, decode_token, mask_ip_address
from app.models.user import User, UserSession

_bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Authenticate Bearer JWT, verify non-revocation & single-device session, and load User."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        token_payload = decode_token(credentials.credentials, expected_type="access")
    except SecurityError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    if await is_jti_revoked(token_payload.jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has been revoked",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_uuid = UUID(token_payload.user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication subject",
        ) from exc

    if token_payload.sid:
        if await is_session_revoked(token_payload.sid):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="This device session has been revoked",
                headers={"WWW-Authenticate": "Bearer"},
            )
        active_sid = await get_active_user_session(token_payload.user_id)
        if active_sid is not None and active_sid != token_payload.sid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Signed in on another device; single-device session ended",
                headers={"WWW-Authenticate": "Bearer"},
            )

    result = await db.execute(select(User).where(User.id == user_uuid))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active or user.role != token_payload.role:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or invalid",
        )

    if token_payload.sid:
        try:
            sess_uuid = UUID(token_payload.sid)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Malformed session identifier",
            ) from exc
        sess = (
            await db.execute(
                select(UserSession).where(
                    UserSession.id == sess_uuid, UserSession.user_id == user.id
                )
            )
        ).scalar_one_or_none()
        if sess is not None:
            if not sess.is_active:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Device session was signed out or replaced by another login",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            sess.last_seen_at = datetime.now(UTC)
            await db.commit()
        request.state.session_id = token_payload.sid

    request.state.rate_limit_user_id = str(user.id)
    await enforce_customer_rpm_quota(str(user.id))
    return user


def is_user_platform_admin(user: User) -> bool:
    """Return True only when user is active, verified/admin-role, and in ADMIN_EMAILS."""
    if not user.is_active:
        return False
    admin_emails = {e.lower().strip() for e in get_settings().ADMIN_EMAILS if e.strip()}
    if not admin_emails:
        return False
    if user.email.lower().strip() not in admin_emails:
        return False
    return user.role == "admin" or bool(user.email_verified)


async def require_owner(current_user: User = Depends(get_current_user)) -> User:
    """Restrict endpoint strictly to authenticated 'owner' accounts."""
    if current_user.role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owner role required for this operation",
        )
    return current_user


async def require_student(current_user: User = Depends(get_current_user)) -> User:
    """Restrict endpoint strictly to authenticated 'student' accounts."""
    if current_user.role != "student":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student role required for this operation",
        )
    return current_user


def _ip_in_allowed_cidrs(client_ip: str, cidrs: list[str]) -> bool:
    if not cidrs:
        return True
    try:
        ip_obj = ipaddress.ip_address(client_ip)
    except ValueError:
        return False
    for raw_cidr in cidrs:
        try:
            net = ipaddress.ip_network(raw_cidr.strip(), strict=False)
            if ip_obj in net:
                return True
        except ValueError:
            continue
    return False


async def require_admin_gateway(request: Request) -> None:
    """Enforce Admin Access Gateway (CIDR allowlist, gateway token, optional mTLS)."""
    settings = get_settings()
    client_ip = resolve_client_ip(request)

    if settings.ADMIN_ALLOWED_CIDRS and not _ip_in_allowed_cidrs(
        client_ip, settings.ADMIN_ALLOWED_CIDRS
    ):
        await MongoAuditRepository.log_security_event(
            event_type="admin_gateway_ip_blocked",
            severity="high",
            ip_address=mask_ip_address(client_ip),
            path=request.url.path,
            outcome="blocked",
        )
        raise HTTPException(
            status_code=(
                status.HTTP_404_NOT_FOUND
                if settings.ADMIN_GATEWAY_STEALTH_404
                else status.HTTP_403_FORBIDDEN
            ),
            detail="Not found" if settings.ADMIN_GATEWAY_STEALTH_404 else "Admin network restricted",
        )

    if settings.ADMIN_REQUIRE_MTLS:
        verified = request.headers.get("x-client-cert-verify", "").upper() == "SUCCESS"
        if not verified:
            await MongoAuditRepository.log_security_event(
                event_type="admin_gateway_mtls_missing",
                severity="high",
                ip_address=mask_ip_address(client_ip),
                path=request.url.path,
                outcome="blocked",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Mutual TLS client certificate required for admin gateway",
            )

    if settings.ADMIN_GATEWAY_SECRET is not None:
        expected = settings.ADMIN_GATEWAY_SECRET.get_secret_value().strip()
        if expected and "CHANGE_ME" not in expected:
            provided = request.headers.get("x-admin-gateway-token", "").strip()
            if not provided or not hmac.compare_digest(provided, expected):
                await MongoAuditRepository.log_security_event(
                    event_type="admin_gateway_token_invalid",
                    severity="high",
                    ip_address=mask_ip_address(client_ip),
                    path=request.url.path,
                    outcome="blocked",
                )
                raise HTTPException(
                    status_code=(
                        status.HTTP_404_NOT_FOUND
                        if settings.ADMIN_GATEWAY_STEALTH_404
                        else status.HTTP_403_FORBIDDEN
                    ),
                    detail=(
                        "Not found"
                        if settings.ADMIN_GATEWAY_STEALTH_404
                        else "Invalid admin access gateway credential"
                    ),
                )


async def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Restrict endpoint strictly to verified founder/admin accounts behind the Admin Gateway."""
    if not is_user_platform_admin(current_user):
        stealth_404 = bool(getattr(get_settings(), "ADMIN_GATEWAY_STEALTH_404", False))
        await MongoAuditRepository.log_security_event(
            event_type="admin_access_denied",
            severity="high",
            actor_id=str(current_user.id),
            actor_role=current_user.role,
            path="/api/admin",
            outcome="blocked",
        )
        raise HTTPException(
            status_code=(
                status.HTTP_404_NOT_FOUND
                if stealth_404
                else status.HTTP_403_FORBIDDEN
            ),
            detail=(
                "Not found"
                if stealth_404
                else "Platform admin access required"
            ),
        )
    return current_user


async def require_mtls_service(request: Request) -> None:
    """Verify reverse-proxy mTLS client certificate CN on internal service calls."""
    settings = get_settings()
    if not settings.MTLS_REQUIRE_INTERNAL_CERT:
        return
    verified = request.headers.get("x-client-cert-verify", "").upper() == "SUCCESS"
    cn = request.headers.get("x-client-cert-cn", "").strip()
    if not verified or (
        settings.MTLS_ALLOWED_CLIENT_CNS and cn not in settings.MTLS_ALLOWED_CLIENT_CNS
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Valid mTLS service certificate required",
        )
