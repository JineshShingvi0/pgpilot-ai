"""Rent ledger, payment gateway orchestration, idempotent webhooks, and receipts."""

from __future__ import annotations

import calendar
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.mongo import MongoAuditRepository
from app.core.redis_client import cache_invalidate_prefix, distributed_lock
from app.models.billing import (
    Payment,
    PaymentOrder,
    PaymentReceipt,
    RentLedger,
    UPISubmission,
    WebhookEvent,
)
from app.models.property import Bed, Property, Room
from app.models.tenancy import Tenancy
from app.models.user import User
from app.payments.base import PaymentGatewayError
from app.payments.registry import get_payment_adapter
from app.payments.sandbox_adapter import SandboxPaymentAdapter
from app.schemas.billing import (
    CheckoutPrefill,
    CreatePaymentOrderRequest,
    CreatePaymentOrderResponse,
    GenerateRentResponse,
    LedgerUPIInfoResponse,
    ManualPaymentRequest,
    PaymentConfirmResponse,
    PaymentOut,
    ReceiptDetailOut,
    ReceiptSummaryOut,
    RentLedgerOut,
    SandboxCompleteRequest,
    UPISubmissionCreate,
    UPISubmissionOut,
    UPISubmissionReview,
    VerifyPaymentRequest,
    WebhookAckResponse,
)
from app.services.admin_service import AdminService


async def _next_receipt_number(db: AsyncSession) -> str:
    seq_val = (await db.execute(text("SELECT nextval('payment_receipt_seq')"))).scalar_one()
    year = datetime.now(UTC).year
    return f"PGP-{year}-{int(seq_val):06d}"


