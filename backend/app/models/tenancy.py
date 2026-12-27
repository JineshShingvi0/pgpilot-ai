"""Guided move-in / move-out tenancy and settlement models."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Tenancy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Student bed assignment lifecycle (active -> notice_period -> moved_out)."""

    __tablename__ = "tenancies"
    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'notice_period', 'moved_out', 'cancelled')",
            name="ck_tenancies_status",
        ),
        CheckConstraint("monthly_rent > 0", name="ck_tenancies_positive_rent"),
        CheckConstraint("security_deposit_amount >= 0", name="ck_tenancies_nonneg_deposit"),
        CheckConstraint(
            "deposit_status IN ('pending', 'paid', 'partially_refunded', 'refunded', 'forfeited')",
            name="ck_tenancies_deposit_status",
        ),
        CheckConstraint(
            "billing_cycle_day BETWEEN 1 AND 28",
            name="ck_tenancies_billing_day",
        ),
        Index(
            "uq_tenancies_active_bed",
            "bed_id",
            unique=True,
            postgresql_where=text("status IN ('active', 'notice_period')"),
        ),
        Index(
            "uq_tenancies_active_student",
            "student_id",
            unique=True,
            postgresql_where=text("status IN ('active', 'notice_period')"),
        ),
        Index(
            "idx_tenancies_property_status",
            "property_id",
            "status",
            "expected_move_out_date",
        ),
        Index("idx_tenancies_student_status", "student_id", "status"),
    )

    student_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    property_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("properties.id", ondelete="RESTRICT"),
        nullable=False,
    )
    room_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="RESTRICT"),
        nullable=False,
    )
    bed_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("beds.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="active", server_default="active"
    )
    move_in_date: Mapped[date] = mapped_column(Date, nullable=False)
    expected_move_out_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    actual_move_out_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    monthly_rent: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    security_deposit_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    deposit_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending", server_default="pending"
    )
    billing_cycle_day: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=5, server_default="5"
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    student = relationship("User", back_populates="tenancies")
    property = relationship("Property")
    room = relationship("Room")
    bed = relationship("Bed")
    settlement = relationship("MoveOutSettlement", back_populates="tenancy", uselist=False)


class MoveOutSettlement(UUIDPrimaryKeyMixin, Base):
    """Immutable financial settlement finalized upon move-out."""

    __tablename__ = "move_out_settlements"
    __table_args__ = (
        CheckConstraint("damage_deduction >= 0", name="ck_settlement_nonneg_damage"),
        CheckConstraint("other_deductions >= 0", name="ck_settlement_nonneg_other"),
        CheckConstraint(
            "settlement_status IN ('finalized', 'refunded')",
            name="ck_settlement_status",
        ),
    )

    tenancy_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("tenancies.id", ondelete="RESTRICT"),
        unique=True,
        nullable=False,
    )
    settled_by_owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    security_deposit_held: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    unpaid_rent_deduction: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0"
    )
    damage_deduction: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0"
    )
    other_deductions: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0"
    )
    net_refundable_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    deduction_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    settlement_status: Mapped[str] = mapped_column(String(20), nullable=False)
    settled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    tenancy = relationship("Tenancy", back_populates="settlement")
