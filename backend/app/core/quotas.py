"""Per-customer fair-usage quotas and tenant resource limits."""

from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.redis_client import get_redis
from app.models.property import Bed, Property, Room

_CUSTOMER_SLIDING_LUA = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - window_ms)
local count = redis.call("ZCARD", key)
if count >= limit then
    return 0
end
redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window_ms)
return 1
"""


async def enforce_customer_rpm_quota(customer_id: str) -> None:
    """Enforce per-customer requests-per-minute quota to prevent noisy neighbors."""
    settings = get_settings()
    if not settings.RATE_LIMIT_ENABLED:
        return
    try:
        client = get_redis()
        now_ms = int(time.time() * 1000)
        allowed = await client.eval(
            _CUSTOMER_SLIDING_LUA,
            1,
            f"quota:rpm:{customer_id}",
            str(now_ms),
            "60000",
            str(settings.CUSTOMER_RPM_LIMIT),
            f"{now_ms}:{uuid.uuid4().hex[:8]}",
        )
        if int(allowed) != 1:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Per-customer API quota exceeded. Please wait before sending more requests.",
                headers={"Retry-After": "60"},
            )
    except HTTPException:
        raise
    except Exception:
        return


async def enforce_ai_daily_quota(owner_id: UUID) -> int:
    """Enforce per-owner daily AI Copilot query limit; returns remaining calls today."""
    settings = get_settings()
    day_key = datetime.now(UTC).strftime("%Y-%m-%d")
    redis_key = f"quota:ai:{owner_id}:{day_key}"
    try:
        client = get_redis()
        count = int(await client.incr(redis_key))
        if count == 1:
            await client.expire(redis_key, 86_400)
        if count > settings.AI_DAILY_QUOTA_PER_OWNER:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Daily AI Copilot quota ({settings.AI_DAILY_QUOTA_PER_OWNER} queries/day) "
                    "reached for your account."
                ),
                headers={"Retry-After": "3600"},
            )
        return max(0, settings.AI_DAILY_QUOTA_PER_OWNER - count)
    except HTTPException:
        raise
    except Exception:
        return settings.AI_DAILY_QUOTA_PER_OWNER


async def enforce_owner_inventory_quota(
    db: AsyncSession,
    owner_id: UUID,
    *,
    add_properties: int = 0,
    add_beds: int = 0,
) -> None:
    """Enforce maximum properties and beds allowed per owner account."""
    settings = get_settings()
    if add_properties > 0:
        prop_count = int(
            (
                await db.execute(
                    select(func.count(Property.id)).where(
                        Property.owner_id == owner_id, Property.is_active.is_(True)
                    )
                )
            ).scalar_one()
        )
        if prop_count + add_properties > settings.MAX_PROPERTIES_PER_OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Customer quota limit reached: maximum {settings.MAX_PROPERTIES_PER_OWNER} "
                    "active PG properties allowed per owner"
                ),
            )

    if add_beds > 0:
        bed_count = int(
            (
                await db.execute(
                    select(func.count(Bed.id))
                    .join(Room, Bed.room_id == Room.id)
                    .join(Property, Room.property_id == Property.id)
                    .where(Property.owner_id == owner_id, Property.is_active.is_(True))
                )
            ).scalar_one()
        )
        if bed_count + add_beds > settings.MAX_BEDS_PER_OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Customer quota limit reached: maximum {settings.MAX_BEDS_PER_OWNER} "
                    "beds allowed per owner"
                ),
            )
