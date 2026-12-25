"""Development-only sandbox payment gateway adapter (strictly disabled in production)."""

from __future__ import annotations

import hashlib
import hmac
from decimal import Decimal
from typing import Any
from uuid import uuid4

from app.core.config import get_settings
from app.core.security import verify_hmac_sha256
from app.payments.base import (
    GatewayOrderResult,
    ParsedWebhookEvent,
    PaymentGatewayAdapter,
    PaymentGatewayError,
    decimal_inr_to_paise,
)


class SandboxPaymentAdapter(PaymentGatewayAdapter):
    """Built-in test payment adapter strictly gated to development/test environments."""

    provider_name = "sandbox"

    @staticmethod
    def _ensure_dev_env() -> None:
        settings = get_settings()
        if settings.APP_ENV not in ("development", "test"):
            raise PaymentGatewayError("Sandbox payment checkout is disabled outside development")

    @staticmethod
    def _signing_secret() -> str:
        SandboxPaymentAdapter._ensure_dev_env()
        jwt_secret = get_settings().JWT_SECRET_KEY.get_secret_value()
        return hashlib.sha256(f"{jwt_secret}:pgpilot-sandbox-dev-only".encode()).hexdigest()

    async def create_order(
        self,
        *,
        amount: Decimal,
        currency: str,
        receipt_ref: str,
        notes: dict[str, str],
    ) -> GatewayOrderResult:
        self._ensure_dev_env()
        amount_paise = decimal_inr_to_paise(amount)
        if amount_paise <= 0:
            raise PaymentGatewayError("Order amount must be greater than zero")

        _ = receipt_ref, notes
        return GatewayOrderResult(
            gateway=self.provider_name,
            gateway_order_id=f"sbx_ord_{uuid4().hex[:18]}",
            amount=amount,
            amount_paise=amount_paise,
            currency=currency.upper(),
            public_key_id="sandbox_dev_mode",
            status="created",
        )

    def sign_sandbox_payment(self, *, gateway_order_id: str, gateway_payment_id: str) -> str:
        secret = self._signing_secret()
        message = f"{gateway_order_id}|{gateway_payment_id}".encode()
        return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()

    def verify_payment_signature(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        signature: str,
    ) -> bool:
        secret = self._signing_secret()
        message = f"{gateway_order_id}|{gateway_payment_id}".encode()
        return verify_hmac_sha256(message, signature, secret)

    def verify_webhook_signature(self, *, raw_body: bytes, signature: str) -> bool:
        _ = raw_body, signature
        return False

    def parse_webhook_event(
        self,
        *,
        payload: dict[str, Any],
        headers: dict[str, str],
    ) -> ParsedWebhookEvent:
        _ = payload, headers
        raise PaymentGatewayError("Webhooks are not supported for sandbox checkout")
