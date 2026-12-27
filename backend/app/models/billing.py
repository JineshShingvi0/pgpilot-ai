"""Rent ledger, gateway orders, payments, receipts, and webhook idempotency models."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    Sequence,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.encryption import EncryptedString
from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

payment_receipt_seq = Sequence("payment_receipt_seq", start=1, metadata=Base.metadata)


class RentLedger(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Monthly rent and deposit charges owed by a student."""

    __tablename__ = "rent_ledger"
    __table_args__ = (
        CheckConstraint(
            "charge_type IN ('rent', 'security_deposit', 'other')",
            name="ck_rent_ledger_charge_type",
        ),
        CheckConstraint("amount_due > 0", name="ck_rent_ledger_positive_due"),
        CheckConstraint(
            "amount_paid >= 0 AND amount_paid <= amount_due",
            name="ck_rent_ledger_valid_paid",
        ),
        CheckConstraint(
            "status IN ('pending', 'partial', 'paid', 'overdue', 'waived')",
            name="ck_rent_ledger_status",
        ),
        Index(
            "uq_rent_ledger_monthly_rent",
            "tenancy_id",
            "billing_month",
            "charge_type",
            unique=True,
            postgresql_where=text("charge_type = 'rent'"),
        ),
        Index(
            "idx_rent_ledger_property_month_status",
            "property_id",
            "billing_month",
            "status",
        ),
        Index("idx_rent_ledger_student_status", "student_id", "status", "due_date"),
    )

    tenancy_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("tenancies.id", ondelete="RESTRICT"),
        nullable=False,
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
    charge_type: Mapped[str] = mapped_column(String(24), nullable=False)
    billing_month: Mapped[date | None] = mapped_column(Date, nullable=True)
    amount_due: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    amount_paid: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default="0"
    )
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", server_default="pending"
    )

    tenancy = relationship("Tenancy")
    student = relationship("User")
    property = relationship("Property")


class PaymentOrder(UUIDPrimaryKeyMixin, Base):
    """Server-created gateway payment intent/order."""

    __tablename__ = "payment_orders"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_payment_orders_positive_amount"),
        CheckConstraint("amount_paise > 0", name="ck_payment_orders_positive_paise"),
        CheckConstraint(
            "status IN ('created', 'attempted', 'paid', 'failed', 'expired')",
            name="ck_payment_orders_status",
        ),
        Index("idx_payment_orders_ledger", "ledger_entry_id"),
    )

    ledger_entry_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("rent_ledger.id", ondelete="RESTRICT"),
        nullable=False,
    )
    student_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    gateway: Mapped[str] = mapped_column(
        String(24), nullable=False, default="razorpay", server_default="razorpay"
    )
    gateway_order_id: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="INR", server_default="INR")
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="created", server_default="created"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    ledger_entry = relationship("RentLedger")


class Payment(UUIDPrimaryKeyMixin, Base):
    """Verified online or manually recorded payment transaction."""

    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_payments_positive_amount"),
        CheckConstraint(
            "payment_method IN ('razorpay', 'sandbox', 'stripe', 'upi_manual', 'cash', 'bank_transfer')",
            name="ck_payments_method",
        ),
        CheckConstraint(
            "status IN ('captured', 'failed', 'refunded')",
            name="ck_payments_status",
        ),
        Index("idx_payments_property_paid_at", "property_id", "paid_at"),
        Index("idx_payments_student", "student_id"),
    )

    ledger_entry_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("rent_ledger.id", ondelete="RESTRICT"),
        nullable=False,
    )
    payment_order_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("payment_orders.id", ondelete="SET NULL"),
        nullable=True,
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
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    payment_method: Mapped[str] = mapped_column(String(24), nullable=False)
    gateway_payment_id: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    reference_number: Mapped[str | None] = mapped_column(EncryptedString(), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    ledger_entry = relationship("RentLedger")
    receipt = relationship("PaymentReceipt", back_populates="payment", uselist=False)


class PaymentReceipt(UUIDPrimaryKeyMixin, Base):
    """Immutable receipt snapshot issued on payment capture."""

    __tablename__ = "payment_receipts"

    payment_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("payments.id", ondelete="RESTRICT"),
        unique=True,
        nullable=False,
    )
    receipt_number: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    receipt_snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    payment = relationship("Payment", back_populates="receipt")


class WebhookEvent(UUIDPrimaryKeyMixin, Base):
    """Idempotency ledger for verified gateway webhooks."""

    __tablename__ = "webhook_events"
    __table_args__ = (
        UniqueConstraint("provider", "gateway_event_id", name="uq_webhook_provider_event"),
    )

    provider: Mapped[str] = mapped_column(String(24), nullable=False)
    gateway_event_id: Mapped[str] = mapped_column(String(128), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    processed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UPISubmission(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Student-submitted direct UPI/QR payment proof awaiting owner verification."""

    __tablename__ = "upi_submissions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_upi_submissions_positive_amount"),
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')",
            name="ck_upi_submissions_status",
        ),
        Index("idx_upi_submissions_owner_status", "owner_id", "status", "created_at"),
        Index("idx_upi_submissions_student", "student_id", "created_at"),
    )

    ledger_entry_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("rent_ledger.id", ondelete="RESTRICT"),
        nullable=False,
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
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    utr_number: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", server_default="pending"
    )
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    ledger_entry = relationship("RentLedger")
    student = relationship("User", foreign_keys=[student_id])
    property = relationship("Property")
