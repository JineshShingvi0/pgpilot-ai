"""Student PG discovery search and owner room-request workflow service."""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from difflib import SequenceMatcher
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.elastic import search_public_properties
from app.models.property import Property, Room
from app.models.request import StayRequest
from app.models.tenancy import Tenancy
from app.models.user import User
from app.schemas.request import (
    PGDiscoveryListResponse,
    PGDiscoveryOut,
    PGDiscoveryRoomOption,
    StayRequestCreate,
    StayRequestOut,
    StayRequestRespond,
)
from app.services.inventory_service import InventoryService


def _ordinal_day(day: int) -> str:
    if 11 <= (day % 100) <= 13:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")
    return f"{day}{suffix}"


def format_rent_due_window(rent_due_day: int) -> str:
    if rent_due_day <= 1:
        return "1st of every month"
    return f"1st - {_ordinal_day(rent_due_day)} of every month"


def _people_allowed_for_room(room: Room) -> int:
    if room.max_occupancy and room.max_occupancy > 0:
        return int(room.max_occupancy)
    return {"single": 1, "double": 2, "triple": 3}.get(room.room_type, max(len(room.beds), 4))


_CITY_ALIASES: dict[str, str] = {
    "pona": "pune",
    "poona": "pune",
    "pune": "pune",
    "bangalore": "bengaluru",
    "bengaluru": "bengaluru",
    "blr": "bengaluru",
    "bombay": "mumbai",
    "mumbai": "mumbai",
    "madras": "chennai",
    "chennai": "chennai",
    "gurgaon": "gurugram",
    "gurugram": "gurugram",
}


def _levenshtein(a: str, b: str) -> int:
    if len(a) < len(b):
        return _levenshtein(b, a)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a):
        curr = [i + 1]
        for j, cb in enumerate(b):
            curr.append(min(prev[j + 1] + 1, curr[j] + 1, prev[j] + (ca != cb)))
        prev = curr
    return prev[-1]


def _fuzzy_matches_query(prop: Property, search_text: str) -> bool:
    """Fuzzy substring, Indian city alias, and edit-distance fallback matcher."""
    tokens = [t.strip().lower() for t in search_text.split() if t.strip()]
    if not tokens:
        return True

    haystack_words: list[str] = []
    full_text = " ".join(
        [
            prop.name,
            prop.area,
            prop.city,
            prop.state,
            prop.pincode,
            prop.address_line,
            *(prop.amenities or []),
        ]
    ).lower()
    for word in full_text.replace(",", " ").replace("-", " ").split():
        if word:
            haystack_words.append(word)

    for tok in tokens:
        canonical = _CITY_ALIASES.get(tok, tok)
        if tok in full_text or canonical in full_text:
            continue
        matched_word = False
        max_dist = 1 if len(tok) <= 3 else 2
        for hw in haystack_words:
            hw_canon = _CITY_ALIASES.get(hw, hw)
            if tok in hw_canon or hw_canon.startswith(tok):
                matched_word = True
                break
            if tok[0] == hw_canon[0] and _levenshtein(tok, hw_canon) <= max_dist:
                matched_word = True
                break
            if SequenceMatcher(None, tok, hw_canon).ratio() >= 0.72:
                matched_word = True
                break
        if not matched_word:
            return False
    return True


