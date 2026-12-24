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
    RefreshRequest,
    RegisterRequest,
    StudentLookupResponse,
    TokenRefreshResponse,
    UserOut,
)
from app.services.auth_service import AuthService

router = APIRouter(tags=["Auth"])

_auth_ip_limit = rate_limit(bucket="auth", max_requests=10, window_seconds=60, scope="ip")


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
    return UserOut.model_validate(current_user)


@router.get("/students/lookup", response_model=StudentLookupResponse)
async def lookup_students(
    q: str = Query(min_length=2, max_length=100),
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> StudentLookupResponse:
    """Owner-only lookup of registered students for the Move-In wizard."""
    return await AuthService.lookup_students(db, q)
