"""Registry for modular payment gateway adapters."""

from __future__ import annotations

from app.core.config import get_settings
from app.payments.base import PaymentGatewayAdapter, PaymentGatewayError
from app.payments.razorpay_adapter import RazorpayAdapter
from app.payments.sandbox_adapter import SandboxPaymentAdapter

_RAZORPAY = RazorpayAdapter()
_SANDBOX = SandboxPaymentAdapter()


def is_razorpay_configured() -> bool:
    """Return True when real (non-placeholder) Razorpay API credentials are configured."""
    settings = get_settings()
    key_id = settings.RAZORPAY_KEY_ID.strip()
    key_secret = (
        settings.RAZORPAY_KEY_SECRET.get_secret_value().strip()
        if settings.RAZORPAY_KEY_SECRET is not None
        else ""
    )
    return bool(
        key_id
        and key_secret
        and "CHANGE_ME" not in key_id
        and "CHANGE_ME" not in key_secret
    )


def get_payment_adapter(provider: str) -> PaymentGatewayAdapter:
    """Return configured adapter instance by provider slug."""
    slug = provider.lower().strip()
    if slug == "razorpay":
        return _RAZORPAY
    if slug == "sandbox":
        if get_settings().APP_ENV not in ("development", "test"):
            raise PaymentGatewayError("Sandbox payment provider is disabled in production")
        return _SANDBOX
    raise PaymentGatewayError(f"Unsupported payment provider: {provider}")
