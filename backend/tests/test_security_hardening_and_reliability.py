"""Tests for WAF, DDoS shield, SSRF/egress, AES-256-GCM encryption, single-device sessions,
anti-enumeration login, admin access gateway, customer quotas, singleflight cache, and priority jobs.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from starlette.requests import Request

from app.core.ddos import check_ddos_shield, resolve_client_ip
from app.core.dependencies import require_admin_gateway
from app.core.egress import OutboundEgressError, assert_egress_allowed
from app.core.encryption import (
    blind_index_hmac,
    decrypt_sensitive,
    encrypt_sensitive,
)
from app.core.firewall import inspect_text_for_attacks
from app.core.mongo import MongoAuditRepository
from app.core.quotas import enforce_ai_daily_quota, enforce_owner_inventory_quota
from app.core.redis_client import cache_get_or_set_singleflight
from app.core.security import create_access_token, hash_password
from app.core.ssrf import SSRFBlockedError, validate_external_url
from app.jobs.priority_queue import (
    JobPriority,
    drain_priority_jobs,
    enqueue_priority_job,
    register_job_handler,
)
from app.main import create_app
from app.schemas.auth import DeleteAccountRequest, LoginRequest
from app.services.auth_service import AuthService


class _FakeRedis:
    """Minimal in-memory async Redis stub for unit testing DDoS, singleflight & priority queues."""

    def __init__(self) -> None:
        self.kv: dict[str, str] = {}
        self.zsets: dict[str, dict[str, float]] = {}
        self.lists: dict[str, list[str]] = {}

    async def get(self, key: str):
        return self.kv.get(key)

    async def set(self, key: str, value: str, nx: bool = False, px: int | None = None, ex: int | None = None):
        if nx and key in self.kv:
            return False
        self.kv[key] = value
        return True

    async def exists(self, key: str) -> int:
        return 1 if key in self.kv else 0

    async def incr(self, key: str) -> int:
        nxt = int(self.kv.get(key, "0")) + 1
        self.kv[key] = str(nxt)
        return nxt

    async def expire(self, key: str, _seconds: int) -> bool:
        return key in self.kv

    async def eval(self, _script: str, _numkeys: int, key: str, *args: str):
        if key.startswith("lock:"):
            if self.kv.get(key) == args[0]:
                del self.kv[key]
                return 1
            return 0
        # Sliding-window script: args = (now, window_ms, limit, member)
        limit = int(args[2])
        member = args[3]
        bucket = self.zsets.setdefault(key, {})
        if len(bucket) >= limit:
            return 0
        bucket[member] = float(args[0])
        return 1

    async def zadd(self, key: str, mapping: dict[str, float]) -> int:
        bucket = self.zsets.setdefault(key, {})
        bucket.update(mapping)
        return len(mapping)

    async def zpopmin(self, key: str, count: int = 1):
        bucket = self.zsets.get(key, {})
        if not bucket:
            return []
        ordered = sorted(bucket.items(), key=lambda kv: kv[1])[:count]
        for member, _ in ordered:
            del bucket[member]
        return ordered

    async def zrange(self, key: str, start: int, end: int):
        ordered = sorted(self.zsets.get(key, {}).items(), key=lambda kv: kv[1])
        return [m for m, _ in ordered[start : end + 1]]

    async def lpush(self, key: str, val: str) -> int:
        lst = self.lists.setdefault(key, [])
        lst.insert(0, val)
        return len(lst)

    async def ltrim(self, key: str, start: int, end: int) -> None:
        if key in self.lists:
            self.lists[key] = self.lists[key][start : end + 1]

    async def llen(self, key: str) -> int:
        return len(self.lists.get(key, []))


@pytest.mark.asyncio
async def test_waf_blocks_sqli_xss_traversal_and_scanners(client: AsyncClient) -> None:
    assert inspect_text_for_attacks("1' UNION SELECT password FROM users--") == "SQLI"
    assert inspect_text_for_attacks("<script>alert(1)</script>") == "XSS"
    assert inspect_text_for_attacks("../../etc/passwd") == "PATH_TRAVERSAL"

    resp_sqli = await client.get("/api/auth/config?q=' OR 1=1")
    assert resp_sqli.status_code == 403
    assert resp_sqli.json()["error_code"] == "WAF_BLOCKED"

    resp_scanner = await client.get(
        "/api/auth/config",
        headers={"User-Agent": "sqlmap/1.7"},
    )
    assert resp_scanner.status_code == 403
    assert resp_scanner.json()["error_code"] == "WAF_BLOCKED"

    resp_ok = await client.get("/api/auth/config")
    assert resp_ok.status_code == 200
    assert "x-served-by-region" in resp_ok.headers
    assert "x-request-id" in resp_ok.headers


@pytest.mark.asyncio
async def test_ddos_trusted_proxy_and_auto_ban(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_redis = _FakeRedis()
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("DDOS_PROTECTION_ENABLED", "true")
    monkeypatch.setenv("DDOS_GLOBAL_RPM", "20")
    monkeypatch.setenv("DDOS_STRIKE_THRESHOLD", "2")
    monkeypatch.setenv("TRUSTED_PROXY_IPS", "127.0.0.1")
    from app.core.config import get_settings

    get_settings.cache_clear()

    scope_untrusted = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [(b"x-forwarded-for", b"1.2.3.4")],
        "client": ("198.51.100.9", 50000),
    }
    assert resolve_client_ip(Request(scope_untrusted)) == "198.51.100.9"

    scope_trusted = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [(b"x-forwarded-for", b"203.0.113.45")],
        "client": ("127.0.0.1", 50000),
    }
    assert resolve_client_ip(Request(scope_trusted)) == "203.0.113.45"

    with patch("app.core.ddos.get_redis", return_value=fake_redis):
        for _ in range(20):
            ok, reason = await check_ddos_shield("203.0.113.45")
            assert ok is True and reason is None
        ok1, reason1 = await check_ddos_shield("203.0.113.45")
        assert ok1 is False and reason1 == "DDOS_RATE_LIMIT"
        ok2, _ = await check_ddos_shield("203.0.113.45")
        assert ok2 is False
        ok3, reason3 = await check_ddos_shield("203.0.113.45")
        assert ok3 is False and reason3 == "DDOS_IP_BANNED"


def test_ssrf_and_egress_allowlist_block_private_metadata_and_rogue_hosts() -> None:
    for bad_url in (
        "http://169.254.169.254/latest/meta-data/",
        "https://127.0.0.1/admin",
        "https://localhost:8000/api",
        "https://10.0.0.5/secret",
        "https://metadata.google.internal/computeMetadata/v1/",
        "file:///etc/passwd",
        "https://user:pass@api.razorpay.com/v1/orders",
    ):
        with pytest.raises(SSRFBlockedError):
            validate_external_url(bad_url, require_https=False, resolve_dns=False)

    with pytest.raises(OutboundEgressError):
        assert_egress_allowed("https://attacker.example.com/exfil", resolve_dns=False)

    with patch(
        "app.core.ssrf.socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("52.66.120.10", 443))],
    ):
        safe = assert_egress_allowed("https://api.razorpay.com/v1/orders", resolve_dns=True)
        assert safe == "https://api.razorpay.com/v1/orders"


def test_aes_256_gcm_field_encryption_and_blind_index() -> None:
    ct1 = encrypt_sensitive("owner@okicici")
    ct2 = encrypt_sensitive("owner@okicici")
    assert ct1 is not None and ct2 is not None
    assert ct1.startswith("enc:v1:")
    assert ct1 != ct2  # Random 96-bit nonce per encryption
    assert decrypt_sensitive(ct1) == "owner@okicici"
    assert decrypt_sensitive("legacy_plaintext@upi") == "legacy_plaintext@upi"
    assert blind_index_hmac("Owner@okicici") == blind_index_hmac("owner@okicici")


@pytest.mark.asyncio
async def test_anti_enumeration_login_and_single_device_session() -> None:
    # Wrong password, missing user, inactive user, pending minor must return identical 401 message
    fake_db = AsyncMock()
    missing_res = MagicMock()
    missing_res.scalar_one_or_none.return_value = None
    fake_db.execute.return_value = missing_res

    with pytest.raises(HTTPException) as exc_missing:
        await AuthService.login(
            fake_db, LoginRequest(email="nobody@example.com", password="WrongPassword1!")
        )

    pending_user = SimpleNamespace(
        id=uuid.uuid4(),
        email="minor@example.com",
        password_hash=hash_password("StrongPass1!"),
        role="student",
        is_active=False,
        consent_status="pending_parent_consent",
    )
    pending_res = MagicMock()
    pending_res.scalar_one_or_none.return_value = pending_user
    fake_db.execute.return_value = pending_res

    with pytest.raises(HTTPException) as exc_pending:
        await AuthService.login(
            fake_db, LoginRequest(email="minor@example.com", password="StrongPass1!")
        )

    assert exc_missing.value.status_code == 401
    assert exc_pending.value.status_code == 401
    assert exc_missing.value.detail == exc_pending.value.detail

    # Single-device session check: an access token carrying an older sid must fail with 401
    uid = uuid.uuid4()
    old_sid = str(uuid.uuid4())
    new_sid = str(uuid.uuid4())
    old_token, _, _ = create_access_token(str(uid), "owner", session_id=old_sid)

    app = create_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as ac:
        with (
            patch("app.core.dependencies.is_jti_revoked", AsyncMock(return_value=False)),
            patch("app.core.dependencies.is_session_revoked", AsyncMock(return_value=False)),
            patch("app.core.dependencies.get_active_user_session", AsyncMock(return_value=new_sid)),
        ):
            resp = await ac.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {old_token}"},
            )
            assert resp.status_code == 401
            assert "another device" in resp.json()["detail"].lower()


@pytest.mark.asyncio
async def test_admin_access_gateway_blocks_unauthorized_ip_or_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_ALLOWED_CIDRS", "10.10.0.0/16")
    monkeypatch.setenv("ADMIN_GATEWAY_SECRET", "super_secret_admin_gateway_token_123")
    monkeypatch.setenv("ADMIN_REQUIRE_MTLS", "false")
    monkeypatch.setenv("ADMIN_GATEWAY_STEALTH_404", "true")
    from app.core.config import get_settings

    get_settings.cache_clear()

    bad_ip_req = Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/api/admin/overview",
            "headers": [(b"x-admin-gateway-token", b"super_secret_admin_gateway_token_123")],
            "client": ("203.0.113.5", 443),
        }
    )
    with pytest.raises(HTTPException) as exc_ip:
        await require_admin_gateway(bad_ip_req)
    assert exc_ip.value.status_code == 404

    ok_req = Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/api/admin/overview",
            "headers": [(b"x-admin-gateway-token", b"super_secret_admin_gateway_token_123")],
            "client": ("10.10.1.25", 443),
        }
    )
    await require_admin_gateway(ok_req)


@pytest.mark.asyncio
async def test_per_customer_quotas_enforced(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_redis = _FakeRedis()
    monkeypatch.setenv("AI_DAILY_QUOTA_PER_OWNER", "2")
    monkeypatch.setenv("MAX_PROPERTIES_PER_OWNER", "1")
    from app.core.config import get_settings

    get_settings.cache_clear()
    oid = uuid.uuid4()

    with patch("app.core.quotas.get_redis", return_value=fake_redis):
        assert await enforce_ai_daily_quota(oid) == 1
        assert await enforce_ai_daily_quota(oid) == 0
        with pytest.raises(HTTPException) as exc_ai:
            await enforce_ai_daily_quota(oid)
        assert exc_ai.value.status_code == 429

    fake_db = AsyncMock()
    count_res = MagicMock()
    count_res.scalar_one.return_value = 1
    fake_db.execute.return_value = count_res
    with pytest.raises(HTTPException) as exc_prop:
        await enforce_owner_inventory_quota(fake_db, oid, add_properties=1)
    assert exc_prop.value.status_code == 403


@pytest.mark.asyncio
async def test_singleflight_cache_prevents_stampede() -> None:
    fake_redis = _FakeRedis()
    calls = 0

    async def slow_loader():
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.03)
        return {"kpis": {"total": 42}}

    with patch("app.core.redis_client.get_redis", return_value=fake_redis):
        results = await asyncio.gather(
            *[
                cache_get_or_set_singleflight("stampede:test:key", slow_loader)
                for _ in range(15)
            ]
        )

    assert calls == 1
    assert all(r == {"kpis": {"total": 42}} for r in results)
    assert json.loads(fake_redis.kv["stampede:test:key"]) == {"kpis": {"total": 42}}


@pytest.mark.asyncio
async def test_priority_job_queue_drains_critical_before_high_before_low() -> None:
    fake_redis = _FakeRedis()
    execution_order: list[str] = []

    async def record_handler(payload: dict[str, object]) -> None:
        execution_order.append(str(payload["label"]))

    register_job_handler("test_order", record_handler)

    with patch("app.jobs.priority_queue.get_redis", return_value=fake_redis):
        await enqueue_priority_job("test_order", priority=JobPriority.P2_LOW, payload={"label": "low_report"})
        await enqueue_priority_job("test_order", priority=JobPriority.P1_HIGH, payload={"label": "high_rent"})
        await enqueue_priority_job("test_order", priority=JobPriority.P0_CRITICAL, payload={"label": "critical_webhook"})
        processed = await drain_priority_jobs(max_jobs=10)

    assert processed == 3
    assert execution_order == ["critical_webhook", "high_rent", "low_report"]


@pytest.mark.asyncio
async def test_security_audit_log_records_and_lists_events() -> None:
    await MongoAuditRepository.log_security_event(
        event_type="test_audit_marker",
        severity="high",
        ip_address="203.0.*.*",
        path="/api/admin/overview",
        outcome="blocked",
    )
    with patch("app.core.mongo.get_mongo_db", side_effect=RuntimeError("offline")):
        items = await MongoAuditRepository.list_security_events(limit=10)
    assert any(item["event_type"] == "test_audit_marker" for item in items)


@pytest.mark.asyncio
async def test_delete_account_blocks_active_stay_and_erases_pii_when_clear() -> None:
    uid = uuid.uuid4()
    student = SimpleNamespace(
        id=uid,
        role="student",
        auth_provider="google",
        password_hash=None,
        full_name="Real Name",
        email="student@gmail.com",
        phone="+919999998888",
        google_sub="sub_123",
        date_of_birth="2002-01-01",
        email_verified=True,
        is_active=True,
    )

    active_stay_res = MagicMock()
    active_stay_res.scalar_one_or_none.return_value = uuid.uuid4()
    db_busy = AsyncMock()
    db_busy.execute.return_value = active_stay_res

    with pytest.raises(HTTPException) as exc_stay:
        await AuthService.delete_account(
            db_busy, user=student, payload=DeleteAccountRequest(confirm_text="DELETE")
        )
    assert exc_stay.value.status_code == 409

    # Clear path: no active stays, no unpaid dues -> erases PII & marks inactive
    clear_res = MagicMock()
    clear_res.scalar_one_or_none.return_value = None
    clear_res.scalars.return_value.all.return_value = []
    db_clear = AsyncMock()
    db_clear.execute.return_value = clear_res

    with patch("app.services.auth_service.set_active_user_session", AsyncMock()):
        res = await AuthService.delete_account(
            db_clear, user=student, payload=DeleteAccountRequest(confirm_text="DELETE")
        )

    assert res.deleted is True
    assert student.is_active is False
    assert student.full_name == "Deleted User"
    assert student.google_sub is None
    assert "deleted.pgpilot.local" in student.email
