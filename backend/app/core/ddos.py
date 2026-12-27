"""DDoS flood shield, trusted-proxy IP resolution, and adaptive auto-ban logic."""

from __future__ import annotations

import logging
import time
import uuid

from fastapi import Request

from app.core.config import get_settings
from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)

_DDOS_SLIDING_LUA = """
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


def resolve_client_ip(request: Request) -> str:
    """Resolve true client IP, trusting forwarded headers only from known proxies."""
    peer_ip = request.client.host if request.client else "unknown"
    settings = get_settings()
    if peer_ip in settings.TRUSTED_PROXY_IPS:
        cf_ip = request.headers.get("cf-connecting-ip", "").strip()
        if cf_ip:
            return cf_ip[:64]
        xff = request.headers.get("x-forwarded-for", "").strip()
        if xff:
            return xff.split(",")[0].strip()[:64]
        real_ip = request.headers.get("x-real-ip", "").strip()
        if real_ip:
            return real_ip[:64]
    return peer_ip


async def record_security_strike(ip: str) -> bool:
    """Increment offensive strike count for an IP and auto-ban when threshold is exceeded."""
    settings = get_settings()
    if not settings.DDOS_PROTECTION_ENABLED:
        return False
    try:
        client = get_redis()
        strike_key = f"ddos:strikes:{ip}"
        strikes = await client.incr(strike_key)
        await client.expire(strike_key, settings.DDOS_BAN_SECONDS)
        if int(strikes) >= settings.DDOS_STRIKE_THRESHOLD:
            await client.set(f"ddos:ban:{ip}", "1", ex=settings.DDOS_BAN_SECONDS)
            return True
    except Exception:
        logger.debug("Redis unavailable while recording DDoS strike")
    return False


async def check_ddos_shield(ip: str) -> tuple[bool, str | None]:
    """Return (allowed, block_reason) for incoming client IP using Redis sliding window."""
    settings = get_settings()
    if not settings.DDOS_PROTECTION_ENABLED or not settings.RATE_LIMIT_ENABLED:
        return True, None

    try:
        client = get_redis()
        if await client.exists(f"ddos:ban:{ip}"):
            return False, "DDOS_IP_BANNED"

        now_ms = int(time.time() * 1000)
        member = f"{now_ms}:{uuid.uuid4().hex[:8]}"
        allowed = await client.eval(
            _DDOS_SLIDING_LUA,
            1,
            f"ddos:rpm:{ip}",
            str(now_ms),
            "60000",
            str(settings.DDOS_GLOBAL_RPM),
            member,
        )
        if int(allowed) != 1:
            await record_security_strike(ip)
            return False, "DDOS_RATE_LIMIT"
    except Exception:
        logger.debug("DDoS Redis check bypassed on transient Redis error")
    return True, None
