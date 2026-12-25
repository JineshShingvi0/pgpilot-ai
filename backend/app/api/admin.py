"""Platform Admin routes strictly restricted to verified ADMIN_EMAILS accounts."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_admin
from app.models.user import User
from app.schemas.admin import (
    AdminActionResponse,
    AdminOverviewResponse,
    GenerateSaaSBillingRequest,
    PlatformMonetizationOut,
    PlatformMonetizationUpdate,
)
from app.services.admin_service import AdminService

router = APIRouter(prefix="/admin", tags=["Platform Admin"])


@router.get("/overview", response_model=AdminOverviewResponse)
async def admin_overview(
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminOverviewResponse:
    return await AdminService.get_overview(db)


@router.patch("/monetization", response_model=PlatformMonetizationOut)
async def update_monetization(
    payload: PlatformMonetizationUpdate,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformMonetizationOut:
    return await AdminService.update_monetization(db, payload)


@router.post("/earnings/backfill", response_model=AdminActionResponse)
async def backfill_earnings(
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    return await AdminService.backfill_earnings(db)


@router.post("/earnings/generate-saas", response_model=AdminActionResponse)
async def generate_saas_billing(
    payload: GenerateSaaSBillingRequest,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    return await AdminService.generate_monthly_saas(db, payload.billing_month)


@router.post("/earnings/{earning_id}/settle", response_model=AdminActionResponse)
async def settle_earning(
    earning_id: UUID,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    return await AdminService.settle_earning(db, earning_id)


@router.post("/earnings/settle-owner/{owner_id}", response_model=AdminActionResponse)
async def settle_owner_earnings(
    owner_id: UUID,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    return await AdminService.settle_owner_earnings(db, owner_id)
