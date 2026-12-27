"""Authentication, registration, token refresh, and student lookup schemas."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import EmailStr, Field, field_validator

from app.core.security import validate_password_strength
from app.schemas.common import ORMResponseModel, StrictRequestModel


class RegisterRequest(StrictRequestModel):
    """User registration payload with server-side age check."""

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")
    password: str = Field(min_length=8, max_length=128)
    role: Literal["owner", "student"]
    date_of_birth: date
    parent_email: EmailStr | None = None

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
    role: Literal["owner", "student", "admin"]
    is_admin: bool = False
    auth_provider: Literal["local", "google"] = "local"
    email_verified: bool = False
    is_minor: bool = False
    age_verified: bool = False
    consent_status: Literal[
        "not_required", "pending_parent_consent", "approved", "rejected"
    ] = "not_required"
    is_active: bool
    created_at: datetime


class AuthTokenResponse(ORMResponseModel):
    """Auth response with user profile and JWT pair (or pending parental consent)."""

    user: UserOut
    requires_parent_consent: bool = False
    parent_email_masked: str | None = None
    consent_email_sent: bool = False
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int | None = None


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
    date_of_birth: date | None = None
    parent_email: EmailStr | None = None


class GoogleAuthResponse(ORMResponseModel):
    """Google auth result: signed-in tokens, onboarding prompt, or pending parental consent."""

    requires_onboarding: bool = False
    requires_parent_consent: bool = False
    consent_email_sent: bool = False
    parent_email_masked: str | None = None
    email: EmailStr | None = None
    full_name: str | None = None
    user: UserOut | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int | None = None


class ParentConsentDetailsResponse(ORMResponseModel):
    """Details shown to the parent when opening the Gmail consent link."""

    minor_full_name: str
    minor_email_masked: str
    minor_role: Literal["owner", "student"]
    minor_age: int
    parent_email_masked: str
    google_verification_required: bool
    expires_at: datetime


class ParentConsentApproveRequest(StrictRequestModel):
    """Parental approval submission payload."""

    token: str = Field(min_length=20, max_length=256)
    parent_full_name: str = Field(min_length=2, max_length=120)
    agreed: bool
    parent_google_id_token: str | None = Field(default=None, min_length=20, max_length=4096)


class ParentConsentRejectRequest(StrictRequestModel):
    """Parental rejection payload."""

    token: str = Field(min_length=20, max_length=256)


class ParentConsentActionResponse(ORMResponseModel):
    """Confirmation after parent approves or rejects consent."""

    status: Literal["approved", "rejected"]
    message: str


class ParentConsentResendRequest(StrictRequestModel):
    """Resend consent link after authenticating minor's Google or password credentials."""

    id_token: str | None = Field(default=None, min_length=20, max_length=4096)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=1, max_length=128)


class ParentConsentResendResponse(ORMResponseModel):
    """Result of resending a parental consent email."""

    email_sent: bool
    parent_email_masked: str
    message: str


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


class UserSessionOut(ORMResponseModel):
    """Visible device/session entry so users can inspect and kick out devices."""

    id: UUID
    device_name: str
    user_agent: str
    ip_masked: str
    region: str
    is_active: bool
    is_current: bool = False
    created_at: datetime
    last_seen_at: datetime
    revoked_at: datetime | None = None
    revoked_reason: str | None = None


class SessionListResponse(ORMResponseModel):
    """List of active and recent login devices."""

    single_device_enforced: bool = True
    sessions: list[UserSessionOut]


class SessionRevokeResponse(ORMResponseModel):
    """Confirmation of kicked/revoked device session."""

    revoked_count: int
    message: str


class LinkSafetyCheckRequest(StrictRequestModel):
    """Validate an external URL against SSRF and egress allowlist policy."""

    url: str = Field(min_length=4, max_length=2048)


class LinkSafetyCheckResponse(ORMResponseModel):
    """SSRF and egress validation verdict."""

    allowed: bool
    ssrf_safe: bool
    egress_allowed: bool
    reason: str


class DeleteAccountRequest(StrictRequestModel):
    """Self-service account deletion request for Google Play Store / privacy compliance."""

    confirm_text: Literal["DELETE"]
    password: str | None = Field(default=None, max_length=128)


class DeleteAccountResponse(ORMResponseModel):
    """Confirmation that personal data has been erased and sessions revoked."""

    deleted: bool
    message: str
