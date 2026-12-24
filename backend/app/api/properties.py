"""Multi-property inventory routes (Properties, Rooms, Beds) for owners."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_owner
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.property import (
    BedCreate,
    BedOut,
    BedUpdate,
    PropertyCreate,
    PropertyDeactivateResponse,
    PropertyDetailOut,
    PropertyOut,
    PropertyUpdate,
    RoomCreate,
    RoomOut,
    RoomUpdate,
)
from app.services.inventory_service import InventoryService

router = APIRouter(tags=["Inventory"])


@router.post("/properties", response_model=PropertyOut, status_code=status.HTTP_201_CREATED)
async def create_property(
    payload: PropertyCreate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PropertyOut:
    return await InventoryService.create_property(db, owner.id, payload)


@router.get("/properties", response_model=PaginatedResponse[PropertyOut])
async def list_properties(
    area: str | None = Query(default=None, max_length=100),
    city: str | None = Query(default=None, max_length=100),
    q: str | None = Query(default=None, max_length=200),
    is_active: bool | None = Query(default=True),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[PropertyOut]:
    items, total = await InventoryService.list_properties(
        db,
        owner.id,
        area=area,
        city=city,
        q=q,
        is_active=is_active,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/properties/{property_id}", response_model=PropertyDetailOut)
async def get_property(
    property_id: UUID,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PropertyDetailOut:
    return await InventoryService.get_property_detail(db, owner.id, property_id)


@router.patch("/properties/{property_id}", response_model=PropertyOut)
async def update_property(
    property_id: UUID,
    payload: PropertyUpdate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PropertyOut:
    return await InventoryService.update_property(db, owner.id, property_id, payload)


@router.delete("/properties/{property_id}", response_model=PropertyDeactivateResponse)
async def deactivate_property(
    property_id: UUID,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PropertyDeactivateResponse:
    return await InventoryService.deactivate_property(db, owner.id, property_id)


@router.post(
    "/properties/{property_id}/rooms",
    response_model=RoomOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_room(
    property_id: UUID,
    payload: RoomCreate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> RoomOut:
    return await InventoryService.create_room(db, owner.id, property_id, payload)


@router.get("/properties/{property_id}/rooms")
async def list_property_rooms(
    property_id: UUID,
    bed_status: Literal["vacant", "occupied", "reserved", "maintenance"] | None = Query(
        default=None, alias="status"
    ),
    room_type: Literal["single", "double", "triple", "dorm"] | None = Query(default=None),
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    rooms = await InventoryService.list_property_rooms(
        db, owner.id, property_id, bed_status=bed_status, room_type=room_type
    )
    return {"items": rooms, "total": len(rooms)}


@router.patch("/rooms/{room_id}", response_model=RoomOut)
async def update_room(
    room_id: UUID,
    payload: RoomUpdate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> RoomOut:
    return await InventoryService.update_room(db, owner.id, room_id, payload)


@router.post("/rooms/{room_id}/beds", response_model=BedOut, status_code=status.HTTP_201_CREATED)
async def create_bed(
    room_id: UUID,
    payload: BedCreate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> BedOut:
    return await InventoryService.create_bed(db, owner.id, room_id, payload)


@router.patch("/beds/{bed_id}", response_model=BedOut)
async def update_bed(
    bed_id: UUID,
    payload: BedUpdate,
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> BedOut:
    return await InventoryService.update_bed(db, owner.id, bed_id, payload)
