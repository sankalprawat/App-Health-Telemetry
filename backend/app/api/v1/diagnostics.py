"""Hybrid RAG diagnostic endpoints ('Pinpoint Weak Points' and Q&A)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_owned_project
from app.models.project import Project
from app.schemas.ai import (
    DiagnosticAskRequest,
    DiagnosticPinpointRequest,
    DiagnosticResponse,
)
from app.services.rag_engine import run_rag_diagnosis

router = APIRouter(prefix="/projects/{project_id}/diagnostics", tags=["diagnostics"])


@router.post("/pinpoint", response_model=DiagnosticResponse)
async def pinpoint_weak_points(
    payload: DiagnosticPinpointRequest,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DiagnosticResponse:
    """Run hybrid SQL + pgvector + LiteLLM diagnosis to pinpoint weak points."""
    return await run_rag_diagnosis(
        db,
        project,
        window=payload.window,
        question=None,
        session_ai=payload.session_ai,
    )


@router.post("/ask", response_model=DiagnosticResponse)
async def ask_diagnostics(
    payload: DiagnosticAskRequest,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DiagnosticResponse:
    """Answer a custom diagnostic question grounded in SQL metrics and pgvector evidence."""
    return await run_rag_diagnosis(
        db,
        project,
        window=payload.window,
        question=payload.question,
        session_ai=payload.session_ai,
    )
