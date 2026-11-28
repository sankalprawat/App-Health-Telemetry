"""Telemetry ingestion schemas supporting OpenTelemetry GenAI semantic conventions."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator


def _truncate_str(max_len: int) -> Any:
    def _validator(value: Any) -> Any:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped[:max_len]
        return value

    return BeforeValidator(_validator)


def _truncate_optional_str(max_len: int) -> Any:
    def _validator(value: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, str):
            return value[:max_len]
        return value

    return BeforeValidator(_validator)


class HttpEventIn(BaseModel):
    """Single HTTP API telemetry event pushed by an SDK."""

    request_id: Annotated[str, _truncate_str(64)] = Field(min_length=1, max_length=64)
    method: Annotated[str, _truncate_str(10)] = Field(min_length=1, max_length=10)
    route: Annotated[str, _truncate_str(255)] = Field(min_length=1, max_length=255)
    status_code: int = Field(ge=100, le=599)
    latency_ms: float = Field(ge=0.0)
    error_message: Annotated[str | None, _truncate_optional_str(4000)] = Field(
        default=None, max_length=4000
    )
    stack_trace: Annotated[str | None, _truncate_optional_str(16000)] = Field(
        default=None, max_length=16000
    )
    timestamp: datetime | None = None

    @field_validator("method")
    @classmethod
    def normalize_method(cls, value: str) -> str:
        """Normalize HTTP method to uppercase."""
        return value.strip().upper()[:10]


class LlmSpanIn(BaseModel):
    """Single LLM span supporting OTel GenAI dotted names and snake_case aliases."""

    model_config = ConfigDict(populate_by_name=True)

    request_id: Annotated[str | None, _truncate_optional_str(64)] = Field(
        default=None, max_length=64
    )
    span_id: Annotated[str, _truncate_str(64)] = Field(
        default_factory=lambda: uuid.uuid4().hex, min_length=1, max_length=64
    )
    gen_ai_provider_name: Annotated[str, _truncate_str(80)] = Field(
        alias="gen_ai.provider.name", min_length=1, max_length=80
    )
    gen_ai_request_model: Annotated[str, _truncate_str(120)] = Field(
        alias="gen_ai.request.model", min_length=1, max_length=120
    )
    gen_ai_usage_input_tokens: int = Field(
        default=0, alias="gen_ai.usage.input_tokens", ge=0
    )
    gen_ai_usage_output_tokens: int = Field(
        default=0, alias="gen_ai.usage.output_tokens", ge=0
    )
    gen_ai_client_operation_duration: float = Field(
        alias="gen_ai.client.operation.duration", ge=0.0
    )
    status: Literal["ok", "error"] = "ok"
    error_message: Annotated[str | None, _truncate_optional_str(4000)] = Field(
        default=None, max_length=4000
    )
    timestamp: datetime | None = None


class IngestBatchRequest(BaseModel):
    """Bounded batch of HTTP events and LLM spans sent to /api/v1/ingest."""

    http_events: list[HttpEventIn] = Field(default_factory=list, max_length=500)
    llm_spans: list[LlmSpanIn] = Field(default_factory=list, max_length=500)


class IngestBatchResponse(BaseModel):
    """Summary returned after persisting a telemetry batch."""

    accepted_http_events: int
    accepted_llm_spans: int
    incidents_touched: int
