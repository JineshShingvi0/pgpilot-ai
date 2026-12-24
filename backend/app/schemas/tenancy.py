"""Guided move-in, notice, move-out preview, and atomic settlement schemas."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel


class MoveInRequest(StrictRequestModel):
    """Atomic move-in request assigning a student to a vacant bed."""

    student_id: UUID
    bed_id: UUID
    move_in_date: date
    monthly_rent: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    security_deposit_amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    billing_cycle_day: int = Field(default=5, ge=1, le=28)
    deposit_already_collected: bool = False
    generate_first_month_rent: bool = True
    notes: str | None = Field(default=None, max_length=1000)


class TenancyOut(ORMResponseModel):
    """Tenancy details enriched with student/property/room/bed labels."""

    id: UUID
    student_id: UUID
    student_name: str | None = None
    property_id: UUID
    property_name: str | None = None
    property_area: str | None = None
    room_id: UUID
    room_number: str | None = None
    bed_id: UUID
    bed_label: str | None = None
    status: Literal["active", "notice_period", "moved_out", "cancelled"]
    move_in_date: date
    expected_move_out_date: date | None = None
    actual_move_out_date: date | None = None
    monthly_rent: Decimal
    security_deposit_amount: Decimal
    deposit_status: Literal["pending", "paid", "partially_refunded", "refunded", "forfeited"]
    billing_cycle_day: int
    unpaid_dues_total: Decimal = Decimal("0.00")
    created_at: datetime


class CreatedLedgerBrief(ORMResponseModel):
    """Summary of ledger entries auto-created on move-in."""

    id: UUID
    charge_type: Literal["rent", "security_deposit", "other"]
    billing_month: date | None = None
    amount_due: Decimal
    due_date: date
    status: str


class MoveInResponse(ORMResponseModel):
    """Move-in confirmation payload."""

    tenancy: TenancyOut
    created_ledger_entries: list[CreatedLedgerBrief]


class MyTenanciesResponse(ORMResponseModel):
    """Student's active and historical tenancies."""

    active_tenancy: TenancyOut | None = None
    past_tenancies: list[TenancyOut] = Field(default_factory=list)


class NoticeRequest(StrictRequestModel):
    """Submit move-out notice date."""

    expected_move_out_date: date
    reason: str | None = Field(default=None, max_length=500)


class OpenLedgerBrief(ORMResponseModel):
    """Open unpaid ledger entry shown during move-out preview."""

    id: UUID
    charge_type: str
    billing_month: date | None = None
    balance_due: Decimal
    due_date: date
    status: str


class MoveOutPreviewResponse(ORMResponseModel):
    """Settlement calculation preview before releasing bed."""

    tenancy_id: UUID
    student_name: str
    move_out_date: date
    security_deposit_held: Decimal
    unpaid_rent_total: Decimal
    open_ledger_items: list[OpenLedgerBrief]
    suggested_damage_deduction: Decimal = Decimal("0.00")
    estimated_net_refundable: Decimal


class MoveOutConfirmRequest(StrictRequestModel):
    """Finalize settlement and atomically release bed."""

    actual_move_out_date: date
    damage_deduction: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    other_deductions: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    deduction_notes: str | None = Field(default=None, max_length=1000)
    mark_deposit_refunded: bool = True


class SettlementOut(ORMResponseModel):
    """Finalized move-out settlement record."""

    id: UUID
    security_deposit_held: Decimal
    unpaid_rent_deduction: Decimal
    damage_deduction: Decimal
    other_deductions: Decimal
    net_refundable_amount: Decimal
    deduction_notes: str | None = None
    settlement_status: Literal["finalized", "refunded"]
    settled_at: datetime


class MoveOutConfirmResponse(ORMResponseModel):
    """Move-out confirmation including released bed status."""

    tenancy_id: UUID
    tenancy_status: Literal["moved_out"]
    bed_id: UUID
    bed_status: Literal["vacant"]
    settlement: SettlementOut
