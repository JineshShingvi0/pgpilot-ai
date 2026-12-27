"""Maintenance complaint routes (student submission, owner assignment, room history)."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_owner, require_student
from app.core.mongo import MongoAuditRepository
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.complaint import (
    ComplaintCreate,
    ComplaintOut,
    ComplaintTimelineEventOut,
    ComplaintUpdate,
    RoomComplaintHistoryResponse,
)
from app.services.complaint_service import ComplaintService

router = APIRouter(tags=["Complaints"])


@router.post("/complaints", response_model=ComplaintOut, status_code=status.HTTP_201_CREATED)
async def create_complaint(
    payload: ComplaintCreate,
    student: User = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> ComplaintOut:
    return await ComplaintService.create_complaint(db, student, payload)


@router.get("/complaints", response_model=PaginatedResponse[ComplaintOut])
async def list_complaints(
    property_id: UUID | None = Query(default=None),
    room_id: UUID | None = Query(default=None),
    status_filter: Literal["open", "in_progress", "resolved"] | None = Query(
        default=None, alias="status"
    ),
    priority: Literal["low", "medium", "high", "urgent"] | None = Query(default=None),
    category: Literal[
        "plumbing", "electrical", "wifi", "cleaning", "furniture", "appliance", "security", "other"
    ]
    | None = Query(default=None),
    q: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[ComplaintOut]:
    items, total = await ComplaintService.list_complaints(
        db,
        actor,
        property_id=property_id,
        room_id=room_id,
        status_filter=status_filter,
        priority=priority,
        category=category,
        q=q,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/complaints/{complaint_id}", response_model=ComplaintOut)
async def get_complaint(
    complaint_id: UUID,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ComplaintOut:
    return await ComplaintService.get_complaint(db, complaint_id, actor)


@router.get(
    "/complaints/{complaint_id}/timeline",
    response_model=list[ComplaintTimelineEventOut],
)
async def get_complaint_timeline(
    complaint_id: UUID,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ComplaintTimelineEventOut]:
    await ComplaintService.get_complaint(db, complaint_id, actor)
    events = await MongoAuditRepository.get_complaint_timeline(str(complaint_id))
    return [ComplaintTimelineEventOut.model_validate(evt) for evt in events]


@router.patch("/complaints/{complaint_id}", response_model=ComplaintOut)
async def update_complaint(
    complaint_id: UUID,
    payload: ComplaintUpdate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> ComplaintOut:
    return await ComplaintService.update_complaint(db, owner.id, complaint_id, payload)


@router.get("/rooms/{room_id}/complaints", response_model=RoomComplaintHistoryResponse)
async def get_room_complaints(
    room_id: UUID,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> RoomComplaintHistoryResponse:
    return await ComplaintService.get_room_history(db, owner.id, room_id)
