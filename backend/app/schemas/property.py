"""Multi-property inventory schemas: Properties, Rooms, and Beds."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel


class PropertyCreate(StrictRequestModel):
    """Create PG property request."""

    name: str = Field(min_length=2, max_length=150)
    address_line: str = Field(min_length=4, max_length=500)
    area: str = Field(min_length=2, max_length=100)
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    pincode: str = Field(pattern=r"^[A-Za-z0-9\- ]{4,12}$")
    gender_type: Literal["male", "female", "coed"]
    default_security_deposit: Decimal = Field(
        default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2
    )
    rent_due_day: int = Field(default=5, ge=1, le=28)
    amenities: list[str] = Field(default_factory=list, max_length=30)


class PropertyUpdate(StrictRequestModel):
    """Partial update for a PG property."""

    name: str | None = Field(default=None, min_length=2, max_length=150)
    address_line: str | None = Field(default=None, min_length=4, max_length=500)
    area: str | None = Field(default=None, min_length=2, max_length=100)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    state: str | None = Field(default=None, min_length=2, max_length=100)
    pincode: str | None = Field(default=None, pattern=r"^[A-Za-z0-9\- ]{4,12}$")
    gender_type: Literal["male", "female", "coed"] | None = None
    default_security_deposit: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=2
    )
    rent_due_day: int | None = Field(default=None, ge=1, le=28)
    amenities: list[str] | None = Field(default=None, max_length=30)
    is_active: bool | None = None


class BedCreate(StrictRequestModel):
    """Add a bed to an existing room."""

    bed_label: str = Field(min_length=1, max_length=20)
    monthly_rent_override: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)


class BedUpdate(StrictRequestModel):
    """Update bed label, rent override, or non-occupied status."""

    bed_label: str | None = Field(default=None, min_length=1, max_length=20)
    status: Literal["vacant", "reserved", "maintenance"] | None = None
    monthly_rent_override: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)


class BedOut(ORMResponseModel):
    """Bed representation with effective rent and optional active tenant summary."""

    id: UUID
    room_id: UUID
    bed_label: str
    status: Literal["vacant", "occupied", "reserved", "maintenance"]
    monthly_rent_override: Decimal | None = None
    effective_monthly_rent: Decimal
    current_tenancy_id: UUID | None = None
    current_student_name: str | None = None


class RoomCreate(StrictRequestModel):
    """Create a room and optional initial beds atomically."""

    room_number: str = Field(min_length=1, max_length=30)
    floor: int = Field(default=0, ge=-5, le=100)
    room_type: Literal["single", "double", "triple", "dorm"]
    max_occupancy: int | None = Field(default=None, ge=1, le=12)
    base_monthly_rent: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    bed_labels: list[str] = Field(default_factory=list, max_length=20)


class RoomUpdate(StrictRequestModel):
    """Partial update for a room."""

    room_number: str | None = Field(default=None, min_length=1, max_length=30)
    floor: int | None = Field(default=None, ge=-5, le=100)
    room_type: Literal["single", "double", "triple", "dorm"] | None = None
    max_occupancy: int | None = Field(default=None, ge=1, le=12)
    base_monthly_rent: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)


class RoomOut(ORMResponseModel):
    """Room with nested beds."""

    id: UUID
    property_id: UUID
    room_number: str
    floor: int
    room_type: Literal["single", "double", "triple", "dorm"]
    max_occupancy: int = 1
    base_monthly_rent: Decimal
    beds: list[BedOut] = Field(default_factory=list)


class PropertyOut(ORMResponseModel):
    """Property summary with occupancy metrics."""

    id: UUID
    owner_id: UUID
    name: str
    address_line: str
    area: str
    city: str
    state: str
    pincode: str
    gender_type: Literal["male", "female", "coed"]
    default_security_deposit: Decimal = Decimal("0.00")
    rent_due_day: int = 5
    amenities: list[str]
    is_active: bool
    total_rooms: int = 0
    total_beds: int = 0
    occupied_beds: int = 0
    vacant_beds: int = 0
    occupancy_rate: float = 0.0
    created_at: datetime


class PropertyDetailOut(PropertyOut):
    """Property detail including full room and bed inventory tree."""

    rooms: list[RoomOut] = Field(default_factory=list)


class PropertyDeactivateResponse(ORMResponseModel):
    """Soft deactivation confirmation."""

    id: UUID
    is_active: bool
    message: str
