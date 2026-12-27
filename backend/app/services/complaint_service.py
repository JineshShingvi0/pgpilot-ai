"""Maintenance complaints service with Elasticsearch search and MongoDB timelines."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.elastic import index_complaint_doc, search_owner_complaints
from app.core.mongo import MongoAuditRepository
from app.core.redis_client import cache_invalidate_prefix
from app.models.complaint import Complaint
from app.models.property import Property, Room
from app.models.tenancy import Tenancy
from app.models.user import User
from app.schemas.complaint import (
    ComplaintCreate,
    ComplaintOut,
    ComplaintUpdate,
    RoomComplaintHistoryResponse,
)


class ComplaintService:
    """Manages student complaint creation, owner resolution, and room history."""

    @staticmethod
    async def _build_out(db: AsyncSession, complaint: Complaint) -> ComplaintOut:
        meta = (
            await db.execute(
                select(Property.name, Room.room_number, User.full_name)
                .select_from(Complaint)
                .join(Property, Complaint.property_id == Property.id)
                .join(Room, Complaint.room_id == Room.id)
                .join(User, Complaint.student_id == User.id)
                .where(Complaint.id == complaint.id)
            )
        ).one()
        return ComplaintOut(
            id=complaint.id,
            property_id=complaint.property_id,
            property_name=meta[0],
            room_id=complaint.room_id,
            room_number=meta[1],
            bed_id=complaint.bed_id,
            student_id=complaint.student_id,
            student_name=meta[2],
            category=complaint.category,  # type: ignore[arg-type]
            priority=complaint.priority,  # type: ignore[arg-type]
            title=complaint.title,
            description=complaint.description,
            status=complaint.status,  # type: ignore[arg-type]
            assigned_to_name=complaint.assigned_to_name,
            assigned_to_phone=complaint.assigned_to_phone,
            resolution_notes=complaint.resolution_notes,
            resolved_at=complaint.resolved_at,
            created_at=complaint.created_at,
            updated_at=complaint.updated_at,
        )

    @staticmethod
    async def create_complaint(
        db: AsyncSession, student: User, payload: ComplaintCreate
    ) -> ComplaintOut:
        row = (
            await db.execute(
                select(Tenancy, Property.owner_id, Room.room_number)
                .join(Property, Tenancy.property_id == Property.id)
                .join(Room, Tenancy.room_id == Room.id)
                .where(
                    Tenancy.student_id == student.id,
                    Tenancy.status.in_(("active", "notice_period")),
                )
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An active tenancy is required to submit a maintenance complaint",
            )
        tenancy, owner_id, room_number = row

        complaint = Complaint(
            property_id=tenancy.property_id,
            room_id=tenancy.room_id,
            bed_id=tenancy.bed_id,
            student_id=student.id,
            tenancy_id=tenancy.id,
            category=payload.category,
            priority=payload.priority,
            title=payload.title,
            description=payload.description,
            status="open",
        )
        db.add(complaint)
        await db.commit()
        await db.refresh(complaint)

        await index_complaint_doc(
            {
                "complaint_id": str(complaint.id),
                "owner_id": str(owner_id),
                "property_id": str(complaint.property_id),
                "room_id": str(complaint.room_id),
                "room_number": room_number,
                "category": complaint.category,
                "priority": complaint.priority,
                "status": complaint.status,
                "title": complaint.title,
                "description": complaint.description,
            }
        )
        await MongoAuditRepository.append_complaint_timeline(
            complaint_id=str(complaint.id),
            property_id=str(complaint.property_id),
            actor_id=str(student.id),
            actor_role="student",
            action="complaint_opened",
            details={"category": complaint.category, "priority": complaint.priority},
        )
        await cache_invalidate_prefix(f"analytics:{owner_id}:")
        return await ComplaintService._build_out(db, complaint)

    @staticmethod
    async def list_complaints(
        db: AsyncSession,
        actor: User,
        *,
        property_id: UUID | None = None,
        room_id: UUID | None = None,
        status_filter: str | None = None,
        priority: str | None = None,
        category: str | None = None,
        q: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[ComplaintOut], int]:
        filters: list[Any] = []
        if actor.role == "owner":
            filters.append(Property.owner_id == actor.id)
            if property_id:
                filters.append(Complaint.property_id == property_id)
            if room_id:
                filters.append(Complaint.room_id == room_id)
            if q and q.strip():
                es_ids = await search_owner_complaints(
                    owner_id=actor.id,
                    query=q,
                    property_id=property_id,
                    status=status_filter,
                    limit=100,
                )
                if es_ids:
                    filters.append(Complaint.id.in_([UUID(cid) for cid in es_ids]))
                else:
                    term = f"%{q.strip()}%"
                    filters.append(
                        or_(Complaint.title.ilike(term), Complaint.description.ilike(term))
                    )
        else:
            filters.append(Complaint.student_id == actor.id)

        if status_filter:
            filters.append(Complaint.status == status_filter)
        if priority:
            filters.append(Complaint.priority == priority)
        if category:
            filters.append(Complaint.category == category)

        total = int(
            (
                await db.execute(
                    select(func.count(Complaint.id))
                    .join(Property, Complaint.property_id == Property.id)
                    .where(*filters)
                )
            ).scalar_one()
        )
        rows = list(
            (
                await db.execute(
                    select(Complaint)
                    .join(Property, Complaint.property_id == Property.id)
                    .where(*filters)
                    .order_by(Complaint.created_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        items = [await ComplaintService._build_out(db, c) for c in rows]
        return items, total

    @staticmethod
    async def get_complaint(
        db: AsyncSession, complaint_id: UUID, actor: User
    ) -> ComplaintOut:
        row = (
            await db.execute(
                select(Complaint, Property.owner_id)
                .join(Property, Complaint.property_id == Property.id)
                .where(Complaint.id == complaint_id)
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found"
            )
        complaint, owner_id = row
        if actor.role == "owner" and owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "student" and complaint.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        return await ComplaintService._build_out(db, complaint)

    @staticmethod
    async def update_complaint(
        db: AsyncSession, owner_id: UUID, complaint_id: UUID, payload: ComplaintUpdate
    ) -> ComplaintOut:
        row = (
            await db.execute(
                select(Complaint, Room.room_number)
                .join(Property, Complaint.property_id == Property.id)
                .join(Room, Complaint.room_id == Room.id)
                .where(Complaint.id == complaint_id, Property.owner_id == owner_id)
            )
        ).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found"
            )
        complaint, room_number = row

        updates = payload.model_dump(exclude_unset=True)
        for field, val in updates.items():
            setattr(complaint, field, val)
        if updates.get("status") == "resolved" and complaint.resolved_at is None:
            complaint.resolved_at = datetime.now(UTC)

        await db.commit()
        await db.refresh(complaint)

        await index_complaint_doc(
            {
                "complaint_id": str(complaint.id),
                "owner_id": str(owner_id),
                "property_id": str(complaint.property_id),
                "room_id": str(complaint.room_id),
                "room_number": room_number,
                "category": complaint.category,
                "priority": complaint.priority,
                "status": complaint.status,
                "title": complaint.title,
                "description": complaint.description,
            }
        )
        await MongoAuditRepository.append_complaint_timeline(
            complaint_id=str(complaint.id),
            property_id=str(complaint.property_id),
            actor_id=str(owner_id),
            actor_role="owner",
            action="complaint_updated",
            details={k: str(v) for k, v in updates.items()},
        )
        await cache_invalidate_prefix(f"analytics:{owner_id}:")
        return await ComplaintService._build_out(db, complaint)

    @staticmethod
    async def get_room_history(
        db: AsyncSession, owner_id: UUID, room_id: UUID
    ) -> RoomComplaintHistoryResponse:
        room_row = (
            await db.execute(
                select(Room, Property.name)
                .join(Property, Room.property_id == Property.id)
                .where(Room.id == room_id, Property.owner_id == owner_id)
            )
        ).first()
        if room_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
        room, prop_name = room_row

        complaints = list(
            (
                await db.execute(
                    select(Complaint)
                    .where(Complaint.room_id == room.id)
                    .order_by(Complaint.created_at.desc())
                    .limit(100)
                )
            )
            .scalars()
            .all()
        )
        open_count = sum(1 for c in complaints if c.status != "resolved")
        cat_counts: dict[str, int] = {}
        for c in complaints:
            cat_counts[c.category] = cat_counts.get(c.category, 0) + 1
        top_cat = max(cat_counts, key=cat_counts.get) if cat_counts else None  # type: ignore[arg-type]

        items = [await ComplaintService._build_out(db, c) for c in complaints]
        return RoomComplaintHistoryResponse(
            room_id=room.id,
            room_number=room.room_number,
            property_name=prop_name,
            total_complaints=len(items),
            open_complaints=open_count,
            top_category=top_cat,
            items=items,
        )
