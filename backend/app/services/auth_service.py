"""Authentication, JWT rotation, and student lookup service."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import is_jti_revoked, revoke_jti
from app.core.security import (
    SecurityError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.tenancy import Tenancy
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    RegisterRequest,
    StudentLookupItem,
    StudentLookupResponse,
    TokenRefreshResponse,
    UserOut,
)


class AuthService:
    """Handles user registration, authentication, token refresh, and student lookup."""

    @staticmethod
    async def register(db: AsyncSession, payload: RegisterRequest) -> AuthTokenResponse:
        normalized_email = payload.email.lower().strip()
        normalized_phone = payload.phone.strip()

        existing = await db.execute(
            select(User.id).where(
                or_(User.email == normalized_email, User.phone == normalized_phone)
            )
        )
        if existing.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email or phone already exists",
            )

        user = User(
            full_name=payload.full_name,
            email=normalized_email,
            phone=normalized_phone,
            password_hash=hash_password(payload.password),
            role=payload.role,
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return AuthTokenResponse(
            user=UserOut.model_validate(user),
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def login(db: AsyncSession, payload: LoginRequest) -> AuthTokenResponse:
        normalized_email = payload.email.lower().strip()
        result = await db.execute(select(User).where(User.email == normalized_email))
        user = result.scalar_one_or_none()

        if user is None or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is deactivated",
            )

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return AuthTokenResponse(
            user=UserOut.model_validate(user),
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def refresh(db: AsyncSession, refresh_token: str) -> TokenRefreshResponse:
        try:
            claims = decode_token(refresh_token, expected_type="refresh")
        except SecurityError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=str(exc),
            ) from exc

        if await is_jti_revoked(claims.jti):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh token has already been used or revoked",
            )

        try:
            user_uuid = UUID(claims.user_id)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Malformed token subject",
            ) from exc

        result = await db.execute(select(User).where(User.id == user_uuid))
        user = result.scalar_one_or_none()
        if user is None or not user.is_active or user.role != claims.role:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User account is inactive or invalid",
            )

        ttl = max(1, int((claims.exp - datetime.now(UTC)).total_seconds()))
        await revoke_jti(claims.jti, ttl)

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        new_refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return TokenRefreshResponse(
            access_token=access_token,
            refresh_token=new_refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def lookup_students(db: AsyncSession, query: str) -> StudentLookupResponse:
        term = f"%{query.strip()}%"
        active_tenancy_subq = exists(
            select(Tenancy.id).where(
                Tenancy.student_id == User.id,
                Tenancy.status.in_(("active", "notice_period")),
            )
        )
        stmt = (
            select(User, active_tenancy_subq.label("has_active"))
            .where(
                User.role == "student",
                User.is_active.is_(True),
                or_(
                    User.full_name.ilike(term),
                    User.email.ilike(term),
                    User.phone.ilike(term),
                ),
            )
            .order_by(User.full_name.asc())
            .limit(20)
        )
        rows = (await db.execute(stmt)).all()
        items = [
            StudentLookupItem(
                id=user.id,
                full_name=user.full_name,
                email=user.email,
                phone=user.phone,
                has_active_tenancy=bool(has_active),
            )
            for user, has_active in rows
        ]
        return StudentLookupResponse(items=items)
