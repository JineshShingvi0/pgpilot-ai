"""Async Redis client for caching, JWT revocation, and distributed payment locks."""

from __future__ import annotations

import json
import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from redis.asyncio import Redis

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_redis_client: Redis | None = None

_UNLOCK_LUA = """
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end
"""


def init_redis() -> Redis:
    """Initialize global async Redis client."""
    global _redis_client
    if _redis_client is None:
        settings = get_settings()
        _redis_client = Redis.from_url(
            settings.REDIS_URL.get_secret_value(),
            decode_responses=True,
            socket_connect_timeout=3,
            socket_timeout=3,
            health_check_interval=30,
        )
    return _redis_client


async def close_redis() -> None:
    """Close Redis connection pool."""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


def get_redis() -> Redis:
    """Return the active async Redis client."""
    return init_redis()


async def ping_redis() -> bool:
    """Check Redis connectivity without raising or leaking URI."""
    try:
        client = get_redis()
        return bool(await client.ping())
    except Exception:
        return False


async def revoke_jti(jti: str, ttl_seconds: int) -> None:
    """Record a revoked JWT ID in Redis until its natural expiration."""
    if ttl_seconds <= 0:
        return
    try:
        client = get_redis()
        await client.set(f"revoked:jti:{jti}", "1", ex=ttl_seconds)
    except Exception:
        logger.warning("Failed to record JWT revocation in Redis")


async def is_jti_revoked(jti: str) -> bool:
    """Check whether a JWT ID has been explicitly revoked."""
    try:
        client = get_redis()
        return bool(await client.exists(f"revoked:jti:{jti}"))
    except Exception:
        logger.warning("Redis unavailable while checking JWT revocation")
        return False


async def cache_get_json(key: str) -> Any | None:
    """Fetch JSON value from Redis cache."""
    try:
        raw = await get_redis().get(key)
        return json.loads(raw) if raw is not None else None
    except Exception:
        return None


async def cache_set_json(key: str, value: Any, ttl_seconds: int | None = None) -> None:
    """Store JSON-serializable value in Redis cache."""
    settings = get_settings()
    ttl = ttl_seconds or settings.ANALYTICS_CACHE_TTL_SECONDS
    try:
        await get_redis().set(key, json.dumps(value, default=str), ex=ttl)
    except Exception:
        logger.debug("Redis cache write skipped for key=%s", key)


async def cache_invalidate_prefix(prefix: str) -> None:
    """Delete cached keys matching prefix safely via SCAN (never KEYS)."""
    try:
        client = get_redis()
        batch: list[str] = []
        async for key in client.scan_iter(match=f"{prefix}*", count=100):
            batch.append(key)
            if len(batch) >= 100:
                await client.delete(*batch)
                batch.clear()
        if batch:
            await client.delete(*batch)
    except Exception:
        logger.debug("Redis cache invalidation skipped for prefix=%s", prefix)


@asynccontextmanager
async def distributed_lock(
    resource_key: str,
    ttl_ms: int = 10_000,
) -> AsyncIterator[bool]:
    """Acquire an atomic Redis lock using SET NX PX and Lua compare-and-delete."""
    client = get_redis()
    lock_key = f"lock:{resource_key}"
    token = str(uuid.uuid4())
    acquired = False
    try:
        acquired = bool(await client.set(lock_key, token, nx=True, px=ttl_ms))
    except Exception:
        logger.warning("Redis lock acquisition failed for resource=%s", resource_key)
        acquired = False

    try:
        yield acquired
    finally:
        if acquired:
            try:
                await client.eval(_UNLOCK_LUA, 1, lock_key, token)
            except Exception:
                logger.warning("Redis lock release failed for resource=%s", resource_key)
