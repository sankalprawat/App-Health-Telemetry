"""Live Demo seeding and interactive Chaos Mode endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, get_owned_project
from app.models.project import Project
from app.models.user import User
from app.schemas.demo import ChaosInjectRequest, ChaosInjectResponse, DemoSeedResponse
from app.services.demo_seeder import inject_chaos_scenario, seed_demo_project

router = APIRouter(tags=["demo-chaos"])


@router.post("/demo/seed", response_model=DemoSeedResponse)
async def seed_demo(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DemoSeedResponse:
    """Create or reset a seeded demo project with realistic telemetry and commits."""
    return await seed_demo_project(db, current_user)


@router.post("/projects/{project_id}/chaos", response_model=ChaosInjectResponse)
async def trigger_chaos(
    payload: ChaosInjectRequest,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ChaosInjectResponse:
    """Inject synthetic telemetry + a suspect Git commit for live Chaos Mode demos."""
    return await inject_chaos_scenario(db, project, payload.scenario)
