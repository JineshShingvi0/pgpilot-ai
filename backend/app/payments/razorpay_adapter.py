"""Razorpay Test/Live Mode payment gateway adapter with strict HMAC verification."""

from __future__ import annotations

import hashlib
import logging
from decimal import Decimal
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.egress import OutboundEgressError, assert_egress_allowed, create_safe_egress_client
from app.core.security import verify_hmac_sha256
from app.core.ssrf import SSRFBlockedError
from app.payments.base import (
    GatewayOrderResult,
    ParsedWebhookEvent,
    PaymentGatewayAdapter,
    PaymentGatewayError,
    decimal_inr_to_paise,
)

logger = logging.getLogger(__name__)


class RazorpayAdapter(PaymentGatewayAdapter):
    """Razorpay REST Orders API + HMAC-SHA256 verification adapter."""

    provider_name = "razorpay"

    def _get_key_credentials(self) -> tuple[str, str]:
        settings = get_settings()
        key_id = settings.RAZORPAY_KEY_ID.strip()
        key_secret = (
            settings.RAZORPAY_KEY_SECRET.get_secret_value().strip()
            if settings.RAZORPAY_KEY_SECRET is not None
            else ""
        )
        if not key_id or not key_secret or "CHANGE_ME" in key_id or "CHANGE_ME" in key_secret:
            raise PaymentGatewayError("Razorpay API credentials are not configured")
        return key_id, key_secret

    def _get_webhook_secret(self) -> str:
        settings = get_settings()
        secret = (
            settings.RAZORPAY_WEBHOOK_SECRET.get_secret_value().strip()
            if settings.RAZORPAY_WEBHOOK_SECRET is not None
            else ""
        )
        if not secret or "CHANGE_ME" in secret:
            raise PaymentGatewayError("Razorpay webhook secret is not configured")
        return secret

    async def create_order(
        self,
        *,
        amount: Decimal,
        currency: str,
        receipt_ref: str,
        notes: dict[str, str],
    ) -> GatewayOrderResult:
        settings = get_settings()
        key_id, key_secret = self._get_key_credentials()
        amount_paise = decimal_inr_to_paise(amount)
        if amount_paise <= 0:
            raise PaymentGatewayError("Order amount must be greater than zero")

        payload = {
            "amount": amount_paise,
            "currency": currency.upper(),
            "receipt": receipt_ref[:40],
            "notes": notes,
        }

        target_url = f"{settings.RAZORPAY_API_BASE_URL}/orders"
        try:
            assert_egress_allowed(target_url, resolve_dns=True)
        except (OutboundEgressError, SSRFBlockedError) as exc:
            logger.error("Blocked Razorpay order egress request: %s", type(exc).__name__)
            raise PaymentGatewayError("Payment gateway endpoint blocked by security policy") from exc

        try:
            async with create_safe_egress_client(timeout=10.0) as client:
                response = await client.post(
                    target_url,
                    auth=(key_id, key_secret),
                    json=payload,
                )
        except httpx.HTTPError as exc:
            logger.error("Razorpay order creation transport error: %s", type(exc).__name__)
            raise PaymentGatewayError("Unable to reach payment gateway") from exc

        if response.status_code not in (200, 201):
            logger.error("Razorpay order creation rejected with status=%s", response.status_code)
            raise PaymentGatewayError("Payment gateway rejected order creation")

        data = response.json()
        order_id = data.get("id")
        if not order_id:
            raise PaymentGatewayError("Malformed response from payment gateway")

        return GatewayOrderResult(
            gateway=self.provider_name,
            gateway_order_id=str(order_id),
            amount=amount,
            amount_paise=int(data.get("amount", amount_paise)),
            currency=str(data.get("currency", currency.upper())),
            public_key_id=key_id,
            status=str(data.get("status", "created")),
        )

    def verify_payment_signature(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        signature: str,
    ) -> bool:
        _, key_secret = self._get_key_credentials()
        message = f"{gateway_order_id}|{gateway_payment_id}".encode()
        return verify_hmac_sha256(message, signature, key_secret)

    def verify_webhook_signature(self, *, raw_body: bytes, signature: str) -> bool:
        webhook_secret = self._get_webhook_secret()
        return verify_hmac_sha256(raw_body, signature, webhook_secret)

    def parse_webhook_event(
        self,
        *,
        payload: dict[str, Any],
        headers: dict[str, str],
    ) -> ParsedWebhookEvent:
        event_type = str(payload.get("event", "unknown"))
        payment_entity = (
            payload.get("payload", {})
            .get("payment", {})
            .get("entity", {})
        )
        gateway_payment_id = payment_entity.get("id")
        gateway_order_id = payment_entity.get("order_id")
        amount_paise = payment_entity.get("amount")
        payment_status = payment_entity.get("status")

        lower_headers = {k.lower(): v for k, v in headers.items()}
        event_id = lower_headers.get("x-razorpay-event-id")
        if not event_id:
            digest_src = f"{event_type}:{gateway_order_id}:{gateway_payment_id}".encode()
            event_id = f"rzp_evt_{hashlib.sha256(digest_src).hexdigest()[:24]}"

        return ParsedWebhookEvent(
            provider=self.provider_name,
            event_id=str(event_id),
            event_type=event_type,
            gateway_order_id=str(gateway_order_id) if gateway_order_id else None,
            gateway_payment_id=str(gateway_payment_id) if gateway_payment_id else None,
            amount_paise=int(amount_paise) if amount_paise is not None else None,
            payment_status=str(payment_status) if payment_status else None,
        )
