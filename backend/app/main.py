"""FastAPI application entrypoint with security middlewares, 4-DB lifespan, and OpenAPI docs."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import (
    close_postgres_engines,
    get_rw_session_factory,
    init_postgres_engines,
)
from app.core.ddos import check_ddos_shield, record_security_strike, resolve_client_ip
from app.core.elastic import close_elasticsearch, ensure_es_indexes, init_elasticsearch
from app.core.firewall import inspect_request_waf
from app.core.mongo import MongoAuditRepository, close_mongo, init_mongo
from app.core.redis_client import close_redis, init_redis
from app.core.security import mask_ip_address
from app.jobs.scheduler import start_scheduler, stop_scheduler
from app.services.inventory_service import InventoryService

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize and gracefully close all 4 databases and APScheduler."""
    init_postgres_engines()
    init_redis()
    init_mongo()
    init_elasticsearch()
    await ensure_es_indexes()
    try:
        session_factory = get_rw_session_factory()
        async with session_factory() as db:
            await InventoryService.sync_all_properties_to_es(db)
    except Exception:
        logger.debug("Initial Elasticsearch property sync skipped")
    start_scheduler()
    try:
        yield
    finally:
        stop_scheduler()
        await close_elasticsearch()
        await close_mongo()
        await close_redis()
        await close_postgres_engines()


def create_app() -> FastAPI:
    """Build configured FastAPI instance with hardened middleware and error handlers."""
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        docs_url="/docs" if settings.ENABLE_DOCS else None,
        redoc_url="/redoc" if settings.ENABLE_DOCS else None,
        openapi_url="/openapi.json" if settings.ENABLE_DOCS else None,
        lifespan=lifespan,
    )

    allowed_hosts = list(settings.TRUSTED_HOSTS)
    if settings.APP_ENV == "test" and "testserver" not in allowed_hosts:
        allowed_hosts.append("testserver")
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Razorpay-Signature",
            "X-Razorpay-Event-Id",
            "X-Admin-Gateway-Token",
        ],
    )

    @app.middleware("http")
    async def security_and_size_middleware(request: Request, call_next):  # type: ignore[no-untyped-def]
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        client_ip = resolve_client_ip(request)

        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > settings.MAX_REQUEST_BODY_BYTES:
                    return JSONResponse(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        content={
                            "detail": "Request payload exceeds maximum allowed size",
                            "error_code": "PAYLOAD_TOO_LARGE",
                        },
                    )
            except ValueError:
                return JSONResponse(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    content={"detail": "Invalid Content-Length header", "error_code": "BAD_REQUEST"},
                )

        ddos_ok, ddos_reason = await check_ddos_shield(client_ip)
        if not ddos_ok:
            await MongoAuditRepository.log_security_event(
                event_type="ddos_blocked",
                severity="high",
                ip_address=mask_ip_address(client_ip),
                path=request.url.path,
                outcome="blocked",
                details={"reason": ddos_reason},
            )
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={
                    "detail": "Too many requests from your network. Temporary protection active.",
                    "error_code": ddos_reason or "DDOS_RATE_LIMIT",
                },
                headers={"Retry-After": str(settings.DDOS_BAN_SECONDS)},
            )

        if settings.WAF_ENABLED:
            body_bytes: bytes | None = None
            if request.method in ("POST", "PUT", "PATCH"):
                body_bytes = await request.body()
            waf_hit = inspect_request_waf(request, body_bytes)
            if waf_hit:
                banned = await record_security_strike(client_ip)
                await MongoAuditRepository.log_security_event(
                    event_type="waf_blocked",
                    severity="high",
                    ip_address=mask_ip_address(client_ip),
                    path=request.url.path,
                    outcome="banned" if banned else "blocked",
                    details={"rule": waf_hit},
                )
                return JSONResponse(
                    status_code=status.HTTP_403_FORBIDDEN,
                    content={
                        "detail": "Request blocked by application security firewall",
                        "error_code": "WAF_BLOCKED",
                    },
                )

        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Served-By-Region"] = settings.APP_REGION
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        if request.url.path.startswith(("/api/auth", "/api/payments", "/api/admin")):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": str(exc.detail),
                "error_code": f"HTTP_{exc.status_code}",
            },
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = [
            {
                "field": ".".join(str(loc) for loc in err.get("loc", [])),
                "message": str(err.get("msg", "Invalid value")),
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "detail": "Validation error",
                "error_code": "VALIDATION_ERROR",
                "errors": errors,
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.error("Unhandled exception during request: %s", type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": "Internal server error",
                "error_code": "INTERNAL_ERROR",
            },
        )

    app.include_router(api_router)
    return app


app = create_app()
