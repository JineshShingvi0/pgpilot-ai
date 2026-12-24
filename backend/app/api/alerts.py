"""Early-Warning System & Action Centre routes."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_owner
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.intelligence import (
    RiskAlertOut,
    RiskAlertUpdateRequest,
    RiskEvaluateResponse,
)
from app.services.risk_service import RiskService

router = APIRouter(prefix="/alerts", tags=["Early-Warning Alerts"])


@router.get("", response_model=PaginatedResponse[RiskAlertOut])
async def list_alerts(
    risk_type: Literal["vacancy", "payment", "maintenance"] | None = Query(default=None),
    urgency: Literal["low", "medium", "high", "critical"] | None = Query(default=None),
    status_filter: Literal["active", "acknowledged", "resolved"] | None = Query(
        default=None, alias="status"
    ),
    property_id: UUID | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[RiskAlertOut]:
    items, total = await RiskService.list_alerts(
        db,
        owner.id,
        risk_type=risk_type,
        urgency=urgency,
        status_filter=status_filter,
        property_id=property_id,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/evaluate", response_model=RiskEvaluateResponse)
async def evaluate_alerts(
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> RiskEvaluateResponse:
    return await RiskService.evaluate_owner_risks(db, owner.id)


@router.patch("/{alert_id}", response_model=RiskAlertOut)
async def update_alert(
    alert_id: UUID,
    payload: RiskAlertUpdateRequest,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> RiskAlertOut:
    return await RiskService.update_alert_status(db, owner.id, alert_id, payload.status)
