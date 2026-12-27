"""Redis-backed 3-tier priority background job queue (P0 Critical > P1 High > P2 Low)."""

from __future__ import annotations

import json
import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from enum import IntEnum
from typing import Any

from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)

_QUEUE_KEY = "jobs:priority:queue"
_DEAD_LETTER_KEY = "jobs:priority:dlq"


class JobPriority(IntEnum):
    """Explicit priority lanes (lower score is popped first by Redis ZPOPMIN)."""

    P0_CRITICAL = 0  # Payment receipts, security consent emails, session lockouts
    P1_HIGH = 10  # Daily rent generation, overdue ledger sweeps
    P2_LOW = 20  # Early-warning risk scoring, weekly summary reports, ES reindex


_JOB_HANDLERS: dict[str, Callable[[dict[str, Any]], Awaitable[None]]] = {}


def register_job_handler(
    job_type: str, handler: Callable[[dict[str, Any]], Awaitable[None]]
) -> None:
    """Register an async coroutine handler for a named prioritized background job."""
    _JOB_HANDLERS[job_type] = handler


async def enqueue_priority_job(
    job_type: str,
    *,
    priority: JobPriority = JobPriority.P1_HIGH,
    payload: dict[str, Any] | None = None,
) -> str:
    """Push a background job into Redis sorted set ordered strictly by (priority, enqueued_ms)."""
    job_id = str(uuid.uuid4())
    enqueued_ms = int(time.time() * 1000)
    # Score puts strict priority band in the high integer order, FIFO timestamp in decimals
    score = float(int(priority)) * 1_000_000_000_000.0 + float(enqueued_ms)
    envelope = json.dumps(
        {
            "job_id": job_id,
            "job_type": job_type,
            "priority": int(priority),
            "priority_label": priority.name,
            "payload": payload or {},
            "enqueued_ms": enqueued_ms,
        }
    )
    try:
        await get_redis().zadd(_QUEUE_KEY, {envelope: score})
    except Exception:
        logger.warning("Priority queue unavailable in Redis for job_type=%s", job_type)
    return job_id


async def pop_next_priority_job() -> dict[str, Any] | None:
    """Pop the single highest-priority (lowest score) job atomically."""
    try:
        items = await get_redis().zpopmin(_QUEUE_KEY, count=1)
    except Exception:
        return None
    if not items:
        return None
    raw_member, _ = items[0]
    try:
        return json.loads(raw_member)
    except ValueError:
        return None


async def drain_priority_jobs(*, max_jobs: int = 20) -> int:
    """Execute queued background jobs strictly in P0 -> P1 -> P2 order."""
    processed = 0
    for _ in range(max_jobs):
        job = await pop_next_priority_job()
        if job is None:
            break
        job_type = str(job.get("job_type", ""))
        handler = _JOB_HANDLERS.get(job_type)
        if handler is None:
            logger.warning("No handler registered for priority job_type=%s", job_type)
            continue
        try:
            await handler(dict(job.get("payload") or {}))
            processed += 1
        except Exception as exc:
            logger.error("Priority job failed (%s): %s", job_type, type(exc).__name__)
            try:
                await get_redis().lpush(
                    _DEAD_LETTER_KEY,
                    json.dumps({**job, "error": type(exc).__name__}),
                )
                await get_redis().ltrim(_DEAD_LETTER_KEY, 0, 99)
            except Exception:
                logger.debug("Failed to push priority job to dead-letter queue")
    return processed


async def get_priority_queue_stats() -> dict[str, int]:
    """Inspect queue depth by priority lane for Founder Admin telemetry."""
    counts = {"p0_critical": 0, "p1_high": 0, "p2_low": 0, "dlq": 0}
    try:
        client = get_redis()
        members = await client.zrange(_QUEUE_KEY, 0, 500)
        for raw in members:
            try:
                parsed = json.loads(raw)
                prio = int(parsed.get("priority", 10))
                if prio == int(JobPriority.P0_CRITICAL):
                    counts["p0_critical"] += 1
                elif prio == int(JobPriority.P1_HIGH):
                    counts["p1_high"] += 1
                else:
                    counts["p2_low"] += 1
            except ValueError:
                continue
        counts["dlq"] = int(await client.llen(_DEAD_LETTER_KEY))
    except Exception:
        logger.debug("Redis unavailable while reading priority queue stats")
    return counts
