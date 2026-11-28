"""Clustered incident inspection and status management routes."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_owned_project
from app.models.project import Project
from app.models.telemetry import HttpEvent, Incident, LlmSpan
from app.schemas.incident import (
    HttpEventSample,
    IncidentDetailResponse,
    IncidentRead,
    IncidentStatusUpdate,
)
from app.schemas.metrics import LlmSpanRead
from app.services.clustering import as_utc

router = APIRouter(prefix="/projects/{project_id}/incidents", tags=["incidents"])


@router.get("", response_model=list[IncidentRead])
async def list_incidents(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
    incident_status: Literal["open", "resolved", "ignored"] | None = Query(
        default=None, alias="status"
    ),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[IncidentRead]:
    """List deduplicated incident clusters for an owned project."""
    stmt = select(Incident).where(Incident.project_id == project.id)
    if incident_status is not None:
        stmt = stmt.where(Incident.status == incident_status)
    stmt = stmt.order_by(Incident.last_seen_at.desc()).offset(offset).limit(limit)

    rows = (await db.execute(stmt)).scalars().all()
    return [IncidentRead.model_validate(item) for item in rows]


@router.get("/{incident_id}", response_model=IncidentDetailResponse)
async def get_incident_detail(
    incident_id: uuid.UUID,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IncidentDetailResponse:
    """Return incident details with recent HTTP samples and linked LLM spans."""
    incident = (
        await db.execute(
            select(Incident).where(
                Incident.id == incident_id, Incident.project_id == project.id
            )
        )
    ).scalar_one_or_none()
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )

    events = (
        await db.execute(
            select(HttpEvent)
            .where(
                HttpEvent.project_id == project.id,
                HttpEvent.incident_id == incident.id,
            )
            .order_by(HttpEvent.timestamp.desc())
            .limit(20)
        )
    ).scalars().all()

    request_ids = {e.request_id for e in events if e.request_id}
    route_by_req = {e.request_id: e.route for e in events}
    linked_spans: list[LlmSpan] = []
    if request_ids:
        linked_spans = (
            await db.execute(
                select(LlmSpan)
                .where(
                    LlmSpan.project_id == project.id,
                    LlmSpan.request_id.in_(request_ids),
                )
                .order_by(LlmSpan.timestamp.desc())
                .limit(100)
            )
        ).scalars().all()

    return IncidentDetailResponse(
        incident=IncidentRead.model_validate(incident),
        recent_events=[HttpEventSample.model_validate(e) for e in events],
        linked_llm_spans=[
            LlmSpanRead(
                id=s.id,
                request_id=s.request_id,
                route=route_by_req.get(s.request_id) if s.request_id else None,
                span_id=s.span_id,
                gen_ai_provider_name=s.gen_ai_provider_name,
                gen_ai_request_model=s.gen_ai_request_model,
                gen_ai_usage_input_tokens=s.gen_ai_usage_input_tokens,
                gen_ai_usage_output_tokens=s.gen_ai_usage_output_tokens,
                gen_ai_client_operation_duration=s.gen_ai_client_operation_duration,
                estimated_cost_usd=float(s.estimated_cost_usd),
                status=s.status,
                error_message=s.error_message,
                timestamp=as_utc(s.timestamp),
            )
            for s in linked_spans
        ],
    )


@router.patch("/{incident_id}", response_model=IncidentRead)
async def update_incident_status(
    incident_id: uuid.UUID,
    payload: IncidentStatusUpdate,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IncidentRead:
    """Update incident status (open, resolved, or ignored)."""
    incident = (
        await db.execute(
            select(Incident).where(
                Incident.id == incident_id, Incident.project_id == project.id
            )
        )
    ).scalar_one_or_none()
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )

    incident.status = payload.status
    await db.commit()
    await db.refresh(incident)
    return IncidentRead.model_validate(incident)
