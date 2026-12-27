"""Security, configuration, RBAC, NoSQL/ES isolation, and JWT hardening tests."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from unittest.mock import AsyncMock, patch

import jwt
import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from app.core.config import Settings
from app.core.dependencies import get_current_user
from app.core.elastic import search_owner_complaints, search_owner_properties
from app.core.mongo import _sanitize_for_mongo
from app.core.security import (
    SecurityError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_google_id_token,
    verify_password,
)
from app.main import create_app
from app.models.user import User


def _prod_base_kwargs() -> dict[str, object]:
    return {
        "APP_ENV": "production",
        "DEBUG": False,
        "ALLOWED_ORIGINS": ["https://app.pgpilot.ai"],
        "TRUSTED_HOSTS": ["api.pgpilot.ai"],
        "DATABASE_URL": "postgresql+asyncpg://real_u:real_p@db.internal:5432/pgpilot",
        "REDIS_URL": "redis://:real_redis_pw@redis.internal:6379/0",
        "MONGODB_URI": "mongodb://u:real_mongo_pw@mongo.internal:27017/?authSource=admin",
        "ELASTICSEARCH_PASSWORD": "real_elastic_password",
        "ELASTICSEARCH_VERIFY_CERTS": True,
        "JWT_SECRET_KEY": "A" * 64,
        "RAZORPAY_API_BASE_URL": "https://api.razorpay.com/v1",
    }


def test_production_rejects_placeholder_secrets_wildcard_cors_and_debug() -> None:
    bad_secret = _prod_base_kwargs()
    bad_secret["JWT_SECRET_KEY"] = "CHANGE_ME_TO_AT_LEAST_64_RANDOM_URLSAFE_CHARACTERS"
    with pytest.raises(ValidationError):
        Settings(**bad_secret)

    bad_cors = _prod_base_kwargs()
    bad_cors["ALLOWED_ORIGINS"] = ["*"]
    with pytest.raises(ValidationError):
        Settings(**bad_cors)

    bad_debug = _prod_base_kwargs()
    bad_debug["DEBUG"] = True
    with pytest.raises(ValidationError):
        Settings(**bad_debug)

    bad_alg = _prod_base_kwargs()
    bad_alg["JWT_ALGORITHM"] = "none"
    with pytest.raises(ValidationError):
        Settings(**bad_alg)


def test_secretstr_never_leaks_in_repr_or_str() -> None:
    settings = Settings(**_prod_base_kwargs())
    rendered = f"{settings!r} {settings!s}"
    assert "real_p" not in rendered
    assert "real_redis_pw" not in rendered
    assert "real_mongo_pw" not in rendered
    assert "real_elastic_password" not in rendered
    assert "A" * 64 not in rendered


def test_argon2_password_hashing_and_strength_policy() -> None:
    with pytest.raises(ValueError):
        hash_password("weak")
    with pytest.raises(ValueError):
        hash_password("alllowercase123")

    digest = hash_password("StrongPass123!")
    assert digest.startswith("$argon2")
    assert verify_password("StrongPass123!", digest) is True
    assert verify_password("WrongPass123!", digest) is False


def test_google_id_token_verification_security(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import get_settings

    # Unconfigured GOOGLE_CLIENT_ID must fail closed
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    get_settings.cache_clear()
    with pytest.raises(SecurityError):
        verify_google_id_token("dummy.jwt.token")

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "123456-test.apps.googleusercontent.com")
    get_settings.cache_clear()

    # Unverified Google email must be rejected
    with patch(
        "app.core.security.google_id_token.verify_oauth2_token",
        return_value={
            "iss": "https://accounts.google.com",
            "sub": "google_sub_1",
            "email": "fake@gmail.com",
            "email_verified": False,
        },
    ):
        with pytest.raises(SecurityError):
            verify_google_id_token("valid.signature.unverified")

    # Wrong issuer must be rejected
    with patch(
        "app.core.security.google_id_token.verify_oauth2_token",
        return_value={
            "iss": "https://evil.example.com",
            "sub": "google_sub_1",
            "email": "fake@gmail.com",
            "email_verified": True,
        },
    ):
        with pytest.raises(SecurityError):
            verify_google_id_token("valid.signature.bad_iss")

    # Verified Google token succeeds
    with patch(
        "app.core.security.google_id_token.verify_oauth2_token",
        return_value={
            "iss": "https://accounts.google.com",
            "sub": "google_sub_1",
            "email": "Verified.User@gmail.com",
            "name": "Verified User",
            "email_verified": True,
        },
    ):
        ident = verify_google_id_token("valid.signature.token")
        assert ident.sub == "google_sub_1"
        assert ident.email == "verified.user@gmail.com"
        assert ident.full_name == "Verified User"


@pytest.mark.asyncio
async def test_auth_config_endpoint_hides_secrets(client: AsyncClient) -> None:
    resp = await client.get("/api/auth/config")
    assert resp.status_code == 200
    data = resp.json()
    assert "google_enabled" in data
    assert "password_registration_enabled" in data
    assert "client_secret" not in str(data).lower()


def test_age_calculation_and_parental_gmail_validation() -> None:
    from datetime import date

    from fastapi import HTTPException

    from app.services.auth_service import _validate_age_and_parent, compute_age

    # Exact 18th birthday boundary check
    assert compute_age(date(2008, 12, 26), ref_date=date(2026, 12, 25)) == 17
    assert compute_age(date(2008, 12, 25), ref_date=date(2026, 12, 25)) == 18

    # Under 18 without parent_email must fail with 422
    with pytest.raises(HTTPException) as exc1:
        _validate_age_and_parent(date(2012, 5, 10), "minor@gmail.com", None)
    assert exc1.value.status_code == 422

    # Under 18 with non-Gmail parent email must fail with 422
    with pytest.raises(HTTPException) as exc2:
        _validate_age_and_parent(date(2012, 5, 10), "minor@gmail.com", "parent@yahoo.com")
    assert exc2.value.status_code == 422

    # Under 18 using own email as parent email must fail with 422
    with pytest.raises(HTTPException) as exc3:
        _validate_age_and_parent(date(2012, 5, 10), "minor@gmail.com", "minor@gmail.com")
    assert exc3.value.status_code == 422

    # Valid minor with distinct parent Gmail succeeds
    age, is_minor, p_email = _validate_age_and_parent(
        date(2012, 5, 10), "minor@gmail.com", "Parent.Guardian@Gmail.com"
    )
    assert age < 18
    assert is_minor is True
    assert p_email == "parent.guardian@gmail.com"


def test_parental_consent_approve_requires_matching_parent_gmail(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from types import SimpleNamespace

    from fastapi import HTTPException

    from app.schemas.auth import ParentConsentApproveRequest
    from app.services.auth_service import AuthService, _hash_consent_token

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "123456-test.apps.googleusercontent.com")
    from app.core.config import get_settings

    get_settings.cache_clear()

    raw_tok = "A" * 32
    consent_obj = SimpleNamespace(
        parent_email="parent@gmail.com",
        status="pending",
        expires_at=datetime(2099, 1, 1, tzinfo=UTC),
        parent_full_name=None,
        parent_google_sub=None,
        responded_at=None,
    )
    minor_obj = SimpleNamespace(
        full_name="Minor Student",
        consent_status="pending_parent_consent",
        age_verified=False,
        is_active=False,
    )

    class FakeResult:
        def first(self):
            return (consent_obj, minor_obj)

    fake_db = AsyncMock()
    fake_db.execute.return_value = FakeResult()

    import asyncio

    # Wrong parent Google email must be rejected (403)
    with patch(
        "app.core.security.google_id_token.verify_oauth2_token",
        return_value={
            "iss": "https://accounts.google.com",
            "sub": "other_sub",
            "email": "minor@gmail.com",
            "name": "Minor",
            "email_verified": True,
        },
    ):
        with pytest.raises(HTTPException) as exc_bad:
            asyncio.run(
                AuthService.approve_parent_consent(
                    fake_db,
                    ParentConsentApproveRequest(
                        token=raw_tok,
                        parent_full_name="Fake Parent",
                        agreed=True,
                        parent_google_id_token="B" * 32,
                    ),
                )
            )
        assert exc_bad.value.status_code == 403

    # Matching parent Gmail succeeds and activates minor account
    with patch(
        "app.core.security.google_id_token.verify_oauth2_token",
        return_value={
            "iss": "https://accounts.google.com",
            "sub": "parent_sub_1",
            "email": "parent@gmail.com",
            "name": "Parent Name",
            "email_verified": True,
        },
    ):
        res = asyncio.run(
            AuthService.approve_parent_consent(
                fake_db,
                ParentConsentApproveRequest(
                    token=raw_tok,
                    parent_full_name="Parent Name",
                    agreed=True,
                    parent_google_id_token="C" * 32,
                ),
            )
        )
        assert res.status == "approved"
        assert minor_obj.is_active is True
        assert minor_obj.age_verified is True
        assert _hash_consent_token(raw_tok) != raw_tok


def test_jwt_type_confusion_and_alg_none_rejected() -> None:
    uid = str(uuid.uuid4())
    access_tok, _, _ = create_access_token(uid, "owner")
    refresh_tok, _, _ = create_refresh_token(uid, "owner")

    decoded_access = decode_token(access_tok, expected_type="access")
    assert decoded_access.user_id == uid
    assert decoded_access.role == "owner"

    # Refresh token must be rejected where access token is expected
    with pytest.raises(SecurityError):
        decode_token(refresh_tok, expected_type="access")

    # Unsigned alg=none token must be rejected
    forged = jwt.encode(
        {
            "sub": uid,
            "role": "owner",
            "type": "access",
            "jti": str(uuid.uuid4()),
            "iat": 1700000000,
            "exp": 9999999999,
        },
        key="",
        algorithm="none",
    )
    with pytest.raises(SecurityError):
        decode_token(forged, expected_type="access")


def test_mongo_sanitizer_strips_nosql_operators() -> None:
    dirty = {
        "note": "ok",
        "$where": "sleep(5000)",
        "nested": {"$gt": "", "a.b": "dot", "safe": 1},
        "arr": [{"$ne": None, "ok": True}],
    }
    cleaned = _sanitize_for_mongo(dirty)
    assert "$where" not in cleaned
    assert "$gt" not in cleaned["nested"]
    assert "a_b" in cleaned["nested"]
    assert cleaned["nested"]["safe"] == 1
    assert "$ne" not in cleaned["arr"][0]
    assert cleaned["arr"][0]["ok"] is True


@pytest.mark.asyncio
async def test_elasticsearch_queries_strictly_filter_by_owner_id() -> None:
    owner_id = uuid.uuid4()
    mock_es = AsyncMock()
    mock_es.search.return_value = {"hits": {"hits": [{"_source": {"property_id": "p1"}}]}}

    with patch("app.core.elastic.get_es_client", return_value=mock_es):
        ids = await search_owner_properties(owner_id=owner_id, query="Koramangala")
        assert ids == ["p1"]
        prop_body = mock_es.search.call_args.kwargs["body"]
        assert {"term": {"owner_id": str(owner_id)}} in prop_body["query"]["bool"]["filter"]

        mock_es.search.return_value = {"hits": {"hits": [{"_source": {"complaint_id": "c1"}}]}}
        cids = await search_owner_complaints(owner_id=owner_id, query="plumbing")
        assert cids == ["c1"]
        cmp_body = mock_es.search.call_args.kwargs["body"]
        assert {"term": {"owner_id": str(owner_id)}} in cmp_body["query"]["bool"]["filter"]


@pytest.mark.asyncio
async def test_security_headers_and_unauthenticated_rejection(client: AsyncClient) -> None:
    for path in (
        "/api/auth/me",
        "/api/properties",
        "/api/analytics/portfolio",
        "/api/alerts",
        "/api/reports/weekly",
    ):
        resp = await client.get(path)
        assert resp.status_code == 401
        assert resp.headers["x-content-type-options"] == "nosniff"
        assert resp.headers["x-frame-options"] == "DENY"
        if path.startswith("/api/auth"):
            assert resp.headers.get("cache-control") == "no-store"


@pytest.mark.asyncio
async def test_student_role_cannot_access_owner_endpoints() -> None:
    student_user = User(
        id=uuid.uuid4(),
        full_name="Test Student",
        email="student@example.com",
        phone="+919999999999",
        password_hash="hashed",
        role="student",
        is_active=True,
        created_at=datetime.now(UTC),
        updated_at=datetime.now(UTC),
    )
    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: student_user

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as ac:
        for method, path, body in (
            ("GET", "/api/properties", None),
            ("GET", "/api/analytics/portfolio", None),
            ("POST", "/api/ai/query", {"question": "Show vacancies"}),
            ("GET", "/api/alerts", None),
            ("GET", "/api/reports/weekly", None),
        ):
            resp = await ac.request(method, path, json=body)
            assert resp.status_code == 403