class RequestService:
    """Handles student PG search and booking/room request lifecycle."""

    @staticmethod
    async def discover_pgs(
        db: AsyncSession,
        student: User,
        *,
        q: str | None = None,
        locality: str | None = None,
        city: str | None = None,
        gender_type: str | None = None,
        room_type: str | None = None,
        max_rent: Decimal | None = None,
        vacant_only: bool = True,
        limit: int = 20,
        offset: int = 0,
    ) -> PGDiscoveryListResponse:
        # Distinct localities from active properties for quick chips
        loc_rows = (
            await db.execute(
                select(Property.area, Property.city)
                .where(Property.is_active.is_(True))
                .distinct()
                .order_by(Property.city.asc(), Property.area.asc())
            )
        ).all()
        available_localities = sorted({f"{area}, {ct}" for area, ct in loc_rows})

        filters = [Property.is_active.is_(True)]
        if gender_type:
            filters.append(Property.gender_type == gender_type)

        combined_query = " ".join(p.strip() for p in (q, locality, city) if p and p.strip())
        es_rank: dict[UUID, int] = {}

        if combined_query:
            es_ids = await search_public_properties(
                query=combined_query,
                gender_type=gender_type,
                limit=100,
            )
            if not es_ids:
                # Lazily backfill ES if properties existed before ES came online, then retry once
                await InventoryService.sync_all_properties_to_es(db)
                es_ids = await search_public_properties(
                    query=combined_query,
                    gender_type=gender_type,
                    limit=100,
                )
            for idx, pid in enumerate(es_ids):
                try:
                    es_rank[UUID(pid)] = idx
                except ValueError:
                    continue

        props = list(
            (
                await db.execute(
                    select(Property)
                    .options(selectinload(Property.rooms).selectinload(Room.beds))
                    .where(*filters)
                    .order_by(Property.created_at.desc())
                )
            )
            .scalars()
            .all()
        )

        if combined_query:
            filtered_props: list[Property] = []
            for prop in props:
                if prop.id in es_rank or _fuzzy_matches_query(prop, combined_query):
                    filtered_props.append(prop)
            filtered_props.sort(key=lambda p: es_rank.get(p.id, 10_000))
            props = filtered_props

        # Student's existing requests by property
        existing_req_rows = (
            await db.execute(
                select(StayRequest.property_id, StayRequest.status)
                .where(StayRequest.student_id == student.id)
                .order_by(StayRequest.created_at.desc())
            )
        ).all()
        req_status_by_prop: dict[UUID, str] = {}
        for pid, st in existing_req_rows:
            if pid not in req_status_by_prop:
                req_status_by_prop[pid] = st

        order_idx = {"single": 0, "double": 1, "triple": 2, "dorm": 3}
        matched: list[PGDiscoveryOut] = []

        for prop in props:
            grouped: dict[str, dict[str, int]] = {}
            grouped_rents: dict[str, list[Decimal]] = {}
            total_beds_prop = 0
            vacant_beds_prop = 0
            all_rents: list[Decimal] = []

            for room in prop.rooms:
                people_allowed = _people_allowed_for_room(room)
                beds = room.beds
                total_beds_prop += len(beds)
                vacant_count = sum(1 for b in beds if b.status == "vacant")
                vacant_beds_prop += vacant_count
                room_rents = [b.monthly_rent_override or room.base_monthly_rent for b in beds] or [
                    room.base_monthly_rent
                ]
                all_rents.extend(room_rents)

                entry = grouped.setdefault(
                    room.room_type,
                    {
                        "people_allowed": people_allowed,
                        "vacant_beds": 0,
                        "total_beds": 0,
                    },
                )
                entry["people_allowed"] = max(entry["people_allowed"], people_allowed)
                entry["vacant_beds"] += vacant_count
                entry["total_beds"] += len(beds)
                grouped_rents.setdefault(room.room_type, []).extend(room_rents)

            room_options: list[PGDiscoveryRoomOption] = []
            for r_type, entry in sorted(grouped.items(), key=lambda kv: order_idx.get(kv[0], 99)):
                rents_list = grouped_rents.get(r_type, [])
                room_options.append(
                    PGDiscoveryRoomOption(
                        room_type=r_type,  # type: ignore[arg-type]
                        people_allowed=entry["people_allowed"],
                        min_monthly_rent=min(rents_list),
                        max_monthly_rent=max(rents_list),
                        vacant_beds=entry["vacant_beds"],
                        total_beds=entry["total_beds"],
                    )
                )

            if vacant_only and vacant_beds_prop == 0:
                continue
            if room_type:
                matching_opt = next((o for o in room_options if o.room_type == room_type), None)
                if matching_opt is None or (vacant_only and matching_opt.vacant_beds == 0):
                    continue
                if max_rent is not None and matching_opt.min_monthly_rent > max_rent:
                    continue
            elif max_rent is not None:
                if not all_rents or min(all_rents) > max_rent:
                    continue

            matched.append(
                PGDiscoveryOut(
                    id=prop.id,
                    name=prop.name,
                    address_line=prop.address_line,
                    area=prop.area,
                    city=prop.city,
                    state=prop.state,
                    pincode=prop.pincode,
                    gender_type=prop.gender_type,  # type: ignore[arg-type]
                    security_deposit_amount=prop.default_security_deposit,
                    rent_due_day=prop.rent_due_day,
                    rent_due_window=format_rent_due_window(prop.rent_due_day),
                    min_monthly_rent=min(all_rents) if all_rents else None,
                    max_monthly_rent=max(all_rents) if all_rents else None,
                    amenities=prop.amenities,
                    vacant_beds_total=vacant_beds_prop,
                    total_beds=total_beds_prop,
                    room_options=room_options,
                    existing_request_status=req_status_by_prop.get(prop.id),  # type: ignore[arg-type]
                )
            )

        total = len(matched)
        paged = matched[offset : offset + limit]
        return PGDiscoveryListResponse(
            items=paged,
            total=total,
            limit=limit,
            offset=offset,
            available_localities=available_localities,
        )

    @staticmethod
    async def _build_request_out(
        db: AsyncSession,
        req: StayRequest,
        *,
        include_student_contact: bool,
    ) -> StayRequestOut:
        row = (
            await db.execute(
                select(User, Property)
                .join(Property, Property.id == req.property_id)
                .where(User.id == req.student_id)
            )
        ).one()
        student, prop = row

        rooms = list(
            (
                await db.execute(
                    select(Room)
                    .options(selectinload(Room.beds))
                    .where(
                        Room.property_id == prop.id,
                        Room.room_type == req.preferred_room_type,
                    )
                )
            )
            .scalars()
            .all()
        )
        default_people = {"single": 1, "double": 2, "triple": 3, "dorm": 4}.get(
            req.preferred_room_type, 1
        )
        people_allowed = max((_people_allowed_for_room(r) for r in rooms), default=default_people)
        rent_estimate = min((r.base_monthly_rent for r in rooms), default=None)

        return StayRequestOut(
            id=req.id,
            student_id=req.student_id,
            student_name=student.full_name,
            student_email=student.email if include_student_contact else None,
            student_phone=student.phone if include_student_contact else None,
            property_id=req.property_id,
            property_name=prop.name,
            property_area=prop.area,
            property_city=prop.city,
            gender_type=prop.gender_type,  # type: ignore[arg-type]
            preferred_room_type=req.preferred_room_type,  # type: ignore[arg-type]
            people_allowed=people_allowed,
            monthly_rent_estimate=rent_estimate,
            security_deposit_amount=prop.default_security_deposit,
            rent_due_day=prop.rent_due_day,
            rent_due_window=format_rent_due_window(prop.rent_due_day),
            preferred_move_in_date=req.preferred_move_in_date,
            occupants_count=req.occupants_count,
            student_notes=req.student_notes,
            status=req.status,  # type: ignore[arg-type]
            owner_response_note=req.owner_response_note,
            responded_at=req.responded_at,
            created_at=req.created_at,
        )

    @staticmethod
    async def create_request(
        db: AsyncSession, student: User, payload: StayRequestCreate
    ) -> StayRequestOut:
        prop = (
            await db.execute(
                select(Property)
                .options(selectinload(Property.rooms).selectinload(Room.beds))
                .where(Property.id == payload.property_id, Property.is_active.is_(True))
            )
        ).scalar_one_or_none()
        if prop is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="PG property not found")

        active_tenancy = (
            await db.execute(
                select(Tenancy.id).where(
                    Tenancy.student_id == student.id,
                    Tenancy.status.in_(("active", "notice_period")),
                )
            )
        ).scalar_one_or_none()
        if active_tenancy is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have an active PG stay. Submit move-out notice before requesting a new room.",
            )

        existing_pending = (
            await db.execute(
                select(StayRequest.id).where(
                    StayRequest.student_id == student.id,
                    StayRequest.property_id == prop.id,
                    StayRequest.status == "pending",
                )
            )
        ).scalar_one_or_none()
        if existing_pending is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have a pending room request for this PG",
            )

        matching_rooms = [r for r in prop.rooms if r.room_type == payload.preferred_room_type]
        if not matching_rooms:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"This PG does not have {payload.preferred_room_type} rooms configured",
            )

        req = StayRequest(
            student_id=student.id,
            property_id=prop.id,
            owner_id=prop.owner_id,
            preferred_room_type=payload.preferred_room_type,
            preferred_move_in_date=payload.preferred_move_in_date,
            occupants_count=payload.occupants_count,
            student_notes=payload.student_notes.strip() if payload.student_notes else None,
            status="pending",
        )
        db.add(req)
        await db.commit()
        await db.refresh(req)
        return await RequestService._build_request_out(db, req, include_student_contact=True)

    @staticmethod
    async def list_student_requests(
        db: AsyncSession, student_id: UUID, limit: int = 30, offset: int = 0
    ) -> tuple[list[StayRequestOut], int]:
        total = int(
            (
                await db.execute(
                    select(func.count(StayRequest.id)).where(StayRequest.student_id == student_id)
                )
            ).scalar_one()
        )
        rows = list(
            (
                await db.execute(
                    select(StayRequest)
                    .where(StayRequest.student_id == student_id)
                    .order_by(StayRequest.created_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        items = [
            await RequestService._build_request_out(db, r, include_student_contact=False)
            for r in rows
        ]
        return items, total

    @staticmethod
    async def list_owner_requests(
        db: AsyncSession,
        owner_id: UUID,
        *,
        property_id: UUID | None = None,
        status_filter: str | None = None,
        limit: int = 30,
        offset: int = 0,
    ) -> tuple[list[StayRequestOut], int]:
        filters = [StayRequest.owner_id == owner_id]
        if property_id is not None:
            filters.append(StayRequest.property_id == property_id)
        if status_filter:
            filters.append(StayRequest.status == status_filter)

        total = int(
            (await db.execute(select(func.count(StayRequest.id)).where(*filters))).scalar_one()
        )
        rows = list(
            (
                await db.execute(
                    select(StayRequest)
                    .where(*filters)
                    .order_by(StayRequest.created_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        items = [
            await RequestService._build_request_out(db, r, include_student_contact=True)
            for r in rows
        ]
        return items, total

    @staticmethod
    async def cancel_student_request(
        db: AsyncSession, student_id: UUID, request_id: UUID
    ) -> StayRequestOut:
        req = (
            await db.execute(
                select(StayRequest).where(
                    StayRequest.id == request_id, StayRequest.student_id == student_id
                )
            )
        ).scalar_one_or_none()
        if req is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
        if req.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Only pending requests can be cancelled",
            )
        req.status = "cancelled"
        req.responded_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(req)
        return await RequestService._build_request_out(db, req, include_student_contact=False)

    @staticmethod
    async def respond_to_request(
        db: AsyncSession, owner_id: UUID, request_id: UUID, payload: StayRequestRespond
    ) -> StayRequestOut:
        req = (
            await db.execute(
                select(StayRequest).where(
                    StayRequest.id == request_id, StayRequest.owner_id == owner_id
                )
            )
        ).scalar_one_or_none()
        if req is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
        if req.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Request is already {req.status}",
            )
        req.status = payload.status
        req.owner_response_note = (
            payload.owner_response_note.strip() if payload.owner_response_note else None
        )
        req.responded_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(req)
        return await RequestService._build_request_out(db, req, include_student_contact=True)
