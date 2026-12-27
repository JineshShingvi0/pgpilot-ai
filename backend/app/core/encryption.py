"""AES-256-GCM authenticated encryption at rest and HMAC-SHA256 blind indexing."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from app.core.config import get_settings

_ENC_PREFIX = "enc:v1:"


def _derive_key(purpose: bytes) -> bytes:
    """Derive a 32-byte key from DATA_ENCRYPTION_KEY (or HKDF from JWT_SECRET_KEY in dev)."""
    settings = get_settings()
    raw_secret = (
        settings.DATA_ENCRYPTION_KEY.get_secret_value().strip()
        if settings.DATA_ENCRYPTION_KEY is not None
        else ""
    )
    if not raw_secret or "CHANGE_ME" in raw_secret:
        if settings.APP_ENV in ("production", "staging"):
            raise RuntimeError("DATA_ENCRYPTION_KEY must be explicitly configured in production")
        ikm = settings.JWT_SECRET_KEY.get_secret_value().encode("utf-8")
    else:
        ikm = raw_secret.encode("utf-8")

    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"pgpilot-ai-at-rest-salt-2026",
        info=purpose,
    )
    return hkdf.derive(ikm)


def encrypt_sensitive(plaintext: str | None) -> str | None:
    """Encrypt sensitive string with AES-256-GCM and a fresh 96-bit nonce."""
    if plaintext is None:
        return None
    if not plaintext:
        return plaintext
    if plaintext.startswith(_ENC_PREFIX):
        return plaintext
    key = _derive_key(b"pgpilot-field-aes-gcm-v1")
    nonce = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), associated_data=b"pgpilot:v1")
    token = base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")
    return f"{_ENC_PREFIX}{token}"


def decrypt_sensitive(value: str | None) -> str | None:
    """Decrypt AES-256-GCM encrypted payload; pass through legacy plaintext safely."""
    if value is None or not value.startswith(_ENC_PREFIX):
        return value
    raw = base64.urlsafe_b64decode(value[len(_ENC_PREFIX) :].encode("ascii"))
    nonce, ciphertext = raw[:12], raw[12:]
    key = _derive_key(b"pgpilot-field-aes-gcm-v1")
    plaintext = AESGCM(key).decrypt(nonce, ciphertext, associated_data=b"pgpilot:v1")
    return plaintext.decode("utf-8")


def blind_index_hmac(value: str | None) -> str | None:
    """Compute a deterministic HMAC-SHA256 blind index for encrypted equality lookups."""
    if value is None:
        return None
    normalized = value.strip().lower()
    if not normalized:
        return None
    key = _derive_key(b"pgpilot-blind-index-hmac-v1")
    return hmac.new(key, normalized.encode("utf-8"), hashlib.sha256).hexdigest()


class EncryptedString(TypeDecorator[str]):
    """Transparent SQLAlchemy Text column encrypted at rest via AES-256-GCM."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: object) -> str | None:
        return encrypt_sensitive(value)

    def process_result_value(self, value: str | None, dialect: object) -> str | None:
        return decrypt_sensitive(value)
