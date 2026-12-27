"""Rent ledger, gateway orders, payments, receipts, and webhook schemas."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel


class RentLedgerOut(ORMResponseModel):
    """Rent or deposit charge item."""

    id: UUID
    tenancy_id: UUID
    student_id: UUID
    student_name: str | None = None
    property_id: UUID
    property_name: str | None = None
    room_number: str | None = None
    bed_label: str | None = None
    charge_type: Literal["rent", "security_deposit", "other"]
    billing_month: date | None = None
    amount_due: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    due_date: date
    status: Literal["pending", "partial", "paid", "overdue", "waived"]
    created_at: datetime


class GenerateRentRequest(StrictRequestModel):
    """Generate monthly rent entries idempotently."""

    billing_month: date
    property_id: UUID | None = None


class GenerateRentResponse(ORMResponseModel):
    """Rent generation summary."""

    billing_month: date
    created_count: int
    skipped_existing_count: int


class CreatePaymentOrderRequest(StrictRequestModel):
    """Server-side gateway order creation payload."""

    ledger_entry_id: UUID
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    gateway: Literal["razorpay", "sandbox"] = "razorpay"
    idempotency_key: str = Field(min_length=8, max_length=128, pattern=r"^[A-Za-z0-9_.\-:]+$")


class CheckoutPrefill(ORMResponseModel):
    """Non-secret student checkout prefill details."""

    name: str
    email: str
    contact: str


class CreatePaymentOrderResponse(ORMResponseModel):
    """Gateway order returned to client checkout (never includes key_secret)."""

    payment_order_id: UUID
    ledger_entry_id: UUID
    gateway: str
    gateway_order_id: str
    amount: Decimal
    amount_paise: int
    currency: str
    key_id: str
    status: str
    prefill: CheckoutPrefill


class VerifyPaymentRequest(StrictRequestModel):
    """Client checkout callback verification payload."""

    payment_order_id: UUID
    gateway: Literal["razorpay", "sandbox"] = "razorpay"
    gateway_order_id: str = Field(min_length=4, max_length=128)
    gateway_payment_id: str = Field(min_length=4, max_length=128)
    gateway_signature: str = Field(min_length=16, max_length=256)


class PaymentConfigResponse(ORMResponseModel):
    """Non-secret payment gateway availability flags."""

    razorpay_configured: bool
    sandbox_enabled: bool
    default_gateway: Literal["razorpay", "sandbox"]


class SandboxCompleteRequest(StrictRequestModel):
    """Dev-only test checkout completion payload."""

    payment_order_id: UUID
    method_label: Literal["upi", "card", "netbanking"] = "upi"


class LedgerUPIInfoResponse(ORMResponseModel):
    """Owner UPI ID and QR code configured for a ledger invoice's PG property."""

    ledger_entry_id: UUID
    property_id: UUID
    property_name: str
    upi_id: str | None = None
    upi_qr_image: str | None = None


class UPISubmissionCreate(StrictRequestModel):
    """Student-submitted UTR/transaction reference after paying via Owner UPI/QR."""

    ledger_entry_id: UUID
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    utr_number: str = Field(min_length=6, max_length=64, pattern=r"^[A-Za-z0-9._\-]+$")
    notes: str | None = Field(default=None, max_length=400)


class UPISubmissionReview(StrictRequestModel):
    """Owner verification decision for a student UPI/QR payment proof."""

    status: Literal["approved", "rejected"]
    review_notes: str | None = Field(default=None, max_length=400)


class UPISubmissionOut(ORMResponseModel):
    """Submitted UPI/QR proof record."""

    id: UUID
    ledger_entry_id: UUID
    student_id: UUID
    student_name: str
    property_id: UUID
    property_name: str
    room_number: str | None = None
    bed_label: str | None = None
    charge_type: str
    amount: Decimal
    utr_number: str
    notes: str | None = None
    status: Literal["pending", "approved", "rejected"]
    review_notes: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime


class ManualPaymentRequest(StrictRequestModel):
    """Owner-recorded offline payment payload."""

    ledger_entry_id: UUID
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    payment_method: Literal["cash", "upi_manual", "bank_transfer"]
    reference_number: str | None = Field(default=None, max_length=128)
    notes: str | None = Field(default=None, max_length=500)


class PaymentOut(ORMResponseModel):
    """Recorded payment transaction."""

    id: UUID
    ledger_entry_id: UUID
    student_id: UUID | None = None
    property_id: UUID | None = None
    amount: Decimal
    payment_method: str
    gateway_payment_id: str | None = None
    reference_number: str | None = None
    status: str
    receipt_number: str | None = None
    paid_at: datetime


class ReceiptSummaryOut(ORMResponseModel):
    """Receipt metadata returned on payment confirmation."""

    id: UUID
    receipt_number: str
    issued_at: datetime


class PaymentConfirmResponse(ORMResponseModel):
    """Response returned after gateway verification or manual payment recording."""

    payment: PaymentOut
    ledger_status: Literal["pending", "partial", "paid", "overdue", "waived"]
    remaining_balance: Decimal
    receipt: ReceiptSummaryOut


class ReceiptDetailOut(ORMResponseModel):
    """Full immutable receipt payload."""

    id: UUID
    receipt_number: str
    payment_id: UUID
    student_name: str
    property_name: str
    room_number: str
    bed_label: str
    charge_type: str
    billing_month: date | None = None
    amount_paid: Decimal
    payment_method: str
    gateway_payment_id: str | None = None
    paid_at: datetime
    issued_at: datetime


class WebhookAckResponse(ORMResponseModel):
    """Gateway webhook acknowledgement."""

    received: bool = True
    event_id: str
    status: Literal["processed", "duplicate", "ignored"]
