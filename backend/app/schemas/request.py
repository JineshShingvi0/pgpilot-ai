"""Schemas for student PG discovery and room stay requests."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel


class PGDiscoveryRoomOption(ORMResponseModel):
    """Per-room-type availability, rent, and people-allowed summary."""

    room_type: Literal["single", "double", "triple", "dorm"]
    people_allowed: int
    min_monthly_rent: Decimal
    max_monthly_rent: Decimal
    vacant_beds: int
    total_beds: int


class PGDiscoveryOut(ORMResponseModel):
    """PG listing card returned to students searching localities."""

    id: UUID
    name: str
    address_line: str
    area: str
    city: str
    state: str
    pincode: str
    gender_type: Literal["male", "female", "coed"]
    security_deposit_amount: Decimal
    rent_due_day: int
    rent_due_window: str
    min_monthly_rent: Decimal | None = None
    max_monthly_rent: Decimal | None = None
    amenities: list[str]
    vacant_beds_total: int
    total_beds: int
    room_options: list[PGDiscoveryRoomOption]
    existing_request_status: Literal["pending", "approved", "rejected", "cancelled"] | None = None


class PGDiscoveryListResponse(ORMResponseModel):
    """Paginated discovery search response with distinct locality facets."""

    items: list[PGDiscoveryOut]
    total: int
    limit: int
    offset: int
    available_localities: list[str]


class StayRequestCreate(StrictRequestModel):
    """Student room request sent to a PG owner."""

    property_id: UUID
    preferred_room_type: Literal["single", "double", "triple", "dorm"]
    preferred_move_in_date: date
    occupants_count: int = Field(default=1, ge=1, le=6)
    student_notes: str | None = Field(default=None, max_length=500)


class StayRequestRespond(StrictRequestModel):
    """Owner response to a student's room request."""

    status: Literal["approved", "rejected"]
    owner_response_note: str | None = Field(default=None, max_length=500)


class StayRequestOut(ORMResponseModel):
    """Room inquiry / stay request details."""

    id: UUID
    student_id: UUID
    student_name: str
    student_email: str | None = None
    student_phone: str | None = None
    property_id: UUID
    property_name: str
    property_area: str
    property_city: str
    gender_type: Literal["male", "female", "coed"]
    preferred_room_type: Literal["single", "double", "triple", "dorm"]
    people_allowed: int
    monthly_rent_estimate: Decimal | None = None
    security_deposit_amount: Decimal
    rent_due_day: int
    rent_due_window: str
    preferred_move_in_date: date
    occupants_count: int
    student_notes: str | None = None
    status: Literal["pending", "approved", "rejected", "cancelled"]
    owner_response_note: str | None = None
    responded_at: datetime | None = None
    created_at: datetime
