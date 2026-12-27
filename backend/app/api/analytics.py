"""Owner Portfolio Analytics routes."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_owner
from app.models.user import User
from app.schemas.intelligence import (
    PortfolioAnalyticsResponse,
    PropertyAnalyticsDetailResponse,
    RevenueTrendResponse,
)
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/portfolio", response_model=PortfolioAnalyticsResponse)
async def portfolio_analytics(
    billing_month: date | None = Query(default=None),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PortfolioAnalyticsResponse:
    return await AnalyticsService.get_portfolio_analytics(db, owner.id, billing_month)


@router.get("/properties/{property_id}", response_model=PropertyAnalyticsDetailResponse)
async def property_analytics(
    property_id: UUID,
    billing_month: date | None = Query(default=None),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PropertyAnalyticsDetailResponse:
    return await AnalyticsService.get_property_analytics(
        db, owner.id, property_id, billing_month
    )


@router.get("/revenue-trend", response_model=RevenueTrendResponse)
async def revenue_trend(
    months: int = Query(default=6, ge=1, le=24),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> RevenueTrendResponse:
    return await AnalyticsService.get_revenue_trend(db, owner.id, months=months)
