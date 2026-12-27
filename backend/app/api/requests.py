"""Student PG discovery and stay request routes."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_owner, require_student
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.request import (
    PGDiscoveryListResponse,
    StayRequestCreate,
    StayRequestOut,
    StayRequestRespond,
)
from app.services.request_service import RequestService

router = APIRouter(tags=["PG Discovery & Requests"])


@router.get("/discover/pgs", response_model=PGDiscoveryListResponse)
async def discover_pgs(
    q: str | None = Query(default=None, max_length=150),
    locality: str | None = Query(default=None, max_length=100),
    city: str | None = Query(default=None, max_length=100),
    gender_type: Literal["male", "female", "coed"] | None = Query(default=None),
    room_type: Literal["single", "double", "triple", "dorm"] | None = Query(default=None),
    max_rent: Decimal | None = Query(default=None, gt=0),
    vacant_only: bool = Query(default=True),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PGDiscoveryListResponse:
    return await RequestService.discover_pgs(
        db,
        actor,
        q=q,
        locality=locality,
        city=city,
        gender_type=gender_type,
        room_type=room_type,
        max_rent=max_rent,
        vacant_only=vacant_only,
        limit=limit,
        offset=offset,
    )


@router.post("/requests", response_model=StayRequestOut, status_code=status.HTTP_201_CREATED)
async def create_stay_request(
    payload: StayRequestCreate,
    student: User = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> StayRequestOut:
    return await RequestService.create_request(db, student, payload)


@router.get("/requests/my", response_model=PaginatedResponse[StayRequestOut])
async def list_my_requests(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    student: User = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[StayRequestOut]:
    items, total = await RequestService.list_student_requests(
        db, student.id, limit=limit, offset=offset
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/requests/{request_id}/cancel", response_model=StayRequestOut)
async def cancel_my_request(
    request_id: UUID,
    student: User = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> StayRequestOut:
    return await RequestService.cancel_student_request(db, student.id, request_id)


@router.get("/requests", response_model=PaginatedResponse[StayRequestOut])
async def list_owner_requests(
    property_id: UUID | None = Query(default=None),
    status_filter: Literal["pending", "approved", "rejected", "cancelled"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[StayRequestOut]:
    items, total = await RequestService.list_owner_requests(
        db,
        owner.id,
        property_id=property_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/requests/{request_id}/respond", response_model=StayRequestOut)
async def respond_to_request(
    request_id: UUID,
    payload: StayRequestRespond,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> StayRequestOut:
    return await RequestService.respond_to_request(db, owner.id, request_id, payload)
