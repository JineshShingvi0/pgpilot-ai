"""Payment gateway security, HMAC signature, webhook, rate limit, and OpenAPI tests."""

from __future__ import annotations

from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException, Request
from httpx import AsyncClient

from app.core.rate_limit import rate_limit
from app.core.security import compute_hmac_sha256_hex
from app.payments.base import decimal_inr_to_paise
from app.payments.razorpay_adapter import RazorpayAdapter


def test_decimal_inr_to_paise_precision() -> None:
    assert decimal_inr_to_paise(Decimal("12500.50")) == 1250050
    assert decimal_inr_to_paise(Decimal("19.99")) == 1999
    assert decimal_inr_to_paise(Decimal("0.01")) == 1


def test_razorpay_checkout_hmac_signature_verification() -> None:
    adapter = RazorpayAdapter()
    order_id = "order_PgPilotTest123"
    payment_id = "pay_PgPilotTest987"
    secret = "test_razorpay_key_secret_value"

    valid_sig = compute_hmac_sha256_hex(f"{order_id}|{payment_id}".encode(), secret)
    assert adapter.verify_payment_signature(
        gateway_order_id=order_id,
        gateway_payment_id=payment_id,
        signature=valid_sig,
    )

    # Tampered payment ID, order ID, or signature must fail
    assert not adapter.verify_payment_signature(
        gateway_order_id=order_id,
        gateway_payment_id="pay_tampered",
        signature=valid_sig,
    )
    assert not adapter.verify_payment_signature(
        gateway_order_id="order_tampered",
        gateway_payment_id=payment_id,
        signature=valid_sig,
    )
    assert not adapter.verify_payment_signature(
        gateway_order_id=order_id,
        gateway_payment_id=payment_id,
        signature="0" * 64,
    )


def test_razorpay_webhook_hmac_verification() -> None:
    adapter = RazorpayAdapter()
    raw_body = b'{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1","order_id":"order_1","amount":1200000}}}}'
    valid_sig = compute_hmac_sha256_hex(raw_body, "test_razorpay_webhook_secret_value")

    assert adapter.verify_webhook_signature(raw_body=raw_body, signature=valid_sig)
    # Single-byte body tampering must fail verification
    tampered_body = raw_body.replace(b"1200000", b"100")
    assert not adapter.verify_webhook_signature(raw_body=tampered_body, signature=valid_sig)
    assert not adapter.verify_webhook_signature(raw_body=raw_body, signature="invalid")


@pytest.mark.asyncio
async def test_webhook_endpoint_rejects_invalid_signature(client: AsyncClient) -> None:
    with patch("app.core.mongo.MongoAuditRepository.archive_webhook_event", new_callable=AsyncMock):
        resp = await client.post(
            "/api/payments/webhook/razorpay",
            content=b'{"event":"payment.captured"}',
            headers={
                "Content-Type": "application/json",
                "X-Razorpay-Signature": "deadbeef" * 8,
            },
        )
    assert resp.status_code == 401
    assert resp.headers.get("cache-control") == "no-store"


@pytest.mark.asyncio
async def test_rate_limiter_returns_429_when_exceeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    from app.core.config import get_settings

    get_settings.cache_clear()
    dep = rate_limit(bucket="auth", max_requests=10, window_seconds=60, scope="ip")

    fake_redis = AsyncMock()
    fake_redis.eval.return_value = 0

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/auth/login",
        "headers": [],
        "client": ("127.0.0.1", 12345),
    }
    req = Request(scope)

    with patch("app.core.rate_limit.get_redis", return_value=fake_redis):
        with pytest.raises(HTTPException) as exc_info:
            await dep(req)
        assert exc_info.value.status_code == 429
        assert exc_info.value.headers == {"Retry-After": "60"}


@pytest.mark.asyncio
async def test_health_and_openapi_docs(client: AsyncClient) -> None:
    with (
        patch("app.api.health.ping_postgres", new_callable=AsyncMock, return_value=True),
        patch("app.api.health.ping_redis", new_callable=AsyncMock, return_value=True),
        patch("app.api.health.ping_mongo", new_callable=AsyncMock, return_value=True),
        patch("app.api.health.ping_elasticsearch", new_callable=AsyncMock, return_value=True),
    ):
        health_resp = await client.get("/api/health")
    assert health_resp.status_code == 200
    body = health_resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"
    assert body["redis"] == "connected"
    assert body["mongodb"] == "connected"
    assert body["elasticsearch"] == "connected"

    openapi_resp = await client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    paths = openapi_resp.json()["paths"]
    assert "/api/health" in paths
    assert "/api/payments/orders" in paths
    assert "/api/payments/verify" in paths
    assert "/api/payments/webhook/{provider}" in paths
    assert "/api/ai/query" in paths

    docs_resp = await client.get("/docs")
    assert docs_resp.status_code == 200
