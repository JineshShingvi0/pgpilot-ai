"""Schemas for Founder/Platform Admin overview, directories, and monetization."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel


class PlatformMonetizationOut(ORMResponseModel):
    """Current platform commission and SaaS pricing configuration."""

    rent_commission_percent: Decimal
    move_in_booking_fee: Decimal
    per_bed_saas_fee: Decimal
    updated_at: datetime


class PlatformMonetizationUpdate(StrictRequestModel):
    """Update platform commission and SaaS fee rates."""

    rent_commission_percent: Decimal = Field(ge=0, le=30, max_digits=5, decimal_places=2)
    move_in_booking_fee: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    per_bed_saas_fee: Decimal = Field(ge=0, max_digits=10, decimal_places=2)


class AdminPlatformKPIs(ORMResponseModel):
    """Platform-wide user, inventory, GMV, and revenue metrics."""

    total_owners: int
    active_owners: int
    total_students: int
    active_students: int
    onboarded_residents: int
    pending_consent_students: int
    total_properties: int
    total_beds: int
    occupied_beds: int
    occupancy_rate: float
    total_gmv_collected: Decimal
    total_platform_earned: Decimal
    accrued_unsettled: Decimal
    settled_revenue: Decimal
    rent_commission_earned: Decimal
    move_in_fees_earned: Decimal
    saas_fees_earned: Decimal
    projected_monthly_saas: Decimal


class AdminOwnerRow(ORMResponseModel):
    """Per-owner portfolio and monetization summary."""

    id: UUID
    full_name: str
    email: str
    phone: str
    is_active: bool
    email_verified: bool
    properties_count: int
    total_beds: int
    occupied_beds: int
    active_residents: int
    gmv_collected: Decimal
    platform_earned: Decimal
    accrued_unsettled: Decimal
    created_at: datetime


class AdminStudentRow(ORMResponseModel):
    """Registered/onboarded student summary."""

    id: UUID
    full_name: str
    email: str
    phone: str
    auth_provider: str
    email_verified: bool
    consent_status: str
    is_active: bool
    active_pg_name: str | None = None
    active_unit: str | None = None
    created_at: datetime


class PlatformEarningOut(ORMResponseModel):
    """Individual commission, move-in fee, or SaaS billing row."""

    id: UUID
    source_type: Literal["rent_commission", "move_in_fee", "saas_subscription"]
    owner_id: UUID
    owner_name: str
    property_id: UUID | None = None
    property_name: str | None = None
    reference_id: str
    gross_amount: Decimal
    commission_rate: Decimal
    earned_amount: Decimal
    description: str
    status: Literal["accrued", "settled"]
    settled_at: datetime | None = None
    created_at: datetime


class AdminOverviewResponse(ORMResponseModel):
    """Complete platform admin console payload."""

    kpis: AdminPlatformKPIs
    monetization: PlatformMonetizationOut
    owners: list[AdminOwnerRow]
    students: list[AdminStudentRow]
    earnings: list[PlatformEarningOut]


class GenerateSaaSBillingRequest(StrictRequestModel):
    """Generate monthly per-bed SaaS platform invoices for active owners."""

    billing_month: date


class AdminActionResponse(ORMResponseModel):
    """Confirmation summary for admin batch actions."""

    message: str
    affected_count: int = 0
    amount_inr: Decimal = Decimal("0.00")
