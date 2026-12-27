"""Student PG room / booking request model."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class StayRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Student inquiry/booking request sent to a PG owner for a room requirement."""

    __tablename__ = "pg_requests"
    __table_args__ = (
        CheckConstraint(
            "preferred_room_type IN ('single', 'double', 'triple', 'dorm')",
            name="ck_pg_requests_room_type",
        ),
        CheckConstraint(
            "occupants_count BETWEEN 1 AND 6",
            name="ck_pg_requests_occupants",
        ),
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'cancelled')",
            name="ck_pg_requests_status",
        ),
        Index(
            "uq_pg_requests_student_property_pending",
            "student_id",
            "property_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index("idx_pg_requests_owner_status", "owner_id", "status", "created_at"),
        Index("idx_pg_requests_student_status", "student_id", "status", "created_at"),
    )

    student_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    property_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    preferred_room_type: Mapped[str] = mapped_column(String(20), nullable=False)
    preferred_move_in_date: Mapped[date] = mapped_column(Date, nullable=False)
    occupants_count: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=1, server_default="1"
    )
    student_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending", server_default="pending"
    )
    owner_response_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    student = relationship("User", foreign_keys=[student_id])
    owner = relationship("User", foreign_keys=[owner_id])
    property = relationship("Property")
