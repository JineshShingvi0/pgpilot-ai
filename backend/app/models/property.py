"""Multi-property inventory models: Property, Room, and Bed."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.encryption import EncryptedString
from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Property(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Paying Guest (PG) building managed by an owner."""

    __tablename__ = "properties"
    __table_args__ = (
        CheckConstraint("gender_type IN ('male', 'female', 'coed')", name="ck_properties_gender"),
        CheckConstraint("default_security_deposit >= 0", name="ck_properties_nonneg_deposit"),
        CheckConstraint("rent_due_day BETWEEN 1 AND 28", name="ck_properties_rent_due_day"),
        Index("idx_properties_owner_area", "owner_id", "area", "is_active"),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    address_line: Mapped[str] = mapped_column(Text, nullable=False)
    area: Mapped[str] = mapped_column(String(100), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(100), nullable=False)
    pincode: Mapped[str] = mapped_column(String(12), nullable=False)
    gender_type: Mapped[str] = mapped_column(String(16), nullable=False)
    default_security_deposit: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0"
    )
    rent_due_day: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=5, server_default="5"
    )
    upi_id: Mapped[str | None] = mapped_column(EncryptedString(), nullable=True)
    upi_qr_image: Mapped[str | None] = mapped_column(Text, nullable=True)
    amenities: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list, server_default="'[]'::jsonb"
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")

    owner = relationship("User", back_populates="owned_properties")
    rooms = relationship("Room", back_populates="property", cascade="all, delete-orphan")


class Room(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Room within a PG property."""

    __tablename__ = "rooms"
    __table_args__ = (
        UniqueConstraint("property_id", "room_number", name="uq_rooms_property_number"),
        CheckConstraint(
            "room_type IN ('single', 'double', 'triple', 'dorm')",
            name="ck_rooms_type",
        ),
        CheckConstraint("base_monthly_rent > 0", name="ck_rooms_positive_rent"),
        CheckConstraint("max_occupancy BETWEEN 1 AND 12", name="ck_rooms_max_occupancy"),
        Index("idx_rooms_property", "property_id"),
    )

    property_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
    )
    room_number: Mapped[str] = mapped_column(String(30), nullable=False)
    floor: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    room_type: Mapped[str] = mapped_column(String(20), nullable=False)
    max_occupancy: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=1, server_default="1"
    )
    base_monthly_rent: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)

    property = relationship("Property", back_populates="rooms")
    beds = relationship("Bed", back_populates="room", cascade="all, delete-orphan")


class Bed(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Individual rentable bed inside a room."""

    __tablename__ = "beds"
    __table_args__ = (
        UniqueConstraint("room_id", "bed_label", name="uq_beds_room_label"),
        CheckConstraint(
            "status IN ('vacant', 'occupied', 'reserved', 'maintenance')",
            name="ck_beds_status",
        ),
        CheckConstraint(
            "monthly_rent_override IS NULL OR monthly_rent_override > 0",
            name="ck_beds_positive_override_rent",
        ),
        Index("idx_beds_room_status", "room_id", "status"),
    )

    room_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
    )
    bed_label: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="vacant", server_default="vacant"
    )
    monthly_rent_override: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    status_changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    room = relationship("Room", back_populates="beds")
