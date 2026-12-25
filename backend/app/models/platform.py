"""Platform monetization config and commission/SaaS earnings ledger models."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PlatformConfig(TimestampMixin, Base):
    """Singleton platform commission and SaaS pricing rules editable by founder/admin."""

    __tablename__ = "platform_config"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_platform_config_singleton"),
        CheckConstraint(
            "rent_commission_percent >= 0 AND rent_commission_percent <= 30",
            name="ck_platform_config_commission_range",
        ),
        CheckConstraint(
            "move_in_booking_fee >= 0",
            name="ck_platform_config_move_in_fee_nonneg",
        ),
        CheckConstraint(
            "per_bed_saas_fee >= 0",
            name="ck_platform_config_saas_fee_nonneg",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    rent_commission_percent: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, default=Decimal("2.50"), server_default="2.50"
    )
    move_in_booking_fee: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("499.00"), server_default="499.00"
    )
    per_bed_saas_fee: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("49.00"), server_default="49.00"
    )


class PlatformEarning(UUIDPrimaryKeyMixin, Base):
    """Immutable platform revenue ledger (rent commissions, move-in fees, SaaS billing)."""

    __tablename__ = "platform_earnings"
    __table_args__ = (
        CheckConstraint(
            "source_type IN ('rent_commission', 'move_in_fee', 'saas_subscription')",
            name="ck_platform_earnings_source_type",
        ),
        CheckConstraint("gross_amount >= 0", name="ck_platform_earnings_gross_nonneg"),
        CheckConstraint("earned_amount >= 0", name="ck_platform_earnings_earned_nonneg"),
        CheckConstraint(
            "status IN ('accrued', 'settled')",
            name="ck_platform_earnings_status",
        ),
        Index(
            "uq_platform_earnings_source_ref",
            "source_type",
            "reference_id",
            unique=True,
        ),
        Index("idx_platform_earnings_owner_status", "owner_id", "status", "created_at"),
    )

    source_type: Mapped[str] = mapped_column(String(32), nullable=False)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    property_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("properties.id", ondelete="SET NULL"),
        nullable=True,
    )
    reference_id: Mapped[str] = mapped_column(String(120), nullable=False)
    gross_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    commission_rate: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, default=Decimal("0.00"), server_default="0"
    )
    earned_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="accrued", server_default="accrued"
    )
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
