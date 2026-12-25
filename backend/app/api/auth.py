"""Authentication, token refresh, profile, and owner student lookup routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_owner
from app.core.rate_limit import rate_limit
from app.models.user import User
from app.schemas.auth import (
    AuthConfigResponse,
    AuthTokenResponse,
    GoogleAuthRequest,
    GoogleAuthResponse,
    LoginRequest,
    ParentConsentActionResponse,
    ParentConsentApproveRequest,
    ParentConsentDetailsResponse,
    ParentConsentRejectRequest,
    ParentConsentResendRequest,
    ParentConsentResendResponse,
    RefreshRequest,
    RegisterRequest,
    StudentLookupResponse,
    TokenRefreshResponse,
    UserOut,
)
from app.services.auth_service import AuthService, build_user_out

router = APIRouter(tags=["Auth"])

_auth_ip_limit = rate_limit(bucket="auth", max_requests=10, window_seconds=60, scope="ip")
_consent_resend_limit = rate_limit(
    bucket="consent_resend", max_requests=3, window_seconds=60, scope="ip"
)


@router.get("/auth/config", response_model=AuthConfigResponse)
async def auth_config() -> AuthConfigResponse:
    """Expose public sign-in capabilities (Google Client ID / registration policy)."""
    return AuthService.get_auth_config()


@router.post(
    "/auth/google",
    response_model=GoogleAuthResponse,
    dependencies=[Depends(_auth_ip_limit)],
)
async def google_auth(
    payload: GoogleAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> GoogleAuthResponse:
    """Verify Google ID token server-side and sign in or complete verified registration."""
    return await AuthService.authenticate_google(db, payload)


@router.get(
    "/auth/parent-consent/verify",
    response_model=ParentConsentDetailsResponse,
    dependencies=[Depends(_auth_ip_limit)],
)
async def verify_parent_consent(
    token: str = Query(min_length=20, max_length=256),
    db: AsyncSession = Depends(get_db),
) -> ParentConsentDetailsResponse:
    """Validate one-time parental consent token and return minor's summary."""
    return await AuthService.verify_parent_consent_token(db, token)


@router.post(
    "/auth/parent-consent/approve",
    response_model=ParentConsentActionResponse,
    dependencies=[Depends(_auth_ip_limit)],
)
async def approve_parent_consent(
    payload: ParentConsentApproveRequest,
    db: AsyncSession = Depends(get_db),
) -> ParentConsentActionResponse:
    """Approve parental consent (with parent Gmail verification when Google Sign-In is active)."""
    return await AuthService.approve_parent_consent(db, payload)


@router.post(
    "/auth/parent-consent/reject",
    response_model=ParentConsentActionResponse,
    dependencies=[Depends(_auth_ip_limit)],
)
async def reject_parent_consent(
    payload: ParentConsentRejectRequest,
    db: AsyncSession = Depends(get_db),
) -> ParentConsentActionResponse:
    """Decline parental consent and keep minor's account inactive."""
    return await AuthService.reject_parent_consent(db, payload.token)


@router.post(
    "/auth/parent-consent/resend",
    response_model=ParentConsentResendResponse,
    dependencies=[Depends(_consent_resend_limit)],
)
async def resend_parent_consent(
    payload: ParentConsentResendRequest,
    db: AsyncSession = Depends(get_db),
) -> ParentConsentResendResponse:
    """Resend fresh 48h parental consent link to the parent's Gmail."""
    return await AuthService.resend_parent_consent(db, payload)


@router.post(
    "/auth/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_auth_ip_limit)],
)
async def register(
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    """Register an owner or student account with Argon2id password hashing."""
    return await AuthService.register(db, payload)


@router.post(
    "/auth/login",
    response_model=AuthTokenResponse,
    dependencies=[Depends(_auth_ip_limit)],
)
async def login(
    payload: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    """Authenticate and return JWT access + refresh tokens."""
    return await AuthService.login(db, payload)


@router.post(
    "/auth/refresh",
    response_model=TokenRefreshResponse,
    dependencies=[Depends(_auth_ip_limit)],
)
async def refresh(
    payload: RefreshRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenRefreshResponse:
    """Rotate refresh token and revoke previous refresh JTI in Redis."""
    return await AuthService.refresh(db, payload.refresh_token)


@router.get("/auth/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return authenticated user profile."""
    return build_user_out(current_user)


@router.get("/students/lookup", response_model=StudentLookupResponse)
async def lookup_students(
    q: str = Query(min_length=2, max_length=100),
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> StudentLookupResponse:
    """Owner-only lookup of registered students for the Move-In wizard."""
    return await AuthService.lookup_students(db, q)
