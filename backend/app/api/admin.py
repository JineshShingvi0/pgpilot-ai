"""Platform Admin routes strictly restricted to verified ADMIN_EMAILS accounts."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.dependencies import require_admin, require_admin_gateway
from app.core.mongo import MongoAuditRepository
from app.jobs.priority_queue import get_priority_queue_stats
from app.models.user import User
from app.schemas.admin import (
    AdminActionResponse,
    AdminOverviewResponse,
    GenerateSaaSBillingRequest,
    PlatformMonetizationOut,
    PlatformMonetizationUpdate,
)
from app.services.admin_service import AdminService

router = APIRouter(
    prefix="/admin",
    tags=["Platform Admin"],
    dependencies=[Depends(require_admin_gateway)],
)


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


@router.get("/audit-logs")
async def get_security_audit_logs(
    limit: int = Query(default=40, ge=1, le=200),
    _: User = Depends(require_admin),
) -> dict[str, Any]:
    """Return latest security, WAF, DDoS, session, and admin audit events."""
    events = await MongoAuditRepository.list_security_events(limit=limit)
    return {"items": events}


@router.get("/system-status")
async def get_admin_system_status(
    _: User = Depends(require_admin),
) -> dict[str, Any]:
    """Return region, priority job queue depths, and security control posture (no secrets)."""
    settings = get_settings()
    queues = await get_priority_queue_stats()
    return {
        "region": settings.APP_REGION,
        "instance_id": settings.INSTANCE_ID,
        "security_controls": {
            "waf_enabled": settings.WAF_ENABLED,
            "ddos_protection_enabled": settings.DDOS_PROTECTION_ENABLED,
            "ssrf_block_private_ips": settings.SSRF_BLOCK_PRIVATE_IPS,
            "egress_allowlist_count": len(settings.EGRESS_ALLOWED_HOSTS),
            "mtls_enabled": settings.MTLS_ENABLED,
            "admin_gateway_protected": bool(
                settings.ADMIN_ALLOWED_CIDRS
                or settings.ADMIN_GATEWAY_SECRET
                or settings.ADMIN_REQUIRE_MTLS
            ),
            "single_device_enforced": True,
            "field_encryption_active": True,
        },
        "quotas": {
            "max_properties_per_owner": settings.MAX_PROPERTIES_PER_OWNER,
            "max_beds_per_owner": settings.MAX_BEDS_PER_OWNER,
            "customer_rpm_limit": settings.CUSTOMER_RPM_LIMIT,
            "ai_daily_quota_per_owner": settings.AI_DAILY_QUOTA_PER_OWNER,
        },
        "priority_queues": queues,
    }
