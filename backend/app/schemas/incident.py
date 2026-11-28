"""Clustered incident request and response schemas."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.metrics import LlmSpanRead


class IncidentRead(BaseModel):
    """Deduplicated error cluster."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    fingerprint: str
    title: str
    error_type: str
    route: str
    sample_stack_trace: str | None
    status: str
    occurrence_count: int
    first_seen_at: datetime
    last_seen_at: datetime


class HttpEventSample(BaseModel):
    """Sample HTTP request belonging to an incident."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    request_id: str
    method: str
    route: str
    status_code: int
    latency_ms: float
    error_message: str | None
    stack_trace: str | None
    timestamp: datetime


class IncidentDetailResponse(BaseModel):
    """Incident metadata with recent HTTP samples and correlated LLM spans."""

    incident: IncidentRead
    recent_events: list[HttpEventSample]
    linked_llm_spans: list[LlmSpanRead]


class IncidentStatusUpdate(BaseModel):
    """Payload to transition an incident's lifecycle status."""

    status: Literal["open", "resolved", "ignored"]
