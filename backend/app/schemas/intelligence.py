"""Portfolio analytics, AI Operations Copilot, Early-Warning alerts, and Weekly Report schemas."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import Field

from app.schemas.common import ORMResponseModel, StrictRequestModel


class PortfolioKPIs(ORMResponseModel):
    """Cross-property operational and financial KPIs."""

    total_properties: int
    total_beds: int
    occupied_beds: int
    vacant_beds: int
    maintenance_beds: int
    notice_period_beds: int
    occupancy_rate: float
    expected_monthly_revenue: Decimal
    collected_revenue: Decimal
    overdue_amount: Decimal
    collection_rate: float
    open_complaints: int


class PropertyAnalyticsSummary(ORMResponseModel):
    """Per-property analytics row."""

    property_id: UUID
    name: str
    area: str
    total_beds: int
    occupied_beds: int
    vacant_beds: int
    occupancy_rate: float
    expected_revenue: Decimal
    collected_revenue: Decimal
    collection_rate: float
    open_complaints: int


class PortfolioAnalyticsResponse(ORMResponseModel):
    """Cross-property analytics response."""

    billing_month: date
    kpis: PortfolioKPIs
    properties: list[PropertyAnalyticsSummary]


class PropertyAnalyticsDetailResponse(ORMResponseModel):
    """Detailed single-property analytics breakdown."""

    property: PropertyAnalyticsSummary
    billing_month: date
    overdue_tenancies_count: int
    overdue_amount: Decimal
    room_type_breakdown: list[dict[str, Any]]
    complaint_category_breakdown: list[dict[str, Any]]


class RevenueTrendPoint(ORMResponseModel):
    """Single month revenue trend point."""

    billing_month: date
    expected_revenue: Decimal
    collected_revenue: Decimal
    collection_rate: float


class RevenueTrendResponse(ORMResponseModel):
    """Multi-month revenue trend."""

    months: list[RevenueTrendPoint]


class AIQueryRequest(StrictRequestModel):
    """Natural-language owner operations query."""

    question: str = Field(min_length=3, max_length=600)


class AIQueryResponse(ORMResponseModel):
    """Grounded AI Copilot answer with exact SQL query results."""

    answer: str
    queries_executed: list[str]
    grounded_data: dict[str, Any]
    generated_at: datetime


class AISuggestionsResponse(ORMResponseModel):
    """Starter prompt suggestions for the owner AI Copilot UI."""

    suggestions: list[str]


class RiskAlertOut(ORMResponseModel):
    """Early-Warning System alert with mandatory reason, urgency, and recommended_action."""

    id: UUID
    property_id: UUID
    property_name: str | None = None
    risk_type: Literal["vacancy", "payment", "maintenance"]
    score: int
    urgency: Literal["low", "medium", "high", "critical"]
    entity_type: str
    entity_id: UUID
    reason: str
    recommended_action: str
    status: Literal["active", "acknowledged", "resolved"]
    detected_at: datetime
    resolved_at: datetime | None = None


class RiskAlertUpdateRequest(StrictRequestModel):
    """Acknowledge or resolve a risk alert."""

    status: Literal["acknowledged", "resolved"]


class RiskEvaluateResponse(ORMResponseModel):
    """Result of running the Early-Warning scoring engine."""

    evaluated_at: datetime
    alerts_created: int
    alerts_updated: int
    active_alerts_total: int


class WeeklyReportSummaryOut(ORMResponseModel):
    """Weekly report list item."""

    id: UUID
    week_start: date
    week_end: date
    occupancy_rate: float
    collection_rate: float
    collected_amount: Decimal
    open_complaints_count: int
    active_high_risks_count: int
    generated_at: datetime


class WeeklyReportDetailOut(ORMResponseModel):
    """Full weekly operational summary."""

    id: UUID
    week_start: date
    week_end: date
    summary: dict[str, Any]
    executive_summary: str
    generated_at: datetime


class WeeklyReportGenerateRequest(StrictRequestModel):
    """Optional target week for manual report generation."""

    week_start: date | None = None
