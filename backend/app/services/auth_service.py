"""Authentication, JWT rotation, and student lookup service."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.redis_client import is_jti_revoked, revoke_jti
from app.core.security import (
    SecurityError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_google_id_token,
    verify_password,
)
from app.models.tenancy import Tenancy
from app.models.user import User
from app.schemas.auth import (
    AuthConfigResponse,
    AuthTokenResponse,
    GoogleAuthRequest,
    GoogleAuthResponse,
    LoginRequest,
    RegisterRequest,
    StudentLookupItem,
    StudentLookupResponse,
    TokenRefreshResponse,
    UserOut,
)


class AuthService:
    """Handles registration, login, Google Sign-In, token refresh, and student lookup."""

    @staticmethod
    def get_auth_config() -> AuthConfigResponse:
        settings = get_settings()
        client_id = settings.GOOGLE_CLIENT_ID.strip()
        google_enabled = bool(client_id and "CHANGE_ME" not in client_id)
        return AuthConfigResponse(
            google_enabled=google_enabled,
            google_client_id=client_id if google_enabled else None,
            password_registration_enabled=settings.ALLOW_PASSWORD_REGISTRATION,
        )

    @staticmethod
    async def register(db: AsyncSession, payload: RegisterRequest) -> AuthTokenResponse:
        if not get_settings().ALLOW_PASSWORD_REGISTRATION:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Email/password registration is disabled; please sign in with Google",
            )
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

        if (
            user is None
            or user.password_hash is None
            or not verify_password(payload.password, user.password_hash)
        ):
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
    async def authenticate_google(
        db: AsyncSession, payload: GoogleAuthRequest
    ) -> GoogleAuthResponse:
        try:
            identity = await asyncio.to_thread(verify_google_id_token, payload.id_token)
        except SecurityError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=str(exc),
            ) from exc

        existing = (
            await db.execute(
                select(User).where(
                    or_(User.google_sub == identity.sub, User.email == identity.email)
                )
            )
        ).scalar_one_or_none()

        if existing is not None:
            if not existing.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is deactivated",
                )
            if existing.google_sub is not None and existing.google_sub != identity.sub:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Google account mismatch for this email",
                )
            if existing.google_sub is None or not existing.email_verified:
                existing.google_sub = identity.sub
                existing.email_verified = True
                await db.commit()
                await db.refresh(existing)
            user = existing
        else:
            if payload.role is None or payload.phone is None:
                return GoogleAuthResponse(
                    requires_onboarding=True,
                    email=identity.email,
                    full_name=identity.full_name,
                )

            normalized_phone = payload.phone.strip()
            phone_taken = (
                await db.execute(select(User.id).where(User.phone == normalized_phone))
            ).scalar_one_or_none()
            if phone_taken is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An account with this phone number already exists",
                )

            user = User(
                full_name=identity.full_name,
                email=identity.email,
                phone=normalized_phone,
                password_hash=None,
                google_sub=identity.sub,
                auth_provider="google",
                email_verified=True,
                role=payload.role,
                is_active=True,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return GoogleAuthResponse(
            requires_onboarding=False,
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
