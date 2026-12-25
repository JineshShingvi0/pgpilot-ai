"""Tests for PG discovery formatting, request RBAC, and dev-only sandbox payment adapter."""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.main import app
from app.payments.base import PaymentGatewayError
from app.payments.registry import get_payment_adapter
from app.payments.sandbox_adapter import SandboxPaymentAdapter
from app.services.request_service import _people_allowed_for_room, format_rent_due_window


async def test_sandbox_adapter_order_and_hmac_verification() -> None:
    adapter = SandboxPaymentAdapter()
    order = await adapter.create_order(
        amount=Decimal("8500.00"),
        currency="INR",
        receipt_ref="led_test123",
        notes={},
    )
    assert order.gateway == "sandbox"
    assert order.gateway_order_id.startswith("sbx_ord_")
    assert order.amount_paise == 850000

    pay_id = "sbx_pay_upi_123456"
    sig = adapter.sign_sandbox_payment(
        gateway_order_id=order.gateway_order_id, gateway_payment_id=pay_id
    )
    assert adapter.verify_payment_signature(
        gateway_order_id=order.gateway_order_id,
        gateway_payment_id=pay_id,
        signature=sig,
    )
    assert not adapter.verify_payment_signature(
        gateway_order_id=order.gateway_order_id,
        gateway_payment_id=pay_id,
        signature="0" * len(sig),
    )


def test_sandbox_adapter_blocked_in_production() -> None:
    fake_prod = SimpleNamespace(APP_ENV="production")
    with patch("app.payments.registry.get_settings", return_value=fake_prod):
        with pytest.raises(PaymentGatewayError):
            get_payment_adapter("sandbox")


def test_discovery_formatting_helpers() -> None:
    assert format_rent_due_window(5) == "1st - 5th of every month"
    assert format_rent_due_window(1) == "1st of every month"
    assert format_rent_due_window(22) == "1st - 22nd of every month"

    room_double = SimpleNamespace(room_type="double", max_occupancy=2, beds=[1, 2])
    assert _people_allowed_for_room(room_double) == 2


async def test_discovery_and_payment_config_require_auth() -> None:
    get_settings()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        r1 = await client.get("/api/discover/pgs")
        assert r1.status_code == 401
        r2 = await client.get("/api/payments/config")
        assert r2.status_code == 401
        r3 = await client.post("/api/requests/00000000-0000-0000-0000-000000000000/respond", json={"status": "approved"})
        assert r3.status_code == 401
