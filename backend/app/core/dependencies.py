"""Authentication and Role-Based Access Control (RBAC) FastAPI dependencies."""

from __future__ import annotations

from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.redis_client import is_jti_revoked
from app.core.security import SecurityError, decode_token
from app.models.user import User

_bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Authenticate Bearer JWT, verify non-revocation, and load active User."""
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

    result = await db.execute(select(User).where(User.id == user_uuid))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active or user.role != token_payload.role:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or invalid",
        )

    request.state.rate_limit_user_id = str(user.id)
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


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Restrict endpoint strictly to verified platform founder/admin accounts."""
    if not is_user_platform_admin(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform admin access required",
        )
    return current_user
