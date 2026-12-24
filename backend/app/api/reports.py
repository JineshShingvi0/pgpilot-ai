"""Automated Weekly Reports routes."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_owner
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.intelligence import (
    WeeklyReportDetailOut,
    WeeklyReportGenerateRequest,
    WeeklyReportSummaryOut,
)
from app.services.report_service import ReportService

router = APIRouter(prefix="/reports", tags=["Weekly Reports"])


@router.get("/weekly", response_model=PaginatedResponse[WeeklyReportSummaryOut])
async def list_weekly_reports(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[WeeklyReportSummaryOut]:
    items, total = await ReportService.list_reports(db, owner.id, limit=limit, offset=offset)
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/weekly/{report_id}", response_model=WeeklyReportDetailOut)
async def get_weekly_report(
    report_id: UUID,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> WeeklyReportDetailOut:
    return await ReportService.get_report(db, owner.id, report_id)


@router.post(
    "/weekly/generate",
    response_model=WeeklyReportDetailOut,
    status_code=status.HTTP_201_CREATED,
)
async def generate_weekly_report(
    payload: WeeklyReportGenerateRequest | None = Body(default=None),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> WeeklyReportDetailOut:
    week_start = payload.week_start if payload else None
    return await ReportService.generate_weekly_report(db, owner.id, week_start=week_start)
