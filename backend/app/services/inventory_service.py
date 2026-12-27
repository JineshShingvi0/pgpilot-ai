"""Owner-scoped Multi-Property Inventory service (Properties, Rooms, Beds)."""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.elastic import index_property_doc, ping_elasticsearch, search_owner_properties
from app.core.quotas import enforce_owner_inventory_quota
from app.core.redis_client import cache_invalidate_prefix
from app.models.property import Bed, Property, Room
from app.models.tenancy import Tenancy
from app.models.user import User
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


def _default_room_occupancy(room_type: str, bed_count: int = 0) -> int:
    mapping = {"single": 1, "double": 2, "triple": 3}
    if room_type in mapping:
        return mapping[room_type]
    return max(bed_count, 4)


def _compute_occupancy_rate(occupied: int, total: int) -> float:
    return round((occupied / total) * 100.0, 2) if total > 0 else 0.0


class InventoryService:
    """Manages PG properties, rooms, and beds with strict owner_id isolation."""

    @staticmethod
    async def _get_owned_property(
        db: AsyncSession, owner_id: UUID, property_id: UUID
    ) -> Property:
        result = await db.execute(
            select(Property).where(Property.id == property_id, Property.owner_id == owner_id)
        )
        prop = result.scalar_one_or_none()
        if prop is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Property not found",
            )
        return prop

    @staticmethod
    async def _property_counts(
        db: AsyncSession, property_ids: list[UUID]
    ) -> dict[UUID, dict[str, int]]:
        if not property_ids:
            return {}
        room_counts_rows = (
            await db.execute(
                select(Room.property_id, func.count(Room.id))
                .where(Room.property_id.in_(property_ids))
                .group_by(Room.property_id)
            )
        ).all()
        bed_counts_rows = (
            await db.execute(
                select(Room.property_id, Bed.status, func.count(Bed.id))
                .join(Room, Bed.room_id == Room.id)
                .where(Room.property_id.in_(property_ids))
                .group_by(Room.property_id, Bed.status)
            )
        ).all()

        stats: dict[UUID, dict[str, int]] = {
            pid: {"total_rooms": 0, "total_beds": 0, "occupied_beds": 0, "vacant_beds": 0}
            for pid in property_ids
        }
        for pid, r_count in room_counts_rows:
            stats[pid]["total_rooms"] = int(r_count)
        for pid, bed_status, b_count in bed_counts_rows:
            count_int = int(b_count)
            stats[pid]["total_beds"] += count_int
            if bed_status == "occupied":
                stats[pid]["occupied_beds"] += count_int
            elif bed_status == "vacant":
                stats[pid]["vacant_beds"] += count_int
        return stats

    @staticmethod
    async def _sync_property_es(prop: Property) -> None:
        await index_property_doc(
            {
                "property_id": str(prop.id),
                "owner_id": str(prop.owner_id),
                "name": prop.name,
                "area": prop.area,
                "city": prop.city,
                "state": prop.state,
                "pincode": prop.pincode,
                "address_line": prop.address_line,
                "gender_type": prop.gender_type,
                "amenities": prop.amenities,
                "is_active": prop.is_active,
            }
        )

    @staticmethod
    async def sync_all_properties_to_es(db: AsyncSession) -> int:
        """Backfill existing PostgreSQL properties into Elasticsearch when reachable."""
        if not await ping_elasticsearch():
            return 0
        props = list((await db.execute(select(Property))).scalars().all())
        for prop in props:
            await InventoryService._sync_property_es(prop)
        return len(props)

    @staticmethod
    async def create_property(
        db: AsyncSession, owner_id: UUID, payload: PropertyCreate
    ) -> PropertyOut:
        await enforce_owner_inventory_quota(db, owner_id, add_properties=1)
        prop = Property(
            owner_id=owner_id,
            name=payload.name,
            address_line=payload.address_line,
            area=payload.area,
            city=payload.city,
            state=payload.state,
            pincode=payload.pincode,
            gender_type=payload.gender_type,
            default_security_deposit=payload.default_security_deposit,
            rent_due_day=payload.rent_due_day,
            upi_id=payload.upi_id,
            upi_qr_image=payload.upi_qr_image,
            amenities=payload.amenities,
            is_active=True,
        )
        db.add(prop)
        await db.commit()
        await db.refresh(prop)

        await InventoryService._sync_property_es(prop)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return PropertyOut(
            id=prop.id,
            owner_id=prop.owner_id,
            name=prop.name,
            address_line=prop.address_line,
            area=prop.area,
            city=prop.city,
            state=prop.state,
            pincode=prop.pincode,
            gender_type=prop.gender_type,  # type: ignore[arg-type]
            default_security_deposit=prop.default_security_deposit,
            rent_due_day=prop.rent_due_day,
            upi_id=prop.upi_id,
            upi_qr_image=prop.upi_qr_image,
            amenities=prop.amenities,
            is_active=prop.is_active,
            created_at=prop.created_at,
        )

    @staticmethod
    async def list_properties(
        db: AsyncSession,
        owner_id: UUID,
        *,
        area: str | None = None,
        city: str | None = None,
        q: str | None = None,
        is_active: bool | None = True,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[PropertyOut], int]:
        filters = [Property.owner_id == owner_id]
        if is_active is not None:
            filters.append(Property.is_active.is_(is_active))
        if area:
            filters.append(Property.area.ilike(area.strip()))
        if city:
            filters.append(Property.city.ilike(city.strip()))

        if q and q.strip():
            es_ids = await search_owner_properties(
                owner_id=owner_id, query=q, area=area, city=city, limit=100
            )
            if es_ids:
                filters.append(Property.id.in_([UUID(pid) for pid in es_ids]))
            else:
                term = f"%{q.strip()}%"
                filters.append(
                    or_(
                        Property.name.ilike(term),
                        Property.area.ilike(term),
                        Property.city.ilike(term),
                        Property.address_line.ilike(term),
                    )
                )

        total = int(
            (await db.execute(select(func.count(Property.id)).where(*filters))).scalar_one()
        )
        props = list(
            (
                await db.execute(
                    select(Property)
                    .where(*filters)
                    .order_by(Property.created_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )

        counts = await InventoryService._property_counts(db, [p.id for p in props])
        items = []
        for prop in props:
            stat = counts.get(
                prop.id, {"total_rooms": 0, "total_beds": 0, "occupied_beds": 0, "vacant_beds": 0}
            )
            items.append(
                PropertyOut(
                    id=prop.id,
                    owner_id=prop.owner_id,
                    name=prop.name,
                    address_line=prop.address_line,
                    area=prop.area,
                    city=prop.city,
                    state=prop.state,
                    pincode=prop.pincode,
                    gender_type=prop.gender_type,  # type: ignore[arg-type]
                    default_security_deposit=prop.default_security_deposit,
                    rent_due_day=prop.rent_due_day,
                    upi_id=prop.upi_id,
                    upi_qr_image=prop.upi_qr_image,
                    amenities=prop.amenities,
                    is_active=prop.is_active,
                    total_rooms=stat["total_rooms"],
                    total_beds=stat["total_beds"],
                    occupied_beds=stat["occupied_beds"],
                    vacant_beds=stat["vacant_beds"],
                    occupancy_rate=_compute_occupancy_rate(
                        stat["occupied_beds"], stat["total_beds"]
                    ),
                    created_at=prop.created_at,
                )
            )
        return items, total

    @staticmethod
    async def get_property_detail(
        db: AsyncSession, owner_id: UUID, property_id: UUID
    ) -> PropertyDetailOut:
        result = await db.execute(
            select(Property)
            .options(selectinload(Property.rooms).selectinload(Room.beds))
            .where(Property.id == property_id, Property.owner_id == owner_id)
        )
        prop = result.scalar_one_or_none()
        if prop is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found")

        active_tenancies = (
            await db.execute(
                select(Tenancy.bed_id, Tenancy.id, User.full_name)
                .join(User, Tenancy.student_id == User.id)
                .where(
                    Tenancy.property_id == prop.id,
                    Tenancy.status.in_(("active", "notice_period")),
                )
            )
        ).all()
        bed_tenancy_map = {
            bed_id: (ten_id, student_name) for bed_id, ten_id, student_name in active_tenancies
        }

        rooms_out: list[RoomOut] = []
        total_beds = 0
        occupied_beds = 0
        vacant_beds = 0

        for room in sorted(prop.rooms, key=lambda r: (r.floor, r.room_number)):
            beds_out: list[BedOut] = []
            for bed in sorted(room.beds, key=lambda b: b.bed_label):
                total_beds += 1
                if bed.status == "occupied":
                    occupied_beds += 1
                elif bed.status == "vacant":
                    vacant_beds += 1
                ten_info = bed_tenancy_map.get(bed.id)
                eff_rent: Decimal = bed.monthly_rent_override or room.base_monthly_rent
                beds_out.append(
                    BedOut(
                        id=bed.id,
                        room_id=bed.room_id,
                        bed_label=bed.bed_label,
                        status=bed.status,  # type: ignore[arg-type]
                        monthly_rent_override=bed.monthly_rent_override,
                        effective_monthly_rent=eff_rent,
                        current_tenancy_id=ten_info[0] if ten_info else None,
                        current_student_name=ten_info[1] if ten_info else None,
                    )
                )
            rooms_out.append(
                RoomOut(
                    id=room.id,
                    property_id=room.property_id,
                    room_number=room.room_number,
                    floor=room.floor,
                    room_type=room.room_type,  # type: ignore[arg-type]
                    max_occupancy=room.max_occupancy,
                    base_monthly_rent=room.base_monthly_rent,
                    beds=beds_out,
                )
            )

        return PropertyDetailOut(
            id=prop.id,
            owner_id=prop.owner_id,
            name=prop.name,
            address_line=prop.address_line,
            area=prop.area,
            city=prop.city,
            state=prop.state,
            pincode=prop.pincode,
            gender_type=prop.gender_type,  # type: ignore[arg-type]
            default_security_deposit=prop.default_security_deposit,
            rent_due_day=prop.rent_due_day,
            upi_id=prop.upi_id,
            upi_qr_image=prop.upi_qr_image,
            amenities=prop.amenities,
            is_active=prop.is_active,
            total_rooms=len(rooms_out),
            total_beds=total_beds,
            occupied_beds=occupied_beds,
            vacant_beds=vacant_beds,
            occupancy_rate=_compute_occupancy_rate(occupied_beds, total_beds),
            created_at=prop.created_at,
            rooms=rooms_out,
        )

    @staticmethod
    async def update_property(
        db: AsyncSession, owner_id: UUID, property_id: UUID, payload: PropertyUpdate
    ) -> PropertyOut:
        prop = await InventoryService._get_owned_property(db, owner_id, property_id)
        for field, val in payload.model_dump(exclude_unset=True).items():
            setattr(prop, field, val)
        await db.commit()
        await db.refresh(prop)

        await InventoryService._sync_property_es(prop)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        counts = await InventoryService._property_counts(db, [prop.id])
        stat = counts.get(
            prop.id, {"total_rooms": 0, "total_beds": 0, "occupied_beds": 0, "vacant_beds": 0}
        )
        return PropertyOut(
            id=prop.id,
            owner_id=prop.owner_id,
            name=prop.name,
            address_line=prop.address_line,
            area=prop.area,
            city=prop.city,
            state=prop.state,
            pincode=prop.pincode,
            gender_type=prop.gender_type,  # type: ignore[arg-type]
            default_security_deposit=prop.default_security_deposit,
            rent_due_day=prop.rent_due_day,
            upi_id=prop.upi_id,
            upi_qr_image=prop.upi_qr_image,
            amenities=prop.amenities,
            is_active=prop.is_active,
            total_rooms=stat["total_rooms"],
            total_beds=stat["total_beds"],
            occupied_beds=stat["occupied_beds"],
            vacant_beds=stat["vacant_beds"],
            occupancy_rate=_compute_occupancy_rate(stat["occupied_beds"], stat["total_beds"]),
            created_at=prop.created_at,
        )

    @staticmethod
    async def deactivate_property(
        db: AsyncSession, owner_id: UUID, property_id: UUID
    ) -> PropertyDeactivateResponse:
        prop = await InventoryService._get_owned_property(db, owner_id, property_id)
        active_count = int(
            (
                await db.execute(
                    select(func.count(Tenancy.id)).where(
                        Tenancy.property_id == prop.id,
                        Tenancy.status.in_(("active", "notice_period")),
                    )
                )
            ).scalar_one()
        )
        if active_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot deactivate property with active or notice-period tenancies",
            )
        prop.is_active = False
        await db.commit()
        await InventoryService._sync_property_es(prop)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")
        return PropertyDeactivateResponse(
            id=prop.id, is_active=False, message="Property deactivated"
        )

    @staticmethod
    async def create_room(
        db: AsyncSession, owner_id: UUID, property_id: UUID, payload: RoomCreate
    ) -> RoomOut:
        await InventoryService._get_owned_property(db, owner_id, property_id)
        await enforce_owner_inventory_quota(
            db, owner_id, add_beds=max(1, len(payload.bed_labels))
        )
        dup = await db.execute(
            select(Room.id).where(
                Room.property_id == property_id, Room.room_number == payload.room_number
            )
        )
        if dup.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Room number already exists in this property",
            )

        occupancy = payload.max_occupancy or _default_room_occupancy(
            payload.room_type, len(payload.bed_labels)
        )
        room = Room(
            property_id=property_id,
            room_number=payload.room_number,
            floor=payload.floor,
            room_type=payload.room_type,
            max_occupancy=occupancy,
            base_monthly_rent=payload.base_monthly_rent,
        )
        db.add(room)
        await db.flush()

        beds: list[Bed] = []
        seen_labels: set[str] = set()
        for label in payload.bed_labels:
            clean_label = label.strip()
            if not clean_label or clean_label in seen_labels:
                continue
            seen_labels.add(clean_label)
            bed = Bed(room_id=room.id, bed_label=clean_label, status="vacant")
            db.add(bed)
            beds.append(bed)

        await db.commit()
        await db.refresh(room)
        for b in beds:
            await db.refresh(b)

        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return RoomOut(
            id=room.id,
            property_id=room.property_id,
            room_number=room.room_number,
            floor=room.floor,
            room_type=room.room_type,  # type: ignore[arg-type]
            max_occupancy=room.max_occupancy,
            base_monthly_rent=room.base_monthly_rent,
            beds=[
                BedOut(
                    id=b.id,
                    room_id=b.room_id,
                    bed_label=b.bed_label,
                    status=b.status,  # type: ignore[arg-type]
                    monthly_rent_override=b.monthly_rent_override,
                    effective_monthly_rent=room.base_monthly_rent,
                )
                for b in beds
            ],
        )

    @staticmethod
    async def list_property_rooms(
        db: AsyncSession,
        owner_id: UUID,
        property_id: UUID,
        *,
        bed_status: str | None = None,
        room_type: str | None = None,
    ) -> list[RoomOut]:
        await InventoryService._get_owned_property(db, owner_id, property_id)
        stmt = (
            select(Room)
            .options(selectinload(Room.beds))
            .where(Room.property_id == property_id)
            .order_by(Room.floor.asc(), Room.room_number.asc())
        )
        if room_type:
            stmt = stmt.where(Room.room_type == room_type)

        rooms = list((await db.execute(stmt)).scalars().all())
        result: list[RoomOut] = []
        for room in rooms:
            filtered_beds = [
                b for b in room.beds if (bed_status is None or b.status == bed_status)
            ]
            if bed_status and not filtered_beds:
                continue
            result.append(
                RoomOut(
                    id=room.id,
                    property_id=room.property_id,
                    room_number=room.room_number,
                    floor=room.floor,
                    room_type=room.room_type,  # type: ignore[arg-type]
                    max_occupancy=room.max_occupancy,
                    base_monthly_rent=room.base_monthly_rent,
                    beds=[
                        BedOut(
                            id=b.id,
                            room_id=b.room_id,
                            bed_label=b.bed_label,
                            status=b.status,  # type: ignore[arg-type]
                            monthly_rent_override=b.monthly_rent_override,
                            effective_monthly_rent=b.monthly_rent_override
                            or room.base_monthly_rent,
                        )
                        for b in sorted(filtered_beds, key=lambda x: x.bed_label)
                    ],
                )
            )
        return result

    @staticmethod
    async def update_room(
        db: AsyncSession, owner_id: UUID, room_id: UUID, payload: RoomUpdate
    ) -> RoomOut:
        result = await db.execute(
            select(Room)
            .options(selectinload(Room.beds))
            .join(Property, Room.property_id == Property.id)
            .where(Room.id == room_id, Property.owner_id == owner_id)
        )
        room = result.scalar_one_or_none()
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

        for field, val in payload.model_dump(exclude_unset=True).items():
            setattr(room, field, val)
        await db.commit()
        await db.refresh(room)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return RoomOut(
            id=room.id,
            property_id=room.property_id,
            room_number=room.room_number,
            floor=room.floor,
            room_type=room.room_type,  # type: ignore[arg-type]
            max_occupancy=room.max_occupancy,
            base_monthly_rent=room.base_monthly_rent,
            beds=[
                BedOut(
                    id=b.id,
                    room_id=b.room_id,
                    bed_label=b.bed_label,
                    status=b.status,  # type: ignore[arg-type]
                    monthly_rent_override=b.monthly_rent_override,
                    effective_monthly_rent=b.monthly_rent_override or room.base_monthly_rent,
                )
                for b in sorted(room.beds, key=lambda x: x.bed_label)
            ],
        )

    @staticmethod
    async def create_bed(
        db: AsyncSession, owner_id: UUID, room_id: UUID, payload: BedCreate
    ) -> BedOut:
        room = (
            await db.execute(
                select(Room)
                .join(Property, Room.property_id == Property.id)
                .where(Room.id == room_id, Property.owner_id == owner_id)
            )
        ).scalar_one_or_none()
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

        dup = await db.execute(
            select(Bed.id).where(Bed.room_id == room.id, Bed.bed_label == payload.bed_label)
        )
        if dup.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Bed label already exists in this room",
            )

        bed = Bed(
            room_id=room.id,
            bed_label=payload.bed_label,
            status="vacant",
            monthly_rent_override=payload.monthly_rent_override,
        )
        db.add(bed)
        await db.commit()
        await db.refresh(bed)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return BedOut(
            id=bed.id,
            room_id=bed.room_id,
            bed_label=bed.bed_label,
            status=bed.status,  # type: ignore[arg-type]
            monthly_rent_override=bed.monthly_rent_override,
            effective_monthly_rent=bed.monthly_rent_override or room.base_monthly_rent,
        )

    @staticmethod
    async def update_bed(
        db: AsyncSession, owner_id: UUID, bed_id: UUID, payload: BedUpdate
    ) -> BedOut:
        row = (
            await db.execute(
                select(Bed, Room)
                .join(Room, Bed.room_id == Room.id)
                .join(Property, Room.property_id == Property.id)
                .where(Bed.id == bed_id, Property.owner_id == owner_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bed not found")
        bed, room = row

        updates = payload.model_dump(exclude_unset=True)
        if "status" in updates and bed.status == "occupied":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot change status of an occupied bed directly; use move-out workflow",
            )
        if "status" in updates and updates["status"] != bed.status:
            bed.status_changed_at = datetime.now(UTC)
        for field, val in updates.items():
            setattr(bed, field, val)

        await db.commit()
        await db.refresh(bed)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return BedOut(
            id=bed.id,
            room_id=bed.room_id,
            bed_label=bed.bed_label,
            status=bed.status,  # type: ignore[arg-type]
            monthly_rent_override=bed.monthly_rent_override,
            effective_monthly_rent=bed.monthly_rent_override or room.base_monthly_rent,
        )
