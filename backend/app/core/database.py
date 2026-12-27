"""Async PostgreSQL database engines and session providers (read/write + read-only)."""

from __future__ import annotations

import ssl
from collections.abc import AsyncGenerator
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings

_rw_engine: AsyncEngine | None = None
_ro_engine: AsyncEngine | None = None
_rw_session_factory: async_sessionmaker[AsyncSession] | None = None
_ro_session_factory: async_sessionmaker[AsyncSession] | None = None


def _build_connect_args(url: str) -> dict[str, object]:
    settings = get_settings()
    if not url.startswith("postgresql"):
        return {}
    if settings.MTLS_ENABLED and settings.MTLS_CA_CERT_PATH:
        ca_path = Path(settings.MTLS_CA_CERT_PATH)
        if not ca_path.is_file():
            raise ValueError(
                "MTLS_CA_CERT_PATH must point to a CA certificate file (e.g. ca.crt), not a directory"
            )
        ctx = ssl.create_default_context(cafile=str(ca_path))
        if settings.MTLS_CLIENT_CERT_PATH and settings.MTLS_CLIENT_KEY_PATH:
            ctx.load_cert_chain(
                certfile=settings.MTLS_CLIENT_CERT_PATH,
                keyfile=settings.MTLS_CLIENT_KEY_PATH,
            )
        ctx.check_hostname = True
        ctx.verify_mode = ssl.CERT_REQUIRED
        return {"ssl": ctx}
    if settings.DB_SSL_MODE != "disable":
        return {"ssl": settings.DB_SSL_MODE}
    return {}


def init_postgres_engines() -> None:
    """Initialize primary read/write and optional read-only PostgreSQL pools."""
    global _rw_engine, _ro_engine, _rw_session_factory, _ro_session_factory
    settings = get_settings()

    rw_url = settings.DATABASE_URL.get_secret_value()
    _rw_engine = create_async_engine(
        rw_url,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_pre_ping=True,
        echo=False,
        connect_args=_build_connect_args(rw_url),
    )
    _rw_session_factory = async_sessionmaker(
        bind=_rw_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    ro_url = (
        settings.DATABASE_READONLY_URL.get_secret_value()
        if settings.DATABASE_READONLY_URL is not None
        else rw_url
    )
    _ro_engine = create_async_engine(
        ro_url,
        pool_size=max(2, settings.DB_POOL_SIZE // 2),
        max_overflow=max(2, settings.DB_MAX_OVERFLOW // 2),
        pool_pre_ping=True,
        echo=False,
        connect_args=_build_connect_args(ro_url),
    )
    _ro_session_factory = async_sessionmaker(
        bind=_ro_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


async def close_postgres_engines() -> None:
    """Dispose PostgreSQL connection pools on shutdown."""
    global _rw_engine, _ro_engine, _rw_session_factory, _ro_session_factory
    if _ro_engine is not None and _ro_engine is not _rw_engine:
        await _ro_engine.dispose()
    if _rw_engine is not None:
        await _rw_engine.dispose()
    _rw_engine = None
    _ro_engine = None
    _rw_session_factory = None
    _ro_session_factory = None


def get_rw_session_factory() -> async_sessionmaker[AsyncSession]:
    """Return initialized read/write session factory (for background jobs)."""
    if _rw_session_factory is None:
        init_postgres_engines()
    if _rw_session_factory is None:
        raise RuntimeError("PostgreSQL read/write session factory failed to initialize")
    return _rw_session_factory


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async read/write PostgreSQL session."""
    factory = get_rw_session_factory()
    async with factory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


async def get_readonly_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding a strict READ ONLY PostgreSQL session for AI Copilot."""
    if _ro_session_factory is None:
        init_postgres_engines()
    if _ro_session_factory is None:
        raise RuntimeError("PostgreSQL read-only session factory failed to initialize")
    async with _ro_session_factory() as session:
        await session.execute(text("SET TRANSACTION READ ONLY"))
        try:
            yield session
        finally:
            await session.rollback()


async def ping_postgres() -> bool:
    """Check PostgreSQL connectivity without exposing connection details."""
    try:
        factory = get_rw_session_factory()
        async with factory() as session:
            await session.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
