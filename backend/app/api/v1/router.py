"""Top-level API v1 router and database health endpoint."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1 import (
    ai_settings,
    auth,
    demo,
    diagnostics,
    git,
    incidents,
    ingest,
    metrics,
    projects,
)
from app.core.database import get_db

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(projects.router)
api_router.include_router(ingest.router)
api_router.include_router(metrics.router)
api_router.include_router(incidents.router)
api_router.include_router(git.router)
api_router.include_router(ai_settings.router)
api_router.include_router(diagnostics.router)
api_router.include_router(demo.router)


@api_router.get("/health", tags=["health"])
async def health_check(db: Annotated[AsyncSession, Depends(get_db)]) -> dict[str, str]:
    """Verify API and database connectivity."""
    await db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}
