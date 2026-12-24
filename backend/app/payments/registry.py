"""Registry for modular payment gateway adapters."""

from __future__ import annotations

from app.payments.base import PaymentGatewayAdapter, PaymentGatewayError
from app.payments.razorpay_adapter import RazorpayAdapter

_ADAPTERS: dict[str, PaymentGatewayAdapter] = {
    "razorpay": RazorpayAdapter(),
}


def get_payment_adapter(provider: str) -> PaymentGatewayAdapter:
    """Return configured adapter instance by provider slug."""
    adapter = _ADAPTERS.get(provider.lower().strip())
    if adapter is None:
        raise PaymentGatewayError(f"Unsupported payment provider: {provider}")
    return adapter