class BillingService:
    """Manages monthly rent ledgers, Razorpay orders/webhooks, manual payments, and receipts."""

    @staticmethod
    async def list_ledger(
        db: AsyncSession,
        actor: User,
        *,
        property_id: UUID | None = None,
        student_id: UUID | None = None,
        status_filter: str | None = None,
        charge_type: str | None = None,
        billing_month: date | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[RentLedgerOut], int]:
        filters: list[Any] = []
        if actor.role == "owner":
            filters.append(Property.owner_id == actor.id)
            if property_id:
                filters.append(RentLedger.property_id == property_id)
            if student_id:
                filters.append(RentLedger.student_id == student_id)
        else:
            filters.append(RentLedger.student_id == actor.id)

        if status_filter:
            filters.append(RentLedger.status == status_filter)
        if charge_type:
            filters.append(RentLedger.charge_type == charge_type)
        if billing_month:
            filters.append(RentLedger.billing_month == billing_month.replace(day=1))

        total = int(
            (
                await db.execute(
                    select(func.count(RentLedger.id))
                    .join(Property, RentLedger.property_id == Property.id)
                    .where(*filters)
                )
            ).scalar_one()
        )

        rows = (
            await db.execute(
                select(
                    RentLedger,
                    User.full_name,
                    Property.name,
                    Room.room_number,
                    Bed.bed_label,
                )
                .join(User, RentLedger.student_id == User.id)
                .join(Property, RentLedger.property_id == Property.id)
                .join(Tenancy, RentLedger.tenancy_id == Tenancy.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(*filters)
                .order_by(RentLedger.due_date.desc(), RentLedger.created_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()

        items = [
            RentLedgerOut(
                id=led.id,
                tenancy_id=led.tenancy_id,
                student_id=led.student_id,
                student_name=student_name,
                property_id=led.property_id,
                property_name=prop_name,
                room_number=room_num,
                bed_label=bed_lbl,
                charge_type=led.charge_type,  # type: ignore[arg-type]
                billing_month=led.billing_month,
                amount_due=led.amount_due,
                amount_paid=led.amount_paid,
                balance_due=led.amount_due - led.amount_paid,
                due_date=led.due_date,
                status=led.status,  # type: ignore[arg-type]
                created_at=led.created_at,
            )
            for led, student_name, prop_name, room_num, bed_lbl in rows
        ]
        return items, total

    @staticmethod
    async def generate_monthly_rent(
        db: AsyncSession,
        *,
        billing_month: date,
        owner_id: UUID | None = None,
        property_id: UUID | None = None,
    ) -> GenerateRentResponse:
        month_start = billing_month.replace(day=1)
        last_day = calendar.monthrange(month_start.year, month_start.month)[1]

        filters = [Tenancy.status.in_(("active", "notice_period"))]
        if owner_id is not None:
            filters.append(Property.owner_id == owner_id)
        if property_id is not None:
            filters.append(Tenancy.property_id == property_id)

        tenancies = list(
            (
                await db.execute(
                    select(Tenancy)
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(*filters)
                )
            )
            .scalars()
            .all()
        )
        existing_ids = set(
            (
                await db.execute(
                    select(RentLedger.tenancy_id).where(
                        RentLedger.billing_month == month_start,
                        RentLedger.charge_type == "rent",
                    )
                )
            )
            .scalars()
            .all()
        )

        created_count = 0
        skipped_count = 0
        today = date.today()

        for t in tenancies:
            if t.id in existing_ids:
                skipped_count += 1
                continue
            due_day = min(t.billing_cycle_day, last_day)
            due_dt = month_start.replace(day=due_day)
            initial_status = "overdue" if due_dt < today else "pending"
            db.add(
                RentLedger(
                    tenancy_id=t.id,
                    student_id=t.student_id,
                    property_id=t.property_id,
                    charge_type="rent",
                    billing_month=month_start,
                    amount_due=t.monthly_rent,
                    amount_paid=Decimal("0.00"),
                    due_date=due_dt,
                    status=initial_status,
                )
            )
            created_count += 1

        await db.commit()
        if owner_id:
            await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return GenerateRentResponse(
            billing_month=month_start,
            created_count=created_count,
            skipped_existing_count=skipped_count,
        )

    @staticmethod
    async def mark_overdue_ledgers(db: AsyncSession) -> int:
        """Daily job helper: transition past-due pending/partial entries to overdue."""
        today = date.today()
        entries = list(
            (
                await db.execute(
                    select(RentLedger).where(
                        RentLedger.due_date < today,
                        RentLedger.status.in_(("pending", "partial")),
                    )
                )
            )
            .scalars()
            .all()
        )
        for entry in entries:
            entry.status = "overdue"
        await db.commit()
        return len(entries)

    @staticmethod
    async def create_payment_order(
        db: AsyncSession, actor: User, payload: CreatePaymentOrderRequest
    ) -> CreatePaymentOrderResponse:
        async with distributed_lock(f"pay_order:{payload.ledger_entry_id}", ttl_ms=10_000) as locked:
            if not locked:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another payment order is currently being initialized for this invoice",
                )

            row = (
                await db.execute(
                    select(RentLedger, Property.owner_id, User)
                    .join(Property, RentLedger.property_id == Property.id)
                    .join(User, RentLedger.student_id == User.id)
                    .where(RentLedger.id == payload.ledger_entry_id)
                )
            ).first()
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Ledger entry not found"
                )
            ledger, prop_owner_id, student = row

            if actor.role == "student" and ledger.student_id != actor.id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
            if actor.role == "owner" and prop_owner_id != actor.id:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

            # Check idempotency key first
            existing_order = (
                await db.execute(
                    select(PaymentOrder).where(
                        PaymentOrder.idempotency_key == payload.idempotency_key
                    )
                )
            ).scalar_one_or_none()
            if existing_order is not None:
                if (
                    existing_order.ledger_entry_id != ledger.id
                    or existing_order.amount != payload.amount
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Idempotency key already used for a different payment request",
                    )
                key_id = (
                    get_settings().RAZORPAY_KEY_ID.strip()
                    if existing_order.gateway == "razorpay"
                    else ""
                )
                return CreatePaymentOrderResponse(
                    payment_order_id=existing_order.id,
                    ledger_entry_id=existing_order.ledger_entry_id,
                    gateway=existing_order.gateway,
                    gateway_order_id=existing_order.gateway_order_id,
                    amount=existing_order.amount,
                    amount_paise=existing_order.amount_paise,
                    currency=existing_order.currency,
                    key_id=key_id,
                    status=existing_order.status,
                    prefill=CheckoutPrefill(
                        name=student.full_name, email=student.email, contact=student.phone
                    ),
                )

            if ledger.status in ("paid", "waived"):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Invoice is already settled",
                )

            balance_due = ledger.amount_due - ledger.amount_paid
            if payload.amount > balance_due:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Amount exceeds remaining balance of {balance_due}",
                )

            try:
                adapter = get_payment_adapter(payload.gateway)
                gw_order = await adapter.create_order(
                    amount=payload.amount,
                    currency="INR",
                    receipt_ref=f"led_{str(ledger.id).replace('-', '')[:24]}",
                    notes={
                        "ledger_entry_id": str(ledger.id),
                        "student_id": str(student.id),
                        "property_id": str(ledger.property_id),
                    },
                )
            except PaymentGatewayError as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=str(exc),
                ) from exc

            order = PaymentOrder(
                ledger_entry_id=ledger.id,
                student_id=student.id,
                gateway=gw_order.gateway,
                gateway_order_id=gw_order.gateway_order_id,
                idempotency_key=payload.idempotency_key,
                amount=gw_order.amount,
                amount_paise=gw_order.amount_paise,
                currency=gw_order.currency,
                status="created",
            )
            db.add(order)
            await db.commit()
            await db.refresh(order)

            await MongoAuditRepository.log_payment_event(
                event_name="payment_order_created",
                gateway=order.gateway,
                student_id=str(student.id),
                property_id=str(ledger.property_id),
                ledger_entry_id=str(ledger.id),
                amount_inr=str(order.amount),
                status="created",
                metadata={"gateway_order_id": order.gateway_order_id},
            )

            return CreatePaymentOrderResponse(
                payment_order_id=order.id,
                ledger_entry_id=order.ledger_entry_id,
                gateway=order.gateway,
                gateway_order_id=order.gateway_order_id,
                amount=order.amount,
                amount_paise=order.amount_paise,
                currency=order.currency,
                key_id=gw_order.public_key_id,
                status=order.status,
                prefill=CheckoutPrefill(
                    name=student.full_name, email=student.email, contact=student.phone
                ),
            )

    @staticmethod
    async def _record_captured_payment(
        db: AsyncSession,
        *,
        ledger: RentLedger,
        amount: Decimal,
        payment_method: str,
        payment_order: PaymentOrder | None = None,
        gateway_payment_id: str | None = None,
        reference_number: str | None = None,
        notes: str | None = None,
    ) -> PaymentConfirmResponse:
        # Idempotent return if gateway_payment_id already captured
        if gateway_payment_id:
            existing = (
                await db.execute(
                    select(Payment, PaymentReceipt)
                    .join(PaymentReceipt, PaymentReceipt.payment_id == Payment.id)
                    .where(Payment.gateway_payment_id == gateway_payment_id)
                )
            ).first()
            if existing is not None:
                pay_obj, rcpt_obj = existing
                return PaymentConfirmResponse(
                    payment=PaymentOut(
                        id=pay_obj.id,
                        ledger_entry_id=pay_obj.ledger_entry_id,
                        student_id=pay_obj.student_id,
                        property_id=pay_obj.property_id,
                        amount=pay_obj.amount,
                        payment_method=pay_obj.payment_method,
                        gateway_payment_id=pay_obj.gateway_payment_id,
                        reference_number=pay_obj.reference_number,
                        status=pay_obj.status,
                        receipt_number=rcpt_obj.receipt_number,
                        paid_at=pay_obj.paid_at,
                    ),
                    ledger_status=ledger.status,  # type: ignore[arg-type]
                    remaining_balance=ledger.amount_due - ledger.amount_paid,
                    receipt=ReceiptSummaryOut(
                        id=rcpt_obj.id,
                        receipt_number=rcpt_obj.receipt_number,
                        issued_at=rcpt_obj.issued_at,
                    ),
                )

        remaining = ledger.amount_due - ledger.amount_paid
        if amount > remaining:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Payment amount exceeds remaining invoice balance",
            )

        now = datetime.now(UTC)
        payment = Payment(
            ledger_entry_id=ledger.id,
            payment_order_id=payment_order.id if payment_order else None,
            student_id=ledger.student_id,
            property_id=ledger.property_id,
            amount=amount,
            payment_method=payment_method,
            gateway_payment_id=gateway_payment_id,
            reference_number=reference_number,
            status="captured",
            notes=notes,
            paid_at=now,
        )
        db.add(payment)
        await db.flush()

        ledger.amount_paid = ledger.amount_paid + amount
        if ledger.amount_paid >= ledger.amount_due:
            ledger.status = "paid"
        else:
            ledger.status = "partial"

        if payment_order is not None:
            payment_order.status = "paid"

        if ledger.charge_type == "security_deposit" and ledger.status == "paid":
            tenancy = (
                await db.execute(select(Tenancy).where(Tenancy.id == ledger.tenancy_id))
            ).scalar_one()
            tenancy.deposit_status = "paid"

        meta_row = (
            await db.execute(
                select(User.full_name, Property.name, Property.owner_id, Room.room_number, Bed.bed_label)
                .select_from(Tenancy)
                .join(User, Tenancy.student_id == User.id)
                .join(Property, Tenancy.property_id == Property.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(Tenancy.id == ledger.tenancy_id)
            )
        ).one()
        student_name, prop_name, owner_id, room_num, bed_lbl = meta_row

        receipt_num = await _next_receipt_number(db)
        receipt = PaymentReceipt(
            payment_id=payment.id,
            receipt_number=receipt_num,
            receipt_snapshot={
                "receipt_number": receipt_num,
                "student_name": student_name,
                "property_name": prop_name,
                "room_number": room_num,
                "bed_label": bed_lbl,
                "charge_type": ledger.charge_type,
                "billing_month": ledger.billing_month.isoformat() if ledger.billing_month else None,
                "amount_paid": str(amount),
                "payment_method": payment_method,
                "gateway_payment_id": gateway_payment_id,
                "paid_at": now.isoformat(),
            },
            issued_at=now,
        )
        db.add(receipt)
        await AdminService.accrue_payment_commission(
            db, payment=payment, property_id=ledger.property_id
        )
        await db.commit()
        await db.refresh(payment)
        await db.refresh(receipt)

        await cache_invalidate_prefix(f"analytics:{owner_id}:")
        await MongoAuditRepository.log_payment_event(
            event_name="payment_captured",
            gateway=payment_method,
            student_id=str(ledger.student_id),
            property_id=str(ledger.property_id),
            ledger_entry_id=str(ledger.id),
            amount_inr=str(amount),
            status="captured",
            metadata={
                "payment_id": str(payment.id),
                "gateway_payment_id": gateway_payment_id,
                "receipt_number": receipt_num,
            },
        )

        return PaymentConfirmResponse(
            payment=PaymentOut(
                id=payment.id,
                ledger_entry_id=payment.ledger_entry_id,
                student_id=payment.student_id,
                property_id=payment.property_id,
                amount=payment.amount,
                payment_method=payment.payment_method,
                gateway_payment_id=payment.gateway_payment_id,
                reference_number=payment.reference_number,
                status=payment.status,
                receipt_number=receipt.receipt_number,
                paid_at=payment.paid_at,
            ),
            ledger_status=ledger.status,  # type: ignore[arg-type]
            remaining_balance=ledger.amount_due - ledger.amount_paid,
            receipt=ReceiptSummaryOut(
                id=receipt.id,
                receipt_number=receipt.receipt_number,
                issued_at=receipt.issued_at,
            ),
        )

    @staticmethod
    async def verify_payment(
        db: AsyncSession, actor: User, payload: VerifyPaymentRequest
    ) -> PaymentConfirmResponse:
        row = (
            await db.execute(
                select(PaymentOrder, RentLedger, Property.owner_id)
                .join(RentLedger, PaymentOrder.ledger_entry_id == RentLedger.id)
                .join(Property, RentLedger.property_id == Property.id)
                .where(PaymentOrder.id == payload.payment_order_id)
                .with_for_update(of=(PaymentOrder, RentLedger))
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Payment order not found"
            )
        order, ledger, prop_owner_id = row

        if actor.role == "student" and order.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "owner" and prop_owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if order.gateway != payload.gateway or order.gateway_order_id != payload.gateway_order_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Gateway order mismatch",
            )

        try:
            adapter = get_payment_adapter(payload.gateway)
            sig_ok = adapter.verify_payment_signature(
                gateway_order_id=payload.gateway_order_id,
                gateway_payment_id=payload.gateway_payment_id,
                signature=payload.gateway_signature,
            )
        except PaymentGatewayError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

        if not sig_ok:
            await MongoAuditRepository.log_payment_event(
                event_name="payment_signature_invalid",
                gateway=payload.gateway,
                student_id=str(ledger.student_id),
                property_id=str(ledger.property_id),
                ledger_entry_id=str(ledger.id),
                amount_inr=str(order.amount),
                status="rejected",
                metadata={"gateway_order_id": payload.gateway_order_id},
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid payment signature",
            )

        return await BillingService._record_captured_payment(
            db,
            ledger=ledger,
            amount=order.amount,
            payment_method=order.gateway,
            payment_order=order,
            gateway_payment_id=payload.gateway_payment_id,
        )

    @staticmethod
    async def complete_sandbox_order(
        db: AsyncSession, actor: User, payload: SandboxCompleteRequest
    ) -> PaymentConfirmResponse:
        settings = get_settings()
        if settings.APP_ENV not in ("development", "test"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Sandbox checkout is disabled outside development",
            )

        row = (
            await db.execute(
                select(PaymentOrder, RentLedger, Property.owner_id)
                .join(RentLedger, PaymentOrder.ledger_entry_id == RentLedger.id)
                .join(Property, RentLedger.property_id == Property.id)
                .where(PaymentOrder.id == payload.payment_order_id)
                .with_for_update(of=(PaymentOrder, RentLedger))
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Payment order not found"
            )
        order, ledger, prop_owner_id = row
        if actor.role == "student" and order.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "owner" and prop_owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if order.gateway != "sandbox":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Order was not initialized for sandbox checkout",
            )

        adapter = get_payment_adapter("sandbox")
        if not isinstance(adapter, SandboxPaymentAdapter):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unavailable")

        gateway_payment_id = f"sbx_pay_{payload.method_label}_{uuid4().hex[:12]}"
        signature = adapter.sign_sandbox_payment(
            gateway_order_id=order.gateway_order_id,
            gateway_payment_id=gateway_payment_id,
        )
        if not adapter.verify_payment_signature(
            gateway_order_id=order.gateway_order_id,
            gateway_payment_id=gateway_payment_id,
            signature=signature,
        ):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification error")

        return await BillingService._record_captured_payment(
            db,
            ledger=ledger,
            amount=order.amount,
            payment_method="sandbox",
            payment_order=order,
            gateway_payment_id=gateway_payment_id,
            notes=f"Development test payment via {payload.method_label.upper()}",
        )

    @staticmethod
    async def record_manual_payment(
        db: AsyncSession, owner_id: UUID, payload: ManualPaymentRequest
    ) -> PaymentConfirmResponse:
        row = (
            await db.execute(
                select(RentLedger)
                .join(Property, RentLedger.property_id == Property.id)
                .where(RentLedger.id == payload.ledger_entry_id, Property.owner_id == owner_id)
                .with_for_update(of=RentLedger)
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Ledger entry not found"
            )
        return await BillingService._record_captured_payment(
            db,
            ledger=row,
            amount=payload.amount,
            payment_method=payload.payment_method,
            reference_number=payload.reference_number,
            notes=payload.notes,
        )

    @staticmethod
    async def get_ledger_upi_info(
        db: AsyncSession, actor: User, ledger_entry_id: UUID
    ) -> LedgerUPIInfoResponse:
        row = (
            await db.execute(
                select(RentLedger, Property)
                .join(Property, RentLedger.property_id == Property.id)
                .where(RentLedger.id == ledger_entry_id)
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Ledger entry not found"
            )
        ledger, prop = row
        if actor.role == "student" and ledger.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "owner" and prop.owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

        return LedgerUPIInfoResponse(
            ledger_entry_id=ledger.id,
            property_id=prop.id,
            property_name=prop.name,
            upi_id=prop.upi_id,
            upi_qr_image=prop.upi_qr_image,
        )

    @staticmethod
    async def create_upi_submission(
        db: AsyncSession, student: User, payload: UPISubmissionCreate
    ) -> UPISubmissionOut:
        row = (
            await db.execute(
                select(RentLedger, Property, Room.room_number, Bed.bed_label)
                .join(Property, RentLedger.property_id == Property.id)
                .join(Tenancy, RentLedger.tenancy_id == Tenancy.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(RentLedger.id == payload.ledger_entry_id)
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Ledger entry not found"
            )
        ledger, prop, room_num, bed_lbl = row
        if ledger.student_id != student.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if ledger.status in ("paid", "waived"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Invoice is already settled"
            )
        if not prop.upi_id and not prop.upi_qr_image:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Owner has not configured UPI ID or QR code for this property",
            )
        remaining = ledger.amount_due - ledger.amount_paid
        if payload.amount > remaining:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Amount exceeds remaining balance of {remaining}",
            )

        clean_utr = payload.utr_number.strip()
        dup = (
            await db.execute(
                select(UPISubmission.id).where(
                    UPISubmission.ledger_entry_id == ledger.id,
                    UPISubmission.utr_number == clean_utr,
                    UPISubmission.status == "pending",
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This UTR reference is already pending verification",
            )

        sub = UPISubmission(
            ledger_entry_id=ledger.id,
            student_id=student.id,
            property_id=prop.id,
            owner_id=prop.owner_id,
            amount=payload.amount,
            utr_number=clean_utr,
            notes=payload.notes.strip() if payload.notes else None,
            status="pending",
        )
        db.add(sub)
        await db.commit()
        await db.refresh(sub)

        return UPISubmissionOut(
            id=sub.id,
            ledger_entry_id=sub.ledger_entry_id,
            student_id=sub.student_id,
            student_name=student.full_name,
            property_id=sub.property_id,
            property_name=prop.name,
            room_number=room_num,
            bed_label=bed_lbl,
            charge_type=ledger.charge_type,
            amount=sub.amount,
            utr_number=sub.utr_number,
            notes=sub.notes,
            status=sub.status,  # type: ignore[arg-type]
            review_notes=sub.review_notes,
            reviewed_at=sub.reviewed_at,
            created_at=sub.created_at,
        )

    @staticmethod
    async def list_upi_submissions(
        db: AsyncSession,
        actor: User,
        *,
        status_filter: str | None = None,
        limit: int = 30,
        offset: int = 0,
    ) -> tuple[list[UPISubmissionOut], int]:
        filters = []
        if actor.role == "student":
            filters.append(UPISubmission.student_id == actor.id)
        else:
            filters.append(UPISubmission.owner_id == actor.id)
        if status_filter:
            filters.append(UPISubmission.status == status_filter)

        total = int(
            (await db.execute(select(func.count(UPISubmission.id)).where(*filters))).scalar_one()
        )
        rows = (
            await db.execute(
                select(
                    UPISubmission,
                    User.full_name,
                    Property.name,
                    RentLedger.charge_type,
                    Room.room_number,
                    Bed.bed_label,
                )
                .join(User, UPISubmission.student_id == User.id)
                .join(Property, UPISubmission.property_id == Property.id)
                .join(RentLedger, UPISubmission.ledger_entry_id == RentLedger.id)
                .join(Tenancy, RentLedger.tenancy_id == Tenancy.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(*filters)
                .order_by(UPISubmission.created_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()
        items = [
            UPISubmissionOut(
                id=sub.id,
                ledger_entry_id=sub.ledger_entry_id,
                student_id=sub.student_id,
                student_name=student_name,
                property_id=sub.property_id,
                property_name=prop_name,
                room_number=room_num,
                bed_label=bed_lbl,
                charge_type=charge_type,
                amount=sub.amount,
                utr_number=sub.utr_number,
                notes=sub.notes,
                status=sub.status,  # type: ignore[arg-type]
                review_notes=sub.review_notes,
                reviewed_at=sub.reviewed_at,
                created_at=sub.created_at,
            )
            for sub, student_name, prop_name, charge_type, room_num, bed_lbl in rows
        ]
        return items, total

    @staticmethod
    async def review_upi_submission(
        db: AsyncSession,
        owner_id: UUID,
        submission_id: UUID,
        payload: UPISubmissionReview,
    ) -> UPISubmissionOut:
        row = (
            await db.execute(
                select(
                    UPISubmission,
                    RentLedger,
                    User.full_name,
                    Property.name,
                    Room.room_number,
                    Bed.bed_label,
                )
                .join(RentLedger, UPISubmission.ledger_entry_id == RentLedger.id)
                .join(User, UPISubmission.student_id == User.id)
                .join(Property, UPISubmission.property_id == Property.id)
                .join(Tenancy, RentLedger.tenancy_id == Tenancy.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(UPISubmission.id == submission_id, UPISubmission.owner_id == owner_id)
                .with_for_update(of=(UPISubmission, RentLedger))
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="UPI submission not found"
            )
        sub, ledger, student_name, prop_name, room_num, bed_lbl = row
        if sub.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"UPI submission is already {sub.status}",
            )

        sub.status = payload.status
        sub.review_notes = payload.review_notes.strip() if payload.review_notes else None
        sub.reviewed_at = datetime.now(UTC)

        if payload.status == "approved":
            await BillingService._record_captured_payment(
                db,
                ledger=ledger,
                amount=sub.amount,
                payment_method="upi_manual",
                reference_number=sub.utr_number,
                notes=sub.notes or f"Direct UPI/QR payment verified (UTR: {sub.utr_number})",
            )
        else:
            await db.commit()

        await db.refresh(sub)
        return UPISubmissionOut(
            id=sub.id,
            ledger_entry_id=sub.ledger_entry_id,
            student_id=sub.student_id,
            student_name=student_name,
            property_id=sub.property_id,
            property_name=prop_name,
            room_number=room_num,
            bed_label=bed_lbl,
            charge_type=ledger.charge_type,
            amount=sub.amount,
            utr_number=sub.utr_number,
            notes=sub.notes,
            status=sub.status,  # type: ignore[arg-type]
            review_notes=sub.review_notes,
            reviewed_at=sub.reviewed_at,
            created_at=sub.created_at,
        )

    @staticmethod
    async def process_webhook(
        db: AsyncSession,
        *,
        provider: str,
        raw_body: bytes,
        headers: dict[str, str],
    ) -> WebhookAckResponse:
        try:
            adapter = get_payment_adapter(provider)
        except PaymentGatewayError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

        lower_headers = {k.lower(): v for k, v in headers.items()}
        signature = lower_headers.get("x-razorpay-signature", "")

        try:
            sig_ok = adapter.verify_webhook_signature(raw_body=raw_body, signature=signature)
        except PaymentGatewayError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON webhook body"
            ) from exc

        parsed = adapter.parse_webhook_event(payload=payload, headers=headers)

        if not sig_ok:
            await MongoAuditRepository.archive_webhook_event(
                provider=provider,
                gateway_event_id=parsed.event_id,
                event_type=parsed.event_type,
                signature_valid=False,
                outcome="rejected_invalid_signature",
                payload=payload,
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid webhook signature",
            )

        # Deduplicate webhook event atomically via unique constraint
        try:
            db.add(
                WebhookEvent(
                    provider=provider,
                    gateway_event_id=parsed.event_id,
                    event_type=parsed.event_type,
                    payload=payload,
                )
            )
            await db.flush()
        except IntegrityError:
            await db.rollback()
            return WebhookAckResponse(received=True, event_id=parsed.event_id, status="duplicate")

        outcome = "ignored"
        if parsed.event_type == "payment.captured" and parsed.gateway_order_id:
            row = (
                await db.execute(
                    select(PaymentOrder, RentLedger)
                    .join(RentLedger, PaymentOrder.ledger_entry_id == RentLedger.id)
                    .where(PaymentOrder.gateway_order_id == parsed.gateway_order_id)
                    .with_for_update(of=(PaymentOrder, RentLedger))
                )
            ).first()
            if row is not None:
                order, ledger = row
                if parsed.amount_paise is not None and parsed.amount_paise != order.amount_paise:
                    await db.rollback()
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Webhook payment amount mismatch",
                    )
                await BillingService._record_captured_payment(
                    db,
                    ledger=ledger,
                    amount=order.amount,
                    payment_method=order.gateway,
                    payment_order=order,
                    gateway_payment_id=parsed.gateway_payment_id,
                )
                outcome = "processed"
            else:
                await db.commit()
        elif parsed.event_type == "payment.failed" and parsed.gateway_order_id:
            order = (
                await db.execute(
                    select(PaymentOrder).where(
                        PaymentOrder.gateway_order_id == parsed.gateway_order_id
                    )
                )
            ).scalar_one_or_none()
            if order is not None and order.status != "paid":
                order.status = "failed"
            await db.commit()
            outcome = "processed"
        else:
            await db.commit()

        await MongoAuditRepository.archive_webhook_event(
            provider=provider,
            gateway_event_id=parsed.event_id,
            event_type=parsed.event_type,
            signature_valid=True,
            outcome=outcome,
            payload=payload,
        )
        return WebhookAckResponse(received=True, event_id=parsed.event_id, status=outcome)  # type: ignore[arg-type]

    @staticmethod
    async def list_payments(
        db: AsyncSession,
        actor: User,
        *,
        property_id: UUID | None = None,
        student_id: UUID | None = None,
        status_filter: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[PaymentOut], int]:
        filters: list[Any] = []
        if actor.role == "owner":
            filters.append(Property.owner_id == actor.id)
            if property_id:
                filters.append(Payment.property_id == property_id)
            if student_id:
                filters.append(Payment.student_id == student_id)
        else:
            filters.append(Payment.student_id == actor.id)
        if status_filter:
            filters.append(Payment.status == status_filter)

        total = int(
            (
                await db.execute(
                    select(func.count(Payment.id))
                    .join(Property, Payment.property_id == Property.id)
                    .where(*filters)
                )
            ).scalar_one()
        )
        rows = (
            await db.execute(
                select(Payment, PaymentReceipt.receipt_number)
                .join(Property, Payment.property_id == Property.id)
                .outerjoin(PaymentReceipt, PaymentReceipt.payment_id == Payment.id)
                .where(*filters)
                .order_by(Payment.paid_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()

        items = [
            PaymentOut(
                id=p.id,
                ledger_entry_id=p.ledger_entry_id,
                student_id=p.student_id,
                property_id=p.property_id,
                amount=p.amount,
                payment_method=p.payment_method,
                gateway_payment_id=p.gateway_payment_id,
                reference_number=p.reference_number,
                status=p.status,
                receipt_number=rcpt_num,
                paid_at=p.paid_at,
            )
            for p, rcpt_num in rows
        ]
        return items, total

    @staticmethod
    async def get_receipt(
        db: AsyncSession, payment_id: UUID, actor: User
    ) -> ReceiptDetailOut:
        row = (
            await db.execute(
                select(Payment, PaymentReceipt, Property.owner_id)
                .join(PaymentReceipt, PaymentReceipt.payment_id == Payment.id)
                .join(Property, Payment.property_id == Property.id)
                .where(Payment.id == payment_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receipt not found")
        payment, receipt, prop_owner_id = row

        if actor.role == "owner" and prop_owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "student" and payment.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

        snap = receipt.receipt_snapshot
        bm = snap.get("billing_month")
        return ReceiptDetailOut(
            id=receipt.id,
            receipt_number=receipt.receipt_number,
            payment_id=payment.id,
            student_name=str(snap["student_name"]),
            property_name=str(snap["property_name"]),
            room_number=str(snap["room_number"]),
            bed_label=str(snap["bed_label"]),
            charge_type=str(snap["charge_type"]),
            billing_month=date.fromisoformat(bm) if bm else None,
            amount_paid=payment.amount,
            payment_method=payment.payment_method,
            gateway_payment_id=payment.gateway_payment_id,
            paid_at=payment.paid_at,
            issued_at=receipt.issued_at,
        )
