"""Security and monetization tests for Founder/Admin RBAC and commission calculation."""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.dependencies import is_user_platform_admin, require_admin
from app.main import app


def test_admin_allowlist_requires_verified_email_and_matching_config() -> None:
    fake_settings = SimpleNamespace(ADMIN_EMAILS=["founder@gmail.com"])
    with patch("app.core.dependencies.get_settings", return_value=fake_settings):
        verified_founder = SimpleNamespace(
            is_active=True,
            email="founder@gmail.com",
            role="owner",
            email_verified=True,
        )
        unverified_spoof = SimpleNamespace(
            is_active=True,
            email="founder@gmail.com",
            role="owner",
            email_verified=False,
        )
        other_user = SimpleNamespace(
            is_active=True,
            email="random@gmail.com",
            role="owner",
            email_verified=True,
        )
        inactive_founder = SimpleNamespace(
            is_active=False,
            email="founder@gmail.com",
            role="admin",
            email_verified=True,
        )
        assert is_user_platform_admin(verified_founder) is True
        assert is_user_platform_admin(unverified_spoof) is False
        assert is_user_platform_admin(other_user) is False
        assert is_user_platform_admin(inactive_founder) is False


async def test_require_admin_raises_403_for_non_admin() -> None:
    fake_settings = SimpleNamespace(ADMIN_EMAILS=["founder@gmail.com"])
    normal_owner = SimpleNamespace(
        id="00000000-0000-0000-0000-000000000001",
        is_active=True,
        email="other@gmail.com",
        role="owner",
        email_verified=True,
        created_at=datetime.now(UTC),
    )
    with patch("app.core.dependencies.get_settings", return_value=fake_settings):
        with pytest.raises(HTTPException) as exc:
            await require_admin(normal_owner)  # type: ignore[arg-type]
        assert exc.value.status_code == 403


async def test_admin_endpoints_reject_unauthenticated_requests() -> None:
    get_settings()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        res = await client.get("/api/admin/overview")
        assert res.status_code == 401
        res2 = await client.patch(
            "/api/admin/monetization",
            json={
                "rent_commission_percent": 2.5,
                "move_in_booking_fee": 499,
                "per_bed_saas_fee": 49,
            },
        )
        assert res2.status_code == 401


def test_admin_emails_parses_csv_and_empty_strings(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import Settings

    assert Settings._split_csv_list("") == []
    assert Settings._split_csv_list("a@gmail.com, b@gmail.com") == ["a@gmail.com", "b@gmail.com"]
    assert Settings._split_csv_list('["a@gmail.com"]') == ["a@gmail.com"]
    monkeypatch.setenv("ADMIN_EMAILS", "founder@gmail.com")
    get_settings.cache_clear()
    s = get_settings()
    assert s.ADMIN_EMAILS == ["founder@gmail.com"]
    get_settings.cache_clear()
