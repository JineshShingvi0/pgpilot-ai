"""Application settings loaded strictly from environment variables with security guards."""

from __future__ import annotations

import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

logger = logging.getLogger(__name__)

_ALLOWED_JWT_ALGORITHMS = {"HS256", "HS384", "HS512"}


_ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    """Central configuration validated at startup.

    All sensitive credentials use ``SecretStr`` so they are never exposed via
    ``repr()``, ``str()``, error traces, or serialized logs.
    """

    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV_FILE), ".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # Application & Security
    APP_NAME: str = "PGPilot AI"
    APP_ENV: Literal["development", "staging", "production", "test"] = "development"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False
    ENABLE_DOCS: bool = True

    ALLOWED_ORIGINS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://localhost:5173"]
    )
    TRUSTED_HOSTS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["localhost", "127.0.0.1"]
    )

    RATE_LIMIT_ENABLED: bool = True
    MAX_REQUEST_BODY_BYTES: int = Field(default=1_048_576, ge=1024, le=10_485_760)

    # Firewall (App WAF), DDoS Shield & Proxy Trust
    WAF_ENABLED: bool = True
    DDOS_PROTECTION_ENABLED: bool = True
    DDOS_GLOBAL_RPM: int = Field(default=240, ge=20, le=10000)
    DDOS_STRIKE_THRESHOLD: int = Field(default=5, ge=2, le=50)
    DDOS_BAN_SECONDS: int = Field(default=300, ge=30, le=86400)
    TRUSTED_PROXY_IPS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["127.0.0.1", "::1"]
    )

    # SSRF Protection & Outbound Egress Allowlist
    SSRF_BLOCK_PRIVATE_IPS: bool = True
    EGRESS_ALLOWED_HOSTS: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "api.razorpay.com",
            "oauth2.googleapis.com",
            "www.googleapis.com",
            "generativelanguage.googleapis.com",
            "smtp.gmail.com",
        ]
    )

    # Field-Level Encryption (AES-256-GCM for sensitive DB columns)
    DATA_ENCRYPTION_KEY: SecretStr | None = None

    # mTLS Service-to-Service & Database Mutual TLS
    MTLS_ENABLED: bool = False
    MTLS_CA_CERT_PATH: str = ""
    MTLS_CLIENT_CERT_PATH: str = ""
    MTLS_CLIENT_KEY_PATH: str = ""
    MTLS_REQUIRE_INTERNAL_CERT: bool = False
    MTLS_ALLOWED_CLIENT_CNS: Annotated[list[str], NoDecode] = Field(default_factory=list)

    # Admin Access Gateway
    ADMIN_ALLOWED_CIDRS: Annotated[list[str], NoDecode] = Field(default_factory=list)
    ADMIN_GATEWAY_SECRET: SecretStr | None = None
    ADMIN_REQUIRE_MTLS: bool = False
    ADMIN_GATEWAY_STEALTH_404: bool = False

    # Multi-Region Identity & Per-Customer Quotas
    APP_REGION: str = Field(default="ap-south-1", min_length=2, max_length=64)
    INSTANCE_ID: str = Field(default="primary-1", min_length=2, max_length=64)
    MAX_PROPERTIES_PER_OWNER: int = Field(default=25, ge=1, le=500)
    MAX_BEDS_PER_OWNER: int = Field(default=1000, ge=1, le=50000)
    CUSTOMER_RPM_LIMIT: int = Field(default=180, ge=10, le=5000)
    AI_DAILY_QUOTA_PER_OWNER: int = Field(default=100, ge=1, le=5000)

    # Database 1: PostgreSQL (Primary ACID Store)
    DATABASE_URL: SecretStr
    DATABASE_READONLY_URL: SecretStr | None = None
    DB_POOL_SIZE: int = Field(default=10, ge=1, le=100)
    DB_MAX_OVERFLOW: int = Field(default=20, ge=0, le=100)
    DB_SSL_MODE: Literal["disable", "allow", "prefer", "require", "verify-ca", "verify-full"] = (
        "prefer"
    )

    # Database 2: Redis (Caching, Rate Limiting, Idempotency Locks, JWT Revocation)
    REDIS_URL: SecretStr
    ANALYTICS_CACHE_TTL_SECONDS: int = Field(default=120, ge=10, le=3600)

    # Database 3: MongoDB (Immutable Audit Logs, AI Logs, Complaint Timelines)
    MONGODB_URI: SecretStr
    MONGODB_DB_NAME: str = Field(default="pgpilot_audit", min_length=1, max_length=64)

    # Database 4: Elasticsearch (Owner-Scoped Full-Text Search)
    ELASTICSEARCH_URL: str = "https://localhost:9200"
    ELASTICSEARCH_USERNAME: str = "elastic"
    ELASTICSEARCH_PASSWORD: SecretStr
    ELASTICSEARCH_VERIFY_CERTS: bool = True
    ELASTICSEARCH_INDEX_PREFIX: str = Field(default="pgpilot", pattern=r"^[a-z0-9_-]+$")

    # Auth (JWT + RBAC + Google Sign-In)
    JWT_SECRET_KEY: SecretStr
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=30, ge=5, le=1440)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=7, ge=1, le=30)
    GOOGLE_CLIENT_ID: str = ""
    ALLOW_PASSWORD_REGISTRATION: bool = True
    ADMIN_EMAILS: Annotated[list[str], NoDecode] = Field(default_factory=list)

    # Parental Gmail Consent (SMTP)
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str = ""
    SMTP_PASSWORD: SecretStr | None = None
    SMTP_FROM_EMAIL: str = ""

    # AI Operations Copilot (Google GenAI SDK)
    GEMINI_API_KEY: SecretStr | None = None
    GEMINI_MODEL: str = "gemini-2.5-flash"

    # Payment Gateway (Modular Adapter — Razorpay Default)
    PAYMENT_GATEWAY_DEFAULT: Literal["razorpay"] = "razorpay"
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: SecretStr | None = None
    RAZORPAY_WEBHOOK_SECRET: SecretStr | None = None
    RAZORPAY_API_BASE_URL: str = "https://api.razorpay.com/v1"

    # Scheduled Jobs
    SCHEDULER_ENABLED: bool = True
    SCHEDULER_TIMEZONE: str = "Asia/Kolkata"
    WEEKLY_REPORT_CRON: str = "30 8 * * 1"
    DAILY_RENT_JOB_CRON: str = "5 0 * * *"
    DAILY_RISK_JOB_CRON: str = "0 6 * * *"

    @field_validator(
        "ALLOWED_ORIGINS",
        "TRUSTED_HOSTS",
        "ADMIN_EMAILS",
        "TRUSTED_PROXY_IPS",
        "EGRESS_ALLOWED_HOSTS",
        "MTLS_ALLOWED_CLIENT_CNS",
        "ADMIN_ALLOWED_CIDRS",
        mode="before",
    )
    @classmethod
    def _split_csv_list(cls, value: object) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in stripped.split(",") if item.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        raise ValueError("Expected comma-separated string or list of strings")

    @field_validator("JWT_ALGORITHM")
    @classmethod
    def _validate_jwt_algorithm(cls, value: str) -> str:
        alg = value.strip().upper()
        if alg not in _ALLOWED_JWT_ALGORITHMS:
            raise ValueError(f"JWT_ALGORITHM must be one of {_ALLOWED_JWT_ALGORITHMS}")
        return alg

    @field_validator("RAZORPAY_API_BASE_URL", "ELASTICSEARCH_URL")
    @classmethod
    def _validate_http_url(cls, value: str) -> str:
        stripped = value.strip().rstrip("/")
        if not stripped.startswith(("https://", "http://")):
            raise ValueError("URL must start with https:// or http://")
        return stripped

    @model_validator(mode="after")
    def _enforce_security_invariants(self) -> Settings:
        jwt_secret = self.JWT_SECRET_KEY.get_secret_value()
        if len(jwt_secret) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters long")

        secret_fields: dict[str, SecretStr | None] = {
            "DATABASE_URL": self.DATABASE_URL,
            "DATABASE_READONLY_URL": self.DATABASE_READONLY_URL,
            "REDIS_URL": self.REDIS_URL,
            "MONGODB_URI": self.MONGODB_URI,
            "ELASTICSEARCH_PASSWORD": self.ELASTICSEARCH_PASSWORD,
            "JWT_SECRET_KEY": self.JWT_SECRET_KEY,
            "GEMINI_API_KEY": self.GEMINI_API_KEY,
            "RAZORPAY_KEY_SECRET": self.RAZORPAY_KEY_SECRET,
            "RAZORPAY_WEBHOOK_SECRET": self.RAZORPAY_WEBHOOK_SECRET,
            "DATA_ENCRYPTION_KEY": self.DATA_ENCRYPTION_KEY,
            "ADMIN_GATEWAY_SECRET": self.ADMIN_GATEWAY_SECRET,
        }

        placeholder_hits = [
            name
            for name, secret in secret_fields.items()
            if secret is not None and "CHANGE_ME" in secret.get_secret_value()
        ]

        if self.APP_ENV in ("production", "staging"):
            if placeholder_hits:
                raise ValueError(
                    f"Placeholder secrets detected in {self.APP_ENV}: {', '.join(placeholder_hits)}"
                )
            if self.DEBUG:
                raise ValueError("DEBUG must be false in production/staging")
            if "*" in self.ALLOWED_ORIGINS:
                raise ValueError("ALLOWED_ORIGINS cannot contain '*' in production/staging")
            if "*" in self.TRUSTED_HOSTS:
                raise ValueError("TRUSTED_HOSTS cannot contain '*' in production/staging")
            if not self.ELASTICSEARCH_VERIFY_CERTS:
                raise ValueError("ELASTICSEARCH_VERIFY_CERTS must be true in production/staging")
            if not self.RAZORPAY_API_BASE_URL.startswith("https://"):
                raise ValueError("RAZORPAY_API_BASE_URL must use HTTPS in production/staging")
        elif placeholder_hits and self.APP_ENV == "development":
            logger.warning(
                "Development mode running with placeholder credentials for: %s",
                ", ".join(placeholder_hits),
            )

        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached validated Settings instance."""
    return Settings()
