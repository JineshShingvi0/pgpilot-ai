"""Maintenance complaint schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel

ComplaintCategory = Literal[
    "plumbing", "electrical", "wifi", "cleaning", "furniture", "appliance", "security", "other"
]
ComplaintPriority = Literal["low", "medium", "high", "urgent"]
ComplaintStatus = Literal["open", "in_progress", "resolved"]


class ComplaintCreate(StrictRequestModel):
    """Student maintenance complaint submission."""

    category: ComplaintCategory
    priority: ComplaintPriority = "medium"
    title: str = Field(min_length=4, max_length=160)
    description: str = Field(min_length=8, max_length=2000)


class ComplaintUpdate(StrictRequestModel):
    """Owner assignment and status update."""

    status: ComplaintStatus | None = None
    priority: ComplaintPriority | None = None
    assigned_to_name: str | None = Field(default=None, min_length=2, max_length=120)
    assigned_to_phone: str | None = Field(default=None, pattern=r"^\+?[0-9]{10,15}$")
    resolution_notes: str | None = Field(default=None, max_length=2000)


class ComplaintTimelineEventOut(ORMResponseModel):
    """MongoDB timeline event entry for complaint auditability."""

    actor_role: str
    action: str
    details: dict[str, Any]
    occurred_at: datetime


class ComplaintOut(ORMResponseModel):
    """Maintenance complaint details."""

    id: UUID
    property_id: UUID
    property_name: str | None = None
    room_id: UUID
    room_number: str | None = None
    bed_id: UUID | None = None
    student_id: UUID
    student_name: str | None = None
    category: ComplaintCategory
    priority: ComplaintPriority
    title: str
    description: str
    status: ComplaintStatus
    assigned_to_name: str | None = None
    assigned_to_phone: str | None = None
    resolution_notes: str | None = None
    resolved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class RoomComplaintHistoryResponse(ORMResponseModel):
    """Per-room complaint history and recurrence summary."""

    room_id: UUID
    room_number: str
    property_name: str
    total_complaints: int
    open_complaints: int
    top_category: str | None = None
    items: list[ComplaintOut]
