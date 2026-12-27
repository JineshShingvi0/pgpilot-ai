"""System health check endpoint reporting all 4 database connections safely."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.database import ping_postgres
from app.core.elastic import ping_elasticsearch
from app.core.mongo import ping_mongo
from app.core.redis_client import ping_redis
from app.schemas.common import HealthResponse

router = APIRouter(tags=["System"])


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Verify PostgreSQL, Redis, MongoDB, and Elasticsearch connectivity without leaking URIs."""
    settings = get_settings()
    pg_ok, redis_ok, mongo_ok, es_ok = await asyncio.gather(
        ping_postgres(),
        ping_redis(),
        ping_mongo(),
        ping_elasticsearch(),
    )
    all_ok = pg_ok and redis_ok and mongo_ok and es_ok
    return HealthResponse(
        status="ok" if all_ok else "degraded",
        service="pgpilot-ai-backend",
        version=settings.APP_VERSION,
        region=settings.APP_REGION,
        instance_id=settings.INSTANCE_ID,
        database="connected" if pg_ok else "disconnected",
        redis="connected" if redis_ok else "disconnected",
        mongodb="connected" if mongo_ok else "disconnected",
        elasticsearch="connected" if es_ok else "disconnected",
        timestamp=datetime.now(UTC),
    )
