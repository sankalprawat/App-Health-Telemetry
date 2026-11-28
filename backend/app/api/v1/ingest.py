"""Telemetry batch ingestion endpoint authenticated by project API key."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_project_by_api_key
from app.models.project import Project
from app.models.telemetry import HttpEvent, LlmSpan
from app.schemas.ingest import IngestBatchRequest, IngestBatchResponse
from app.services.clustering import (
    aggregate_incident_deltas,
    as_utc,
    compute_incident_fingerprint,
    estimate_llm_cost_usd,
    extract_error_type,
    should_cluster_incident,
    upsert_incidents_for_batch,
)
from app.services.embeddings import embedding_worker

router = APIRouter(tags=["ingest"])


@router.post(
    "/ingest",
    response_model=IngestBatchResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def ingest_telemetry_batch(
    payload: IngestBatchRequest,
    project: Annotated[Project, Depends(get_project_by_api_key)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IngestBatchResponse:
    """Persist batched HTTP events and OTel GenAI LLM spans for the authenticated project."""
    normalized_events: list[tuple[int, object, str | None]] = []
    failing_tuples = []

    for idx, item in enumerate(payload.http_events):
        occurred_at = as_utc(item.timestamp)
        fingerprint: str | None = None
        if should_cluster_incident(
            status_code=item.status_code,
            error_message=item.error_message,
            stack_trace=item.stack_trace,
        ):
            error_type = extract_error_type(
                item.error_message, item.stack_trace, item.status_code
            )
            fingerprint = compute_incident_fingerprint(
                route=item.route,
                error_type=error_type,
                stack_trace=item.stack_trace,
                error_message=item.error_message,
            )
            failing_tuples.append(
                (
                    item.route,
                    item.status_code,
                    item.error_message,
                    item.stack_trace,
                    occurred_at,
                )
            )
        normalized_events.append((idx, occurred_at, fingerprint))

    deltas = aggregate_incident_deltas(failing_tuples)
    fp_to_incident_id: dict[str, uuid.UUID] = await upsert_incidents_for_batch(
        db, project.id, deltas
    )

    for idx, occurred_at, fingerprint in normalized_events:
        item = payload.http_events[idx]
        incident_id = fp_to_incident_id.get(fingerprint) if fingerprint else None
        db.add(
            HttpEvent(
                project_id=project.id,
                request_id=item.request_id,
                incident_id=incident_id,
                method=item.method,
                route=item.route,
                status_code=item.status_code,
                latency_ms=item.latency_ms,
                error_message=item.error_message,
                stack_trace=item.stack_trace,
                timestamp=occurred_at,  # type: ignore[arg-type]
            )
        )

    for span in payload.llm_spans:
        occurred_at = as_utc(span.timestamp)
        cost_usd = estimate_llm_cost_usd(
            provider=span.gen_ai_provider_name,
            model=span.gen_ai_request_model,
            input_tokens=span.gen_ai_usage_input_tokens,
            output_tokens=span.gen_ai_usage_output_tokens,
        )
        db.add(
            LlmSpan(
                project_id=project.id,
                request_id=span.request_id,
                span_id=span.span_id,
                gen_ai_provider_name=span.gen_ai_provider_name,
                gen_ai_request_model=span.gen_ai_request_model,
                gen_ai_usage_input_tokens=span.gen_ai_usage_input_tokens,
                gen_ai_usage_output_tokens=span.gen_ai_usage_output_tokens,
                gen_ai_client_operation_duration=span.gen_ai_client_operation_duration,
                estimated_cost_usd=cost_usd,
                status=span.status,
                error_message=span.error_message,
                timestamp=occurred_at,
            )
        )

    await db.commit()

    touched_ids = list(fp_to_incident_id.values())
    if touched_ids and get_settings().ENABLE_AUTO_EMBEDDING:
        embedding_worker.enqueue_incidents(touched_ids)

    return IngestBatchResponse(
        accepted_http_events=len(payload.http_events),
        accepted_llm_spans=len(payload.llm_spans),
        incidents_touched=len(touched_ids),
    )
