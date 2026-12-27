"""Shared response envelopes, pagination, health check, and error schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict

T = TypeVar("T")


class StrictRequestModel(BaseModel):
    """Base for all incoming request bodies: rejects unexpected fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ORMResponseModel(BaseModel):
    """Base for response models."""

    model_config = ConfigDict(from_attributes=True)


class PaginatedResponse(BaseModel, Generic[T]):
    """Standard pagination wrapper."""

    items: list[T]
    total: int
    limit: int
    offset: int


class ErrorFieldDetail(BaseModel):
    """Individual validation error detail."""

    field: str
    message: str


class ErrorResponse(BaseModel):
    """Standard API error envelope."""

    detail: str
    error_code: str
    errors: list[ErrorFieldDetail] | None = None


class HealthResponse(BaseModel):
    """Public health status across all 4 databases (no credentials or URIs)."""

    status: Literal["ok", "degraded"]
    service: str
    version: str
    region: str
    instance_id: str
    database: Literal["connected", "disconnected"]
    redis: Literal["connected", "disconnected"]
    mongodb: Literal["connected", "disconnected"]
    elasticsearch: Literal["connected", "disconnected"]
    timestamp: datetime
