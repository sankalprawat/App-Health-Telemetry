"""Deterministic SQL observability metrics endpoints (100% AI-free)."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_owned_project
from app.models.project import Project
from app.schemas.metrics import LlmMetricsResponse, OverviewMetricsResponse, RouteMetricItem
from app.services.metrics_service import get_llm_metrics, get_overview_metrics, get_route_metrics

router = APIRouter(prefix="/projects/{project_id}/metrics", tags=["metrics"])


@router.get("/overview", response_model=OverviewMetricsResponse)
async def read_overview_metrics(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
    window: str = Query(default="24h"),
) -> OverviewMetricsResponse:
    """Return project-wide HTTP & LLM KPIs plus time-series buckets."""
    project.last_viewed_at = datetime.now(UTC)
    await db.commit()
    return await get_overview_metrics(db, project.id, window)


@router.get("/routes", response_model=list[RouteMetricItem])
async def read_route_metrics(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
    window: str = Query(default="24h"),
) -> list[RouteMetricItem]:
    """Return per-route latency, error rate, and correlated LLM cost."""
    return await get_route_metrics(db, project.id, window)


@router.get("/llm", response_model=LlmMetricsResponse)
async def read_llm_metrics(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
    window: str = Query(default="24h"),
) -> LlmMetricsResponse:
    """Return LLM token burn, model cost breakdown, and recent spans."""
    return await get_llm_metrics(db, project.id, window)
