"""Owner AI Operations Copilot routes backed strictly by read-only SQL queries."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.copilot import AICopilotService
from app.core.database import get_db, get_readonly_db
from app.core.dependencies import require_owner
from app.core.quotas import enforce_ai_daily_quota
from app.core.rate_limit import rate_limit
from app.models.user import User
from app.schemas.intelligence import AIQueryRequest, AIQueryResponse, AISuggestionsResponse

router = APIRouter(prefix="/ai", tags=["AI Copilot"])

_ai_user_limit = rate_limit(
    bucket="ai_copilot", max_requests=15, window_seconds=60, scope="user_or_ip"
)


@router.post("/query", response_model=AIQueryResponse)
async def query_copilot(
    payload: AIQueryRequest,
    owner: User = Depends(require_owner),
    _: None = Depends(_ai_user_limit),
    ro_db: AsyncSession = Depends(get_readonly_db),
    rw_db: AsyncSession = Depends(get_db),
) -> AIQueryResponse:
    """Answer owner operations question strictly from parameterized read-only SQL tools."""
    await enforce_ai_daily_quota(owner.id)
    return await AICopilotService.query(
        ro_db=ro_db,
        rw_db=rw_db,
        owner_id=owner.id,
        question=payload.question,
    )


@router.get("/suggestions", response_model=AISuggestionsResponse)
async def get_suggestions(
    _: User = Depends(require_owner),
) -> AISuggestionsResponse:
    return AICopilotService.get_suggestions()
