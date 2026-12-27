"""Shared pytest fixtures with isolated test credentials and AsyncClient."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

# Configure isolated test environment before importing app modules
os.environ["APP_ENV"] = "test"
os.environ["DEBUG"] = "false"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["MTLS_ENABLED"] = "false"
os.environ["MTLS_CA_CERT_PATH"] = ""
os.environ["MTLS_CLIENT_CERT_PATH"] = ""
os.environ["MTLS_CLIENT_KEY_PATH"] = ""
os.environ["MTLS_REQUIRE_INTERNAL_CERT"] = "false"
os.environ["ADMIN_ALLOWED_CIDRS"] = ""
os.environ["ADMIN_GATEWAY_SECRET"] = ""
os.environ["ADMIN_REQUIRE_MTLS"] = "false"
os.environ["ADMIN_GATEWAY_STEALTH_404"] = "false"
os.environ["TRUSTED_HOSTS"] = "localhost,127.0.0.1"
os.environ["DATABASE_URL"] = "postgresql+asyncpg://test_user:test_pass@localhost:5432/test_db"
os.environ["REDIS_URL"] = "redis://localhost:6379/0"
os.environ["MONGODB_URI"] = "mongodb://localhost:27017"
os.environ["ELASTICSEARCH_PASSWORD"] = "test_elastic_password"
os.environ["JWT_SECRET_KEY"] = "test_only_jwt_secret_key_that_is_at_least_64_chars_long_1234567890"
os.environ["RAZORPAY_KEY_ID"] = "rzp_test_unit_key_id"
os.environ["RAZORPAY_KEY_SECRET"] = "test_razorpay_key_secret_value"
os.environ["RAZORPAY_WEBHOOK_SECRET"] = "test_razorpay_webhook_secret_value"
os.environ["GEMINI_API_KEY"] = "test_gemini_placeholder_disabled"

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_settings_cache() -> None:
    get_settings.cache_clear()


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    """Async HTTPX client bound directly to the FastAPI ASGI app."""
    test_app = create_app()
    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client
