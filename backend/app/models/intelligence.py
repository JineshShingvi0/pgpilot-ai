"""Early-warning risk alerts, automated weekly reports, and AI query audit logs."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDPrimaryKeyMixin


class RiskAlert(UUIDPrimaryKeyMixin, Base):
    """Rule + stats Early-Warning alert for Vacancy, Payment, and Maintenance risk."""

    __tablename__ = "risk_alerts"
    __table_args__ = (
        CheckConstraint(
            "risk_type IN ('vacancy', 'payment', 'maintenance')",
            name="ck_risk_alerts_type",
        ),
        CheckConstraint("score BETWEEN 0 AND 100", name="ck_risk_alerts_score"),
        CheckConstraint(
            "urgency IN ('low', 'medium', 'high', 'critical')",
            name="ck_risk_alerts_urgency",
        ),
        CheckConstraint(
            "status IN ('active', 'acknowledged', 'resolved')",
            name="ck_risk_alerts_status",
        ),
        Index(
            "uq_risk_alerts_open_fingerprint",
            "owner_id",
            "fingerprint",
            unique=True,
            postgresql_where=text("status IN ('active', 'acknowledged')"),
        ),
        Index(
            "idx_risk_alerts_owner_status_urgency",
            "owner_id",
            "status",
            "urgency",
            "score",
        ),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    property_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
    )
    risk_type: Mapped[str] = mapped_column(String(20), nullable=False)
    score: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    urgency: Mapped[str] = mapped_column(String(16), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(24), nullable=False)
    entity_id: Mapped[uuid.UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    fingerprint: Mapped[str] = mapped_column(String(128), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="active", server_default="active"
    )
    detected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WeeklyReport(UUIDPrimaryKeyMixin, Base):
    """Automated weekly operational snapshot per owner."""

    __tablename__ = "weekly_reports"
    __table_args__ = (
        UniqueConstraint("owner_id", "week_start", name="uq_weekly_reports_owner_week"),
    )

    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    week_start: Mapped[date] = mapped_column(Date, nullable=False)
    week_end: Mapped[date] = mapped_column(Date, nullable=False)
    summary_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    executive_summary: Mapped[str] = mapped_column(Text, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AIQueryLog(UUIDPrimaryKeyMixin, Base):
    """Audit record of AI Operations Copilot queries and executed read-only functions."""

    __tablename__ = "ai_query_logs"
    __table_args__ = (Index("idx_ai_query_logs_owner_created", "owner_id", "created_at"),)

    owner_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    question: Mapped[str] = mapped_column(Text, nullable=False)
    queries_executed: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
