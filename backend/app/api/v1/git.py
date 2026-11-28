"""Git commit timeline and manual Sync Now endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_owned_project
from app.models.git_commit import GitCommit
from app.models.project import Project
from app.schemas.git import GitCommitRead, GitSyncResponse
from app.services.github_poller import sync_project_commits
from app.services.metrics_service import parse_window

router = APIRouter(prefix="/projects/{project_id}/git", tags=["git"])


@router.get("/commits", response_model=list[GitCommitRead])
async def list_git_commits(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
    window: str = Query(default="24h"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[GitCommitRead]:
    """List synced commits within the selected telemetry time window."""
    since, _ = parse_window(window)
    rows = (
        await db.execute(
            select(GitCommit)
            .where(GitCommit.project_id == project.id, GitCommit.committed_at >= since)
            .order_by(GitCommit.committed_at.desc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars().all()
    return [GitCommitRead.model_validate(row) for row in rows]


@router.post("/sync", response_model=GitSyncResponse)
async def sync_git_commits_now(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GitSyncResponse:
    """Manually trigger conditional ETag GitHub commit sync for this project."""
    return await sync_project_commits(db, project)
