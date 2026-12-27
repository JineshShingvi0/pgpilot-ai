"""Guided Move-In / Move-Out and tenancy lifecycle routes."""

from __future__ import annotations

from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_owner, require_student
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.tenancy import (
    MoveInRequest,
    MoveInResponse,
    MoveOutConfirmRequest,
    MoveOutConfirmResponse,
    MoveOutPreviewResponse,
    MyTenanciesResponse,
    NoticeRequest,
    TenancyOut,
)
from app.services.tenancy_service import TenancyService

router = APIRouter(prefix="/tenancies", tags=["Tenancies"])


@router.post("/move-in", response_model=MoveInResponse, status_code=status.HTTP_201_CREATED)
async def move_in(
    payload: MoveInRequest,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> MoveInResponse:
    return await TenancyService.move_in(db, owner.id, payload)


@router.get("", response_model=PaginatedResponse[TenancyOut])
async def list_tenancies(
    property_id: UUID | None = Query(default=None),
    status_filter: Literal["active", "notice_period", "moved_out", "cancelled"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[TenancyOut]:
    items, total = await TenancyService.list_owner_tenancies(
        db,
        owner.id,
        property_id=property_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/my", response_model=MyTenanciesResponse)
async def my_tenancies(
    student: User = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> MyTenanciesResponse:
    return await TenancyService.get_student_tenancies(db, student.id)


@router.get("/{tenancy_id}", response_model=TenancyOut)
async def get_tenancy(
    tenancy_id: UUID,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TenancyOut:
    return await TenancyService.get_tenancy_for_actor(db, tenancy_id, actor)


@router.post("/{tenancy_id}/notice", response_model=TenancyOut)
async def submit_notice(
    tenancy_id: UUID,
    payload: NoticeRequest,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TenancyOut:
    return await TenancyService.submit_notice(db, tenancy_id, actor, payload)


@router.get("/{tenancy_id}/move-out/preview", response_model=MoveOutPreviewResponse)
async def preview_move_out(
    tenancy_id: UUID,
    move_out_date: date | None = Query(default=None),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> MoveOutPreviewResponse:
    return await TenancyService.preview_move_out(db, owner.id, tenancy_id, move_out_date)


@router.post("/{tenancy_id}/move-out", response_model=MoveOutConfirmResponse)
async def confirm_move_out(
    tenancy_id: UUID,
    payload: MoveOutConfirmRequest,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> MoveOutConfirmResponse:
    return await TenancyService.confirm_move_out(db, owner.id, tenancy_id, payload)
