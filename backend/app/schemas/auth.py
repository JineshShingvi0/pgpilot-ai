"""Authentication, registration, token refresh, and student lookup schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import EmailStr, Field, field_validator

from app.core.security import validate_password_strength
from app.schemas.common import ORMResponseModel, StrictRequestModel


class RegisterRequest(StrictRequestModel):
    """User registration payload."""

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")
    password: str = Field(min_length=8, max_length=128)
    role: Literal["owner", "student"]

    @field_validator("password")
    @classmethod
    def _check_password_strength(cls, value: str) -> str:
        validate_password_strength(value)
        return value


class LoginRequest(StrictRequestModel):
    """Email + password login payload."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(StrictRequestModel):
    """Refresh token rotation payload."""

    refresh_token: str = Field(min_length=20, max_length=2048)


class UserOut(ORMResponseModel):
    """Public-safe user profile (never includes password_hash)."""

    id: UUID
    full_name: str
    email: EmailStr
    phone: str
    role: Literal["owner", "student"]
    auth_provider: Literal["local", "google"] = "local"
    email_verified: bool = False
    is_active: bool
    created_at: datetime


class AuthTokenResponse(ORMResponseModel):
    """Auth response with user profile and JWT pair."""

    user: UserOut
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int


class TokenRefreshResponse(ORMResponseModel):
    """Rotated JWT pair."""

    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int


class AuthConfigResponse(ORMResponseModel):
    """Public authentication capabilities exposed to the login/register UI."""

    google_enabled: bool
    google_client_id: str | None = None
    password_registration_enabled: bool


class GoogleAuthRequest(StrictRequestModel):
    """Verified Google Identity Services sign-in / onboarding payload."""

    id_token: str = Field(min_length=20, max_length=4096)
    role: Literal["owner", "student"] | None = None
    phone: str | None = Field(default=None, pattern=r"^\+?[0-9]{10,15}$")


class GoogleAuthResponse(ORMResponseModel):
    """Google auth result: either signed-in tokens or 1-step onboarding prompt."""

    requires_onboarding: bool = False
    email: EmailStr | None = None
    full_name: str | None = None
    user: UserOut | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int | None = None


class StudentLookupItem(ORMResponseModel):
    """Minimal student info returned to owners during Move-In lookup."""

    id: UUID
    full_name: str
    email: EmailStr
    phone: str
    has_active_tenancy: bool


class StudentLookupResponse(ORMResponseModel):
    """Student lookup list wrapper."""

    items: list[StudentLookupItem]
