"""Async MongoDB client and sanitized audit/timeline repositories."""

from __future__ import annotations

import logging
from collections import deque
from datetime import UTC, datetime
from typing import Any

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_mongo_client: AsyncIOMotorClient | None = None
_audit_fallback_buffer: deque[dict[str, Any]] = deque(maxlen=250)


def init_mongo() -> AsyncIOMotorClient:
    """Initialize global async Motor MongoDB client (with optional mTLS certificates)."""
    global _mongo_client
    if _mongo_client is None:
        settings = get_settings()
        tls_kwargs: dict[str, Any] = {}
        if settings.MTLS_ENABLED:
            tls_kwargs["tls"] = True
            if settings.MTLS_CA_CERT_PATH:
                tls_kwargs["tlsCAFile"] = settings.MTLS_CA_CERT_PATH
            if settings.MTLS_CLIENT_CERT_PATH:
                tls_kwargs["tlsCertificateKeyFile"] = settings.MTLS_CLIENT_CERT_PATH
        _mongo_client = AsyncIOMotorClient(
            settings.MONGODB_URI.get_secret_value(),
            serverSelectionTimeoutMS=3000,
            connectTimeoutMS=3000,
            **tls_kwargs,
        )
    return _mongo_client


async def close_mongo() -> None:
    """Close MongoDB client connections."""
    global _mongo_client
    if _mongo_client is not None:
        _mongo_client.close()
        _mongo_client = None


def get_mongo_db() -> AsyncIOMotorDatabase:
    """Return configured MongoDB database handle."""
    settings = get_settings()
    return init_mongo()[settings.MONGODB_DB_NAME]


async def ping_mongo() -> bool:
    """Check MongoDB connectivity without exposing URI or credentials."""
    try:
        client = init_mongo()
        await client.admin.command("ping")
        return True
    except Exception:
        return False


def _sanitize_for_mongo(value: Any) -> Any:
    """Strip '$' operator keys and dotted field names to block NoSQL injection."""
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for key, item in value.items():
            key_str = str(key)
            if key_str.startswith("$"):
                continue
            safe_key = key_str.replace(".", "_")
            cleaned[safe_key] = _sanitize_for_mongo(item)
        return cleaned
    if isinstance(value, list):
        return [_sanitize_for_mongo(item) for item in value]
    return value


class MongoAuditRepository:
    """Typed, injection-safe MongoDB audit and timeline writers."""

    @staticmethod
    async def log_payment_event(
        *,
        event_name: str,
        gateway: str,
        student_id: str,
        property_id: str,
        ledger_entry_id: str,
        amount_inr: str,
        status: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        try:
            db = get_mongo_db()
            doc = {
                "event_name": event_name,
                "gateway": gateway,
                "student_id": student_id,
                "property_id": property_id,
                "ledger_entry_id": ledger_entry_id,
                "amount_inr": amount_inr,
                "status": status,
                "metadata": _sanitize_for_mongo(metadata or {}),
                "recorded_at": datetime.now(UTC),
            }
            await db["payment_audit_logs"].insert_one(doc)
        except Exception:
            logger.warning("MongoDB payment audit log write failed for event=%s", event_name)

    @staticmethod
    async def archive_webhook_event(
        *,
        provider: str,
        gateway_event_id: str,
        event_type: str,
        signature_valid: bool,
        outcome: str,
        payload: dict[str, Any],
    ) -> None:
        try:
            db = get_mongo_db()
            doc = {
                "provider": provider,
                "gateway_event_id": gateway_event_id,
                "event_type": event_type,
                "signature_valid": signature_valid,
                "outcome": outcome,
                "payload": _sanitize_for_mongo(payload),
                "received_at": datetime.now(UTC),
            }
            await db["webhook_audit_archive"].insert_one(doc)
        except Exception:
            logger.warning("MongoDB webhook archive write failed for event_id=%s", gateway_event_id)

    @staticmethod
    async def log_ai_query(
        *,
        owner_id: str,
        question: str,
        queries_executed: list[str],
        answer: str,
        grounded_data: dict[str, Any],
    ) -> None:
        try:
            db = get_mongo_db()
            doc = {
                "owner_id": owner_id,
                "question": question,
                "queries_executed": list(queries_executed),
                "answer": answer,
                "grounded_data": _sanitize_for_mongo(grounded_data),
                "created_at": datetime.now(UTC),
            }
            await db["ai_query_audit"].insert_one(doc)
        except Exception:
            logger.warning("MongoDB AI query log write failed for owner_id=%s", owner_id)

    @staticmethod
    async def append_complaint_timeline(
        *,
        complaint_id: str,
        property_id: str,
        actor_id: str,
        actor_role: str,
        action: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        try:
            db = get_mongo_db()
            doc = {
                "complaint_id": complaint_id,
                "property_id": property_id,
                "actor_id": actor_id,
                "actor_role": actor_role,
                "action": action,
                "details": _sanitize_for_mongo(details or {}),
                "occurred_at": datetime.now(UTC),
            }
            await db["complaint_timelines"].insert_one(doc)
        except Exception:
            logger.warning("MongoDB complaint timeline write failed for complaint_id=%s", complaint_id)

    @staticmethod
    async def get_complaint_timeline(complaint_id: str, limit: int = 50) -> list[dict[str, Any]]:
        try:
            db = get_mongo_db()
            cursor = (
                db["complaint_timelines"]
                .find({"complaint_id": str(complaint_id)}, {"_id": 0})
                .sort("occurred_at", 1)
                .limit(min(limit, 100))
            )
            return await cursor.to_list(length=min(limit, 100))
        except Exception:
            return []

    @staticmethod
    async def log_security_event(
        *,
        event_type: str,
        severity: str = "info",
        actor_id: str | None = None,
        actor_role: str | None = None,
        ip_address: str | None = None,
        path: str | None = None,
        outcome: str = "recorded",
        details: dict[str, Any] | None = None,
    ) -> None:
        doc = {
            "event_type": event_type,
            "severity": severity,
            "actor_id": actor_id,
            "actor_role": actor_role,
            "ip_address": ip_address,
            "path": path,
            "outcome": outcome,
            "details": _sanitize_for_mongo(details or {}),
            "recorded_at": datetime.now(UTC),
        }
        _audit_fallback_buffer.appendleft(doc)
        try:
            db = get_mongo_db()
            await db["security_audit_logs"].insert_one(dict(doc))
        except Exception:
            logger.debug("MongoDB security audit write fell back to local ring buffer")

    @staticmethod
    async def list_security_events(limit: int = 50) -> list[dict[str, Any]]:
        safe_limit = min(max(1, limit), 200)
        try:
            db = get_mongo_db()
            cursor = (
                db["security_audit_logs"]
                .find({}, {"_id": 0})
                .sort("recorded_at", -1)
                .limit(safe_limit)
            )
            rows = await cursor.to_list(length=safe_limit)
            if rows:
                return rows
        except Exception:
            logger.debug("MongoDB audit read skipped; using local fallback ring buffer")
        return list(_audit_fallback_buffer)[:safe_limit]
