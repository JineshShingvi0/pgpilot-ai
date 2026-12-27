"""Redis-backed sliding-window rate limiter dependency."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import Callable
from typing import Literal

from fastapi import HTTPException, Request, status

from app.core.config import get_settings
from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)

_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - window_ms)
local current = redis.call("ZCARD", key)
if current >= limit then
    return 0
end
redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window_ms)
return 1
"""


def rate_limit(
    *,
    bucket: str,
    max_requests: int,
    window_seconds: int = 60,
    scope: Literal["ip", "user_or_ip"] = "ip",
) -> Callable[[Request], object]:
    """Build a FastAPI dependency enforcing per-IP or per-user sliding-window limits."""

    async def _dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        client_ip = request.client.host if request.client else "unknown"
        subject = client_ip
        if scope == "user_or_ip":
            auth_user_id = getattr(request.state, "rate_limit_user_id", None)
            if auth_user_id:
                subject = f"usr:{auth_user_id}"

        redis_key = f"rl:{bucket}:{subject}"
        now_ms = int(time.time() * 1000)
        window_ms = window_seconds * 1000
        member = f"{now_ms}:{uuid.uuid4().hex[:8]}"

        try:
            allowed = await get_redis().eval(
                _SLIDING_WINDOW_LUA,
                1,
                redis_key,
                str(now_ms),
                str(window_ms),
                str(max_requests),
                member,
            )
        except Exception:
            logger.warning("Rate limiter Redis check failed for bucket=%s", bucket)
            return

        if int(allowed) != 1:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={"Retry-After": str(window_seconds)},
            )

    return _dependency
