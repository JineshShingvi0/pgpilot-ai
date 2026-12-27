"""Authentication, Google Sign-In, Age Verification, Parental Gmail Consent & JWT rotation."""

from __future__ import annotations

import asyncio
import hashlib
import secrets
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.dependencies import is_user_platform_admin
from app.core.elastic import index_property_doc
from app.core.mongo import MongoAuditRepository
from app.core.redis_client import (
    is_jti_revoked,
    revoke_jti,
    revoke_session_id,
    set_active_user_session,
)
from app.core.security import (
    SecurityError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    mask_ip_address,
    summarize_user_agent,
    verify_google_id_token,
    verify_password,
)
from app.models.billing import RentLedger
from app.models.property import Property
from app.models.tenancy import Tenancy
from app.models.user import ParentalConsent, User, UserSession
from app.schemas.auth import (
    AuthConfigResponse,
    AuthTokenResponse,
    DeleteAccountRequest,
    DeleteAccountResponse,
    GoogleAuthRequest,
    GoogleAuthResponse,
    LoginRequest,
    ParentConsentActionResponse,
    ParentConsentApproveRequest,
    ParentConsentDetailsResponse,
    ParentConsentResendRequest,
    ParentConsentResendResponse,
    RegisterRequest,
    SessionListResponse,
    SessionRevokeResponse,
    StudentLookupItem,
    StudentLookupResponse,
    TokenRefreshResponse,
    UserOut,
    UserSessionOut,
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


_GENERIC_LOGIN_ERROR = "Invalid credentials or account unavailable"


async def _issue_single_device_session(
    db: AsyncSession,
    *,
    user: User,
    client_ip: str = "unknown",
    user_agent: str = "",
) -> tuple[str, str, int, UserSession]:
    """Enforce single active device: revoke previous active sessions and issue a fresh pair."""
    settings = get_settings()
    now = datetime.now(UTC)

    prior_sessions = list(
        (
            await db.execute(
                select(UserSession).where(
                    UserSession.user_id == user.id,
                    UserSession.is_active.is_(True),
                )
            )
        )
        .scalars()
        .all()
    )
    session_ttl = max(3600, settings.REFRESH_TOKEN_EXPIRE_DAYS * 86_400)
    replaced_count = 0
    for old in prior_sessions:
        old.is_active = False
        old.revoked_at = now
        old.revoked_reason = "replaced_by_new_device"
        await revoke_session_id(str(old.id), session_ttl)
        replaced_count += 1

    new_session = UserSession(
        user_id=user.id,
        device_name=summarize_user_agent(user_agent),
        user_agent=(user_agent or "Unknown")[:300],
        ip_masked=mask_ip_address(client_ip),
        region=settings.APP_REGION,
        is_active=True,
        last_seen_at=now,
    )
    db.add(new_session)
    await db.commit()
    await db.refresh(new_session)

    await set_active_user_session(str(user.id), str(new_session.id), session_ttl)
    await MongoAuditRepository.log_security_event(
        event_type="session_replaced_new_device" if replaced_count > 0 else "login_success",
        severity="medium" if replaced_count > 0 else "info",
        actor_id=str(user.id),
        actor_role=user.role,
        ip_address=new_session.ip_masked,
        path="/api/auth",
        outcome="allowed",
        details={
            "device_name": new_session.device_name,
            "replaced_sessions": replaced_count,
            "region": settings.APP_REGION,
        },
    )

    access_token, _, expires_in = create_access_token(
        str(user.id), user.role, session_id=str(new_session.id)  # type: ignore[arg-type]
    )
    refresh_token, _, _ = create_refresh_token(
        str(user.id), user.role, session_id=str(new_session.id)  # type: ignore[arg-type]
    )
    return access_token, refresh_token, expires_in, new_session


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
    async def register(
        db: AsyncSession,
        payload: RegisterRequest,
        *,
        client_ip: str = "unknown",
        user_agent: str = "",
    ) -> AuthTokenResponse:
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

        access_token, refresh_token, expires_in, _ = await _issue_single_device_session(
            db, user=user, client_ip=client_ip, user_agent=user_agent
        )
        return AuthTokenResponse(
            user=build_user_out(user),
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def login(
        db: AsyncSession,
        payload: LoginRequest,
        *,
        client_ip: str = "unknown",
        user_agent: str = "",
    ) -> AuthTokenResponse:
        normalized_email = payload.email.lower().strip()
        result = await db.execute(select(User).where(User.email == normalized_email))
        user = result.scalar_one_or_none()

        password_ok = (
            user is not None
            and user.password_hash is not None
            and verify_password(payload.password, user.password_hash)
        )
        # Keep login response identical across nonexistent, wrong-password, unconsented, or disabled accounts
        if (
            not password_ok
            or user is None
            or not user.is_active
            or user.consent_status not in ("not_required", "approved")
        ):
            await MongoAuditRepository.log_security_event(
                event_type="login_failed",
                severity="medium",
                actor_id=str(user.id) if user is not None else None,
                ip_address=mask_ip_address(client_ip),
                path="/api/auth/login",
                outcome="denied",
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=_GENERIC_LOGIN_ERROR,
            )

        access_token, refresh_token, expires_in, _ = await _issue_single_device_session(
            db, user=user, client_ip=client_ip, user_agent=user_agent
        )
        return AuthTokenResponse(
            user=build_user_out(user),
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def authenticate_google(
        db: AsyncSession,
        payload: GoogleAuthRequest,
        *,
        client_ip: str = "unknown",
        user_agent: str = "",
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

        access_token, refresh_token, expires_in, _ = await _issue_single_device_session(
            db, user=user, client_ip=client_ip, user_agent=user_agent
        )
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

        if claims.sid:
            try:
                sess_uuid = UUID(claims.sid)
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
            if sess is not None and not sess.is_active:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session was signed out or replaced by another device",
                )

        ttl = max(1, int((claims.exp - datetime.now(UTC)).total_seconds()))
        await revoke_jti(claims.jti, ttl)

        access_token, _, expires_in = create_access_token(
            str(user.id), user.role, session_id=claims.sid  # type: ignore[arg-type]
        )
        new_refresh_token, _, _ = create_refresh_token(
            str(user.id), user.role, session_id=claims.sid  # type: ignore[arg-type]
        )
        return TokenRefreshResponse(
            access_token=access_token,
            refresh_token=new_refresh_token,
            expires_in=expires_in,
        )

    @staticmethod
    async def list_sessions(
        db: AsyncSession, *, user_id: UUID, current_sid: str | None
    ) -> SessionListResponse:
        rows = list(
            (
                await db.execute(
                    select(UserSession)
                    .where(UserSession.user_id == user_id)
                    .order_by(UserSession.is_active.desc(), UserSession.last_seen_at.desc())
                    .limit(15)
                )
            )
            .scalars()
            .all()
        )
        items = [
            UserSessionOut(
                id=s.id,
                device_name=s.device_name,
                user_agent=s.user_agent,
                ip_masked=s.ip_masked,
                region=s.region,
                is_active=s.is_active,
                is_current=(current_sid is not None and str(s.id) == current_sid),
                created_at=s.created_at,
                last_seen_at=s.last_seen_at,
                revoked_at=s.revoked_at,
                revoked_reason=s.revoked_reason,
            )
            for s in rows
        ]
        return SessionListResponse(single_device_enforced=True, sessions=items)

    @staticmethod
    async def revoke_session(
        db: AsyncSession,
        *,
        user: User,
        session_id: UUID,
        client_ip: str = "unknown",
        reason: str = "kicked_by_user",
    ) -> SessionRevokeResponse:
        sess = (
            await db.execute(
                select(UserSession).where(
                    UserSession.id == session_id, UserSession.user_id == user.id
                )
            )
        ).scalar_one_or_none()
        if sess is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Device session not found",
            )
        settings = get_settings()
        ttl = max(3600, settings.REFRESH_TOKEN_EXPIRE_DAYS * 86_400)
        if not sess.is_active:
            return SessionRevokeResponse(revoked_count=0, message="Device already signed out")

        sess.is_active = False
        sess.revoked_at = datetime.now(UTC)
        sess.revoked_reason = reason
        await db.commit()
        await revoke_session_id(str(sess.id), ttl)
        await MongoAuditRepository.log_security_event(
            event_type="session_revoked",
            severity="medium",
            actor_id=str(user.id),
            actor_role=user.role,
            ip_address=mask_ip_address(client_ip),
            path="/api/auth/sessions/revoke",
            outcome="revoked",
            details={"kicked_session_id": str(sess.id), "reason": reason},
        )
        return SessionRevokeResponse(
            revoked_count=1,
            message=f"Signed out device: {sess.device_name}",
        )

    @staticmethod
    async def revoke_all_sessions(
        db: AsyncSession, *, user: User, client_ip: str = "unknown"
    ) -> SessionRevokeResponse:
        rows = list(
            (
                await db.execute(
                    select(UserSession).where(
                        UserSession.user_id == user.id, UserSession.is_active.is_(True)
                    )
                )
            )
            .scalars()
            .all()
        )
        settings = get_settings()
        ttl = max(3600, settings.REFRESH_TOKEN_EXPIRE_DAYS * 86_400)
        now = datetime.now(UTC)
        for sess in rows:
            sess.is_active = False
            sess.revoked_at = now
            sess.revoked_reason = "revoked_all_devices"
            await revoke_session_id(str(sess.id), ttl)
        await db.commit()
        await MongoAuditRepository.log_security_event(
            event_type="sessions_revoked_all",
            severity="high",
            actor_id=str(user.id),
            actor_role=user.role,
            ip_address=mask_ip_address(client_ip),
            path="/api/auth/sessions/revoke-all",
            outcome="revoked",
            details={"count": len(rows)},
        )
        return SessionRevokeResponse(
            revoked_count=len(rows),
            message=f"All {len(rows)} active device session(s) signed out.",
        )

    @staticmethod
    async def delete_account(
        db: AsyncSession,
        *,
        user: User,
        payload: DeleteAccountRequest,
        client_ip: str = "unknown",
    ) -> DeleteAccountResponse:
        if user.auth_provider == "local" and user.password_hash is not None:
            if not payload.password or not verify_password(payload.password, user.password_hash):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Current password is required to delete your account",
                )

        if user.role == "student":
            active_stay = (
                await db.execute(
                    select(Tenancy.id).where(
                        Tenancy.student_id == user.id,
                        Tenancy.status.in_(("active", "notice_period")),
                    )
                )
            ).scalar_one_or_none()
            if active_stay is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Please complete move-out from your active PG stay before deleting your account",
                )
            unpaid_due = (
                await db.execute(
                    select(RentLedger.id).where(
                        RentLedger.student_id == user.id,
                        RentLedger.status.in_(("pending", "partial", "overdue")),
                    )
                )
            ).scalar_one_or_none()
            if unpaid_due is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Please settle or waive pending rent/deposit invoices before deleting your account",
                )

        if user.role == "owner":
            owner_active_stay = (
                await db.execute(
                    select(Tenancy.id)
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(
                        Property.owner_id == user.id,
                        Tenancy.status.in_(("active", "notice_period")),
                    )
                )
            ).scalar_one_or_none()
            if owner_active_stay is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Please complete move-out for all active residents in your PGs before deleting your account",
                )
            owned_props = list(
                (
                    await db.execute(
                        select(Property).where(Property.owner_id == user.id, Property.is_active.is_(True))
                    )
                )
                .scalars()
                .all()
            )
            for prop in owned_props:
                prop.is_active = False
                await index_property_doc(
                    {
                        "property_id": str(prop.id),
                        "owner_id": str(prop.owner_id),
                        "name": prop.name,
                        "area": prop.area,
                        "city": prop.city,
                        "state": prop.state,
                        "pincode": prop.pincode,
                        "address_line": prop.address_line,
                        "gender_type": prop.gender_type,
                        "amenities": prop.amenities,
                        "is_active": False,
                    }
                )

        # Revoke all device sessions and wipe PII while preserving accounting referential integrity
        sessions = list(
            (await db.execute(select(UserSession).where(UserSession.user_id == user.id)))
            .scalars()
            .all()
        )
        now = datetime.now(UTC)
        ttl = max(3600, get_settings().REFRESH_TOKEN_EXPIRE_DAYS * 86_400)
        for sess in sessions:
            sess.is_active = False
            sess.revoked_at = now
            sess.revoked_reason = "account_deleted"
            await revoke_session_id(str(sess.id), ttl)

        await db.execute(delete(ParentalConsent).where(ParentalConsent.minor_user_id == user.id))

        user.full_name = "Deleted User"
        user.email = f"deleted_{user.id.hex}@deleted.pgpilot.local"
        user.phone = f"del_{user.id.hex[:15]}"
        user.password_hash = None
        user.google_sub = None
        user.date_of_birth = None
        user.email_verified = False
        user.is_active = False
        await db.commit()

        await set_active_user_session(str(user.id), "deleted", ttl)
        await MongoAuditRepository.log_security_event(
            event_type="account_deleted",
            severity="high",
            actor_id=str(user.id),
            actor_role=user.role,
            ip_address=mask_ip_address(client_ip),
            path="/api/auth/delete-account",
            outcome="erased",
        )
        return DeleteAccountResponse(
            deleted=True,
            message="Your account has been permanently deactivated and personal data erased.",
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
