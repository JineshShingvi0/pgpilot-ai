"""Async Redis client for caching, JWT revocation, and distributed payment locks."""

from __future__ import annotations

import asyncio
import json
import logging
import random
import ssl
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from redis.asyncio import Redis

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_redis_client: Redis | None = None
_singleflight_locks: dict[str, asyncio.Lock] = {}

_UNLOCK_LUA = """
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
else
    return 0
end
"""


def init_redis() -> Redis:
    """Initialize global async Redis client (with optional mTLS certificates)."""
    global _redis_client
    if _redis_client is None:
        settings = get_settings()
        url = settings.REDIS_URL.get_secret_value()
        tls_kwargs: dict[str, Any] = {}
        if settings.MTLS_ENABLED and url.startswith("rediss://"):
            tls_kwargs["ssl_cert_reqs"] = ssl.CERT_REQUIRED
            if settings.MTLS_CA_CERT_PATH:
                tls_kwargs["ssl_ca_certs"] = settings.MTLS_CA_CERT_PATH
            if settings.MTLS_CLIENT_CERT_PATH and settings.MTLS_CLIENT_KEY_PATH:
                tls_kwargs["ssl_certfile"] = settings.MTLS_CLIENT_CERT_PATH
                tls_kwargs["ssl_keyfile"] = settings.MTLS_CLIENT_KEY_PATH
        _redis_client = Redis.from_url(
            url,
            decode_responses=True,
            socket_connect_timeout=3,
            socket_timeout=3,
            health_check_interval=30,
            **tls_kwargs,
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


async def set_active_user_session(user_id: str, session_id: str, ttl_seconds: int) -> None:
    """Pin single active device session ID for a user in Redis."""
    if ttl_seconds <= 0:
        return
    try:
        await get_redis().set(f"active_session:{user_id}", session_id, ex=ttl_seconds)
    except Exception:
        logger.debug("Redis active session write skipped for user_id=%s", user_id)


async def get_active_user_session(user_id: str) -> str | None:
    """Return user's active session ID from Redis, or None if unavailable."""
    try:
        val = await get_redis().get(f"active_session:{user_id}")
        return str(val) if val is not None else None
    except Exception:
        return None


async def revoke_session_id(session_id: str, ttl_seconds: int) -> None:
    """Mark a specific device session ID as revoked in Redis."""
    if ttl_seconds <= 0:
        return
    try:
        await get_redis().set(f"revoked:sid:{session_id}", "1", ex=ttl_seconds)
    except Exception:
        logger.debug("Redis session revocation skipped for sid=%s", session_id)


async def is_session_revoked(session_id: str) -> bool:
    """Check whether a device session ID has been explicitly revoked."""
    try:
        return bool(await get_redis().exists(f"revoked:sid:{session_id}"))
    except Exception:
        return False


async def cache_get_json(key: str) -> Any | None:
    """Fetch JSON value from Redis cache."""
    try:
        raw = await get_redis().get(key)
        return json.loads(raw) if raw is not None else None
    except Exception:
        return None


async def cache_set_json(
    key: str, value: Any, ttl_seconds: int | None = None, *, jitter_ratio: float = 0.15
) -> None:
    """Store JSON-serializable value in Redis cache with jitter to avoid synchronized expiry."""
    settings = get_settings()
    base_ttl = ttl_seconds or settings.ANALYTICS_CACHE_TTL_SECONDS
    jitter_max = max(1, int(base_ttl * max(0.0, jitter_ratio)))
    ttl = base_ttl + (random.randint(0, jitter_max) if jitter_ratio > 0 else 0)  # noqa: S311
    try:
        await get_redis().set(key, json.dumps(value, default=str), ex=ttl)
    except Exception:
        logger.debug("Redis cache write skipped for key=%s", key)


async def cache_get_or_set_singleflight(
    key: str,
    loader: Callable[[], Awaitable[Any]],
    *,
    ttl_seconds: int | None = None,
) -> Any:
    """Stampede-safe singleflight cache lookup with in-process coalescing and Redis lock."""
    cached = await cache_get_json(key)
    if cached is not None:
        return cached

    local_lock = _singleflight_locks.get(key)
    if local_lock is None:
        if len(_singleflight_locks) > 2048:
            _singleflight_locks.clear()
        local_lock = asyncio.Lock()
        _singleflight_locks[key] = local_lock

    async with local_lock:
        cached = await cache_get_json(key)
        if cached is not None:
            return cached

        async with distributed_lock(f"sf:{key}", ttl_ms=5_000) as acquired:
            if not acquired:
                await asyncio.sleep(0.08)
                recheck = await cache_get_json(key)
                if recheck is not None:
                    return recheck
            value = await loader()
            await cache_set_json(key, value, ttl_seconds=ttl_seconds)
            return value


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
