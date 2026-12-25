"""Authentication, Google Sign-In, Age Verification, Parental Gmail Consent & JWT rotation."""

from __future__ import annotations

import asyncio
import hashlib
import secrets
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.dependencies import is_user_platform_admin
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
from app.models.user import ParentalConsent, User
from app.schemas.auth import (
    AuthConfigResponse,
    AuthTokenResponse,
    GoogleAuthRequest,
    GoogleAuthResponse,
    LoginRequest,
    ParentConsentActionResponse,
    ParentConsentApproveRequest,
    ParentConsentDetailsResponse,
    ParentConsentResendRequest,
    ParentConsentResendResponse,
    RegisterRequest,
    StudentLookupItem,
    StudentLookupResponse,
    TokenRefreshResponse,
    UserOut,
)
from app.services.email_service import EmailService


def compute_age(dob: date, ref_date: date | None = None) -> int:
    """Calculate exact age in completed years."""
    today = ref_date or datetime.now(UTC).date()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def mask_email(email: str) -> str:
    """Redact email local-part safely for UI display."""
    local, _, domain = email.partition("@")
    if not domain:
        return "***"
    prefix = local[0] if local else "*"
    return f"{prefix}***@{domain}"


def _hash_consent_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _validate_age_and_parent(
    dob: date, user_email: str, parent_email: str | None
) -> tuple[int, bool, str | None]:
    age = compute_age(dob)
    if age < 5 or age > 120:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a valid date of birth",
        )
    if age < 18:
        if not parent_email:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Parent Gmail address is required for applicants under 18",
            )
        clean_parent = str(parent_email).lower().strip()
        if clean_parent == user_email.lower().strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Parent Gmail address must be different from your own email",
            )
        if not clean_parent.endswith(("@gmail.com", "@googlemail.com")):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Parental consent requires a valid Gmail address (@gmail.com)",
            )
        return age, True, clean_parent
    return age, False, None


async def _issue_and_send_parent_consent(
    db: AsyncSession, *, minor: User, parent_email: str, minor_age: int
) -> bool:
    settings = get_settings()
    # Expire any previous pending requests for this minor
    prior = list(
        (
            await db.execute(
                select(ParentalConsent).where(
                    ParentalConsent.minor_user_id == minor.id,
                    ParentalConsent.status == "pending",
                )
            )
        )
        .scalars()
        .all()
    )
    for item in prior:
        item.status = "expired"

    raw_token = secrets.token_urlsafe(32)
    consent = ParentalConsent(
        minor_user_id=minor.id,
        parent_email=parent_email,
        consent_token_hash=_hash_consent_token(raw_token),
        status="pending",
        expires_at=datetime.now(UTC) + timedelta(hours=48),
    )
    db.add(consent)
    await db.commit()

    base_url = settings.FRONTEND_BASE_URL.rstrip("/")
    consent_url = f"{base_url}/parent-consent?token={raw_token}"
    return await EmailService.send_parental_consent_email(
        parent_email=parent_email,
        minor_name=minor.full_name,
        minor_email=minor.email,
        minor_role=minor.role,
        minor_age=minor_age,
        consent_url=consent_url,
    )


def build_user_out(user: User) -> UserOut:
    """Serialize User ORM into UserOut with runtime-evaluated is_admin flag."""
    out = UserOut.model_validate(user)
    out.is_admin = is_user_platform_admin(user)
    return out


