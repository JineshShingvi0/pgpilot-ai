"""Rent ledger, Razorpay orders/verify, manual payments, webhooks, and receipts."""

from __future__ import annotations

from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.dependencies import get_current_user, require_owner, require_student
from app.core.rate_limit import rate_limit
from app.models.user import User
from app.payments.registry import is_razorpay_configured
from app.schemas.billing import (
    CreatePaymentOrderRequest,
    CreatePaymentOrderResponse,
    GenerateRentRequest,
    GenerateRentResponse,
    LedgerUPIInfoResponse,
    ManualPaymentRequest,
    PaymentConfigResponse,
    PaymentConfirmResponse,
    PaymentOut,
    ReceiptDetailOut,
    RentLedgerOut,
    SandboxCompleteRequest,
    UPISubmissionCreate,
    UPISubmissionOut,
    UPISubmissionReview,
    VerifyPaymentRequest,
    WebhookAckResponse,
)
from app.schemas.common import PaginatedResponse
from app.services.billing_service import BillingService

router = APIRouter(tags=["Billing & Payments"])

_payment_user_limit = rate_limit(
    bucket="payments", max_requests=20, window_seconds=60, scope="user_or_ip"
)
_webhook_ip_limit = rate_limit(
    bucket="webhook", max_requests=60, window_seconds=60, scope="ip"
)


@router.get("/rent-ledger", response_model=PaginatedResponse[RentLedgerOut])
async def list_rent_ledger(
    property_id: UUID | None = Query(default=None),
    student_id: UUID | None = Query(default=None),
    status_filter: Literal["pending", "partial", "paid", "overdue", "waived"] | None = Query(
        default=None, alias="status"
    ),
    charge_type: Literal["rent", "security_deposit", "other"] | None = Query(default=None),
    billing_month: date | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[RentLedgerOut]:
    items, total = await BillingService.list_ledger(
        db,
        actor,
        property_id=property_id,
        student_id=student_id,
        status_filter=status_filter,
        charge_type=charge_type,
        billing_month=billing_month,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/rent-ledger/generate", response_model=GenerateRentResponse)
async def generate_rent_ledger(
    payload: GenerateRentRequest,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> GenerateRentResponse:
    return await BillingService.generate_monthly_rent(
        db,
        billing_month=payload.billing_month,
        owner_id=owner.id,
        property_id=payload.property_id,
    )


@router.post(
    "/payments/orders",
    response_model=CreatePaymentOrderResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_payment_order(
    payload: CreatePaymentOrderRequest,
    actor: User = Depends(get_current_user),
    _: None = Depends(_payment_user_limit),
    db: AsyncSession = Depends(get_db),
) -> CreatePaymentOrderResponse:
    return await BillingService.create_payment_order(db, actor, payload)


@router.get("/payments/config", response_model=PaymentConfigResponse)
async def payment_config(
    _: User = Depends(get_current_user),
) -> PaymentConfigResponse:
    settings = get_settings()
    rzp_ok = is_razorpay_configured()
    sandbox_ok = settings.APP_ENV in ("development", "test") and not rzp_ok
    return PaymentConfigResponse(
        razorpay_configured=rzp_ok,
        sandbox_enabled=sandbox_ok,
        default_gateway="razorpay" if rzp_ok else "sandbox",
    )


@router.post("/payments/verify", response_model=PaymentConfirmResponse)
async def verify_payment(
    payload: VerifyPaymentRequest,
    actor: User = Depends(get_current_user),
    _: None = Depends(_payment_user_limit),
    db: AsyncSession = Depends(get_db),
) -> PaymentConfirmResponse:
    return await BillingService.verify_payment(db, actor, payload)


@router.post("/payments/sandbox/complete", response_model=PaymentConfirmResponse)
async def complete_sandbox_payment(
    payload: SandboxCompleteRequest,
    actor: User = Depends(get_current_user),
    _: None = Depends(_payment_user_limit),
    db: AsyncSession = Depends(get_db),
) -> PaymentConfirmResponse:
    return await BillingService.complete_sandbox_order(db, actor, payload)


@router.get("/payments/ledger/{ledger_entry_id}/upi-info", response_model=LedgerUPIInfoResponse)
async def get_ledger_upi_info(
    ledger_entry_id: UUID,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LedgerUPIInfoResponse:
    return await BillingService.get_ledger_upi_info(db, actor, ledger_entry_id)


@router.post(
    "/payments/upi-submissions",
    response_model=UPISubmissionOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_upi_submission(
    payload: UPISubmissionCreate,
    student: User = Depends(require_student),
    _: None = Depends(_payment_user_limit),
    db: AsyncSession = Depends(get_db),
) -> UPISubmissionOut:
    return await BillingService.create_upi_submission(db, student, payload)


@router.get("/payments/upi-submissions", response_model=PaginatedResponse[UPISubmissionOut])
async def list_upi_submissions(
    status_filter: Literal["pending", "approved", "rejected"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[UPISubmissionOut]:
    items, total = await BillingService.list_upi_submissions(
        db, actor, status_filter=status_filter, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "/payments/upi-submissions/{submission_id}/review",
    response_model=UPISubmissionOut,
)
async def review_upi_submission(
    submission_id: UUID,
    payload: UPISubmissionReview,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> UPISubmissionOut:
    return await BillingService.review_upi_submission(db, owner.id, submission_id, payload)


@router.post(
    "/payments/manual",
    response_model=PaymentConfirmResponse,
    status_code=status.HTTP_201_CREATED,
)
async def record_manual_payment(
    payload: ManualPaymentRequest,
    owner: User = Depends(require_owner),
    _: None = Depends(_payment_user_limit),
    db: AsyncSession = Depends(get_db),
) -> PaymentConfirmResponse:
    return await BillingService.record_manual_payment(db, owner.id, payload)


@router.post(
    "/payments/webhook/{provider}",
    response_model=WebhookAckResponse,
    dependencies=[Depends(_webhook_ip_limit)],
)
async def payment_webhook(
    provider: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> WebhookAckResponse:
    settings = get_settings()
    raw_body = await request.body()
    if len(raw_body) > settings.MAX_REQUEST_BODY_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Webhook payload exceeds maximum allowed size",
        )
    return await BillingService.process_webhook(
        db,
        provider=provider,
        raw_body=raw_body,
        headers=dict(request.headers),
    )


@router.get("/payments", response_model=PaginatedResponse[PaymentOut])
async def list_payments(
    property_id: UUID | None = Query(default=None),
    student_id: UUID | None = Query(default=None),
    status_filter: Literal["captured", "failed", "refunded"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[PaymentOut]:
    items, total = await BillingService.list_payments(
        db,
        actor,
        property_id=property_id,
        student_id=student_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/payments/{payment_id}/receipt", response_model=ReceiptDetailOut)
async def get_payment_receipt(
    payment_id: UUID,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReceiptDetailOut:
    return await BillingService.get_receipt(db, payment_id, actor)
