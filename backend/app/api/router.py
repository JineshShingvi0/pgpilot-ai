"""Central API router mounted under /api."""

from fastapi import APIRouter

from app.api import (
    admin,
    ai,
    alerts,
    analytics,
    auth,
    complaints,
    health,
    payments,
    properties,
    reports,
    requests,
    tenancies,
)

api_router = APIRouter(prefix="/api")

api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(admin.router)
api_router.include_router(properties.router)
api_router.include_router(requests.router)
api_router.include_router(tenancies.router)
api_router.include_router(payments.router)
api_router.include_router(complaints.router)
api_router.include_router(analytics.router)
api_router.include_router(ai.router)
api_router.include_router(alerts.router)
api_router.include_router(reports.router)