class AuthService:
    """Handles registration, login, Google Sign-In, age/consent checks, and JWT rotation."""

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

        age, is_minor, parent_email = _validate_age_and_parent(
            payload.date_of_birth,
            normalized_email,
            str(payload.parent_email) if payload.parent_email else None,
        )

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
            date_of_birth=payload.date_of_birth,
            is_minor=is_minor,
            age_verified=not is_minor,
            consent_status="pending_parent_consent" if is_minor else "not_required",
            role=payload.role,
            is_active=not is_minor,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

        if is_minor and parent_email:
            sent = await _issue_and_send_parent_consent(
                db, minor=user, parent_email=parent_email, minor_age=age
            )
            return AuthTokenResponse(
                user=build_user_out(user),
                requires_parent_consent=True,
                parent_email_masked=mask_email(parent_email),
                consent_email_sent=sent,
            )

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return AuthTokenResponse(
            user=build_user_out(user),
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
        if user.consent_status == "pending_parent_consent":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Parental Gmail consent is still pending before this account can sign in",
            )
        if user.consent_status == "rejected":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Parental consent for this account was declined",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is deactivated",
            )

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return AuthTokenResponse(
            user=build_user_out(user),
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
            if existing.google_sub is not None and existing.google_sub != identity.sub:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Google account mismatch for this email",
                )
            if existing.consent_status == "pending_parent_consent":
                latest_consent = (
                    await db.execute(
                        select(ParentalConsent)
                        .where(ParentalConsent.minor_user_id == existing.id)
                        .order_by(ParentalConsent.created_at.desc())
                        .limit(1)
                    )
                ).scalar_one_or_none()
                return GoogleAuthResponse(
                    requires_parent_consent=True,
                    consent_email_sent=False,
                    parent_email_masked=(
                        mask_email(latest_consent.parent_email) if latest_consent else None
                    ),
                    email=existing.email,
                    full_name=existing.full_name,
                )
            if existing.consent_status == "rejected":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Parental consent for this account was declined",
                )
            if not existing.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is deactivated",
                )
            if existing.google_sub is None or not existing.email_verified:
                existing.google_sub = identity.sub
                existing.email_verified = True
                await db.commit()
                await db.refresh(existing)
            user = existing
        else:
            if payload.role is None or payload.phone is None or payload.date_of_birth is None:
                return GoogleAuthResponse(
                    requires_onboarding=True,
                    email=identity.email,
                    full_name=identity.full_name,
                )

            age, is_minor, parent_email = _validate_age_and_parent(
                payload.date_of_birth,
                identity.email,
                str(payload.parent_email) if payload.parent_email else None,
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
                date_of_birth=payload.date_of_birth,
                is_minor=is_minor,
                age_verified=not is_minor,
                consent_status="pending_parent_consent" if is_minor else "not_required",
                role=payload.role,
                is_active=not is_minor,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)

            if is_minor and parent_email:
                sent = await _issue_and_send_parent_consent(
                    db, minor=user, parent_email=parent_email, minor_age=age
                )
                return GoogleAuthResponse(
                    requires_parent_consent=True,
                    consent_email_sent=sent,
                    parent_email_masked=mask_email(parent_email),
                    email=user.email,
                    full_name=user.full_name,
                )

        access_token, _, expires_in = create_access_token(str(user.id), user.role)  # type: ignore[arg-type]
        refresh_token, _, _ = create_refresh_token(str(user.id), user.role)  # type: ignore[arg-type]
        return GoogleAuthResponse(
            requires_onboarding=False,
            user=build_user_out(user),
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def verify_parent_consent_token(
        db: AsyncSession, raw_token: str
    ) -> ParentConsentDetailsResponse:
        token_hash = _hash_consent_token(raw_token.strip())
        row = (
            await db.execute(
                select(ParentalConsent, User)
                .join(User, ParentalConsent.minor_user_id == User.id)
                .where(ParentalConsent.consent_token_hash == token_hash)
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invalid parental consent link",
            )
        consent, minor = row

        now = datetime.now(UTC)
        if consent.status == "pending" and consent.expires_at < now:
            consent.status = "expired"
            await db.commit()
        if consent.status == "expired":
            raise HTTPException(
                status_code=status.HTTP_410_GONE,
                detail="This parental consent link has expired; ask the applicant to resend it",
            )
        if consent.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"This parental consent form has already been {consent.status}",
            )

        minor_age = compute_age(minor.date_of_birth) if minor.date_of_birth else 17
        cfg = AuthService.get_auth_config()
        return ParentConsentDetailsResponse(
            minor_full_name=minor.full_name,
            minor_email_masked=mask_email(minor.email),
            minor_role=minor.role,  # type: ignore[arg-type]
            minor_age=minor_age,
            parent_email_masked=mask_email(consent.parent_email),
            google_verification_required=cfg.google_enabled,
            expires_at=consent.expires_at,
        )

    @staticmethod
    async def approve_parent_consent(
        db: AsyncSession, payload: ParentConsentApproveRequest
    ) -> ParentConsentActionResponse:
        if not payload.agreed:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="You must confirm the parental consent declaration",
            )
        token_hash = _hash_consent_token(payload.token.strip())
        row = (
            await db.execute(
                select(ParentalConsent, User)
                .join(User, ParentalConsent.minor_user_id == User.id)
                .where(ParentalConsent.consent_token_hash == token_hash)
                .with_for_update(of=(ParentalConsent, User))
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invalid parental consent link",
            )
        consent, minor = row

        now = datetime.now(UTC)
        if consent.status == "pending" and consent.expires_at < now:
            consent.status = "expired"
            await db.commit()
        if consent.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Parental consent request is {consent.status}",
            )

        cfg = AuthService.get_auth_config()
        parent_sub: str | None = None
        if cfg.google_enabled:
            if not payload.parent_google_id_token:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Please verify with your parent Gmail via Google Sign-In",
                )
            try:
                parent_identity = await asyncio.to_thread(
                    verify_google_id_token, payload.parent_google_id_token
                )
            except SecurityError as exc:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)
                ) from exc
            if parent_identity.email != consent.parent_email.lower().strip():
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Signed-in Google account does not match the designated parent Gmail",
                )
            parent_sub = parent_identity.sub

        consent.status = "approved"
        consent.parent_full_name = payload.parent_full_name.strip()
        consent.parent_google_sub = parent_sub
        consent.responded_at = now

        minor.consent_status = "approved"
        minor.age_verified = True
        minor.is_active = True
        await db.commit()

        return ParentConsentActionResponse(
            status="approved",
            message=f"Parental consent approved. {minor.full_name} can now sign in to PGPilot AI.",
        )

    @staticmethod
    async def reject_parent_consent(
        db: AsyncSession, raw_token: str
    ) -> ParentConsentActionResponse:
        token_hash = _hash_consent_token(raw_token.strip())
        row = (
            await db.execute(
                select(ParentalConsent, User)
                .join(User, ParentalConsent.minor_user_id == User.id)
                .where(ParentalConsent.consent_token_hash == token_hash)
                .with_for_update(of=(ParentalConsent, User))
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invalid parental consent link",
            )
        consent, minor = row
        if consent.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Parental consent request is already {consent.status}",
            )

        consent.status = "rejected"
        consent.responded_at = datetime.now(UTC)
        minor.consent_status = "rejected"
        minor.is_active = False
        await db.commit()
        return ParentConsentActionResponse(
            status="rejected",
            message="Consent declined. This minor account remains blocked.",
        )

    @staticmethod
    async def resend_parent_consent(
        db: AsyncSession, payload: ParentConsentResendRequest
    ) -> ParentConsentResendResponse:
        user: User | None = None
        if payload.id_token:
            try:
                ident = await asyncio.to_thread(verify_google_id_token, payload.id_token)
            except SecurityError as exc:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)
                ) from exc
            user = (
                await db.execute(
                    select(User).where(or_(User.google_sub == ident.sub, User.email == ident.email))
                )
            ).scalar_one_or_none()
        elif payload.email and payload.password:
            candidate = (
                await db.execute(select(User).where(User.email == payload.email.lower().strip()))
            ).scalar_one_or_none()
            if (
                candidate is not None
                and candidate.password_hash is not None
                and verify_password(payload.password, candidate.password_hash)
            ):
                user = candidate

        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Valid credentials are required to resend parental consent",
            )
        if user.consent_status != "pending_parent_consent":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Account is not awaiting parental consent",
            )

        latest = (
            await db.execute(
                select(ParentalConsent)
                .where(ParentalConsent.minor_user_id == user.id)
                .order_by(ParentalConsent.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if latest is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No parent Gmail record found for this account",
            )

        age = compute_age(user.date_of_birth) if user.date_of_birth else 17
        sent = await _issue_and_send_parent_consent(
            db, minor=user, parent_email=latest.parent_email, minor_age=age
        )
        return ParentConsentResendResponse(
            email_sent=sent,
            parent_email_masked=mask_email(latest.parent_email),
            message=(
                "A fresh parental consent form was emailed to your parent's Gmail."
                if sent
                else "Consent link refreshed, but Gmail SMTP delivery is not configured on the server."
            ),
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
