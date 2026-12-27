"""Abstract PaymentGatewayAdapter interface for Razorpay, Stripe, and UPI adapters."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Any


class PaymentGatewayError(Exception):
    """Raised on payment gateway configuration, transport, or signature failures."""


@dataclass(frozen=True, slots=True)
class GatewayOrderResult:
    """Normalized server-created gateway order."""

    gateway: str
    gateway_order_id: str
    amount: Decimal
    amount_paise: int
    currency: str
    public_key_id: str
    status: str


@dataclass(frozen=True, slots=True)
class ParsedWebhookEvent:
    """Normalized payment webhook payload."""

    provider: str
    event_id: str
    event_type: str
    gateway_order_id: str | None
    gateway_payment_id: str | None
    amount_paise: int | None
    payment_status: str | None


def decimal_inr_to_paise(amount: Decimal) -> int:
    """Convert INR Decimal accurately to integer paise."""
    scaled = (amount * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(scaled)


class PaymentGatewayAdapter(ABC):
    """Interface all payment gateway adapters must implement."""

    provider_name: str

    @abstractmethod
    async def create_order(
        self,
        *,
        amount: Decimal,
        currency: str,
        receipt_ref: str,
        notes: dict[str, str],
    ) -> GatewayOrderResult:
        """Create a payment order server-side with exact server-verified amount."""

    @abstractmethod
    def verify_payment_signature(
        self,
        *,
        gateway_order_id: str,
        gateway_payment_id: str,
        signature: str,
    ) -> bool:
        """Verify client checkout callback signature in constant time."""

    @abstractmethod
    def verify_webhook_signature(self, *, raw_body: bytes, signature: str) -> bool:
        """Verify raw webhook payload signature in constant time."""

    @abstractmethod
    def parse_webhook_event(
        self,
        *,
        payload: dict[str, Any],
        headers: dict[str, str],
    ) -> ParsedWebhookEvent:
        """Extract normalized order/payment fields from verified webhook payload."""
