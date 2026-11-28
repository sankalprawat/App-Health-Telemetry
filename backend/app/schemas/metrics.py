"""Observability metrics response schemas (HTTP, routes, and LLM spans)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class LlmTimeSeriesPoint(BaseModel):
    """Aggregated LLM token & spend bucket for LLM Usage charts."""

    timestamp: datetime
    llm_tokens: int
    llm_cost_usd: float


class TimeSeriesPoint(BaseModel):
    """Aggregated telemetry bucket for time-series charts."""

    timestamp: datetime
    request_count: int
    error_4xx_count: int
    error_5xx_count: int
    p50_latency_ms: float
    p95_latency_ms: float
    llm_tokens: int
    llm_cost_usd: float


class OverviewMetricsResponse(BaseModel):
    """Project-wide KPI rollups and time-series buckets."""

    window: str
    total_requests: int
    error_4xx_count: int
    error_5xx_count: int
    error_rate_pct: float
    p50_latency_ms: float
    p95_latency_ms: float
    open_incidents_count: int
    total_llm_spans: int
    total_input_tokens: int
    total_output_tokens: int
    total_llm_cost_usd: float
    timeseries: list[TimeSeriesPoint]


class RouteMetricItem(BaseModel):
    """Per-route latency, error, and linked LLM cost breakdown."""

    route: str
    method: str
    request_count: int
    error_count: int
    error_rate_pct: float
    p50_latency_ms: float
    p95_latency_ms: float
    llm_span_count: int
    llm_cost_usd: float


class LlmModelBreakdown(BaseModel):
    """Token usage and cost rolled up by GenAI provider and model."""

    provider: str
    model: str
    span_count: int
    error_count: int
    input_tokens: int
    output_tokens: int
    total_cost_usd: float
    avg_duration_s: float


class LlmSpanRead(BaseModel):
    """Serialized LLM span enriched with linked parent HTTP route if available."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    request_id: str | None
    route: str | None = None
    span_id: str
    gen_ai_provider_name: str
    gen_ai_request_model: str
    gen_ai_usage_input_tokens: int
    gen_ai_usage_output_tokens: int
    gen_ai_client_operation_duration: float
    estimated_cost_usd: float
    status: str
    error_message: str | None
    timestamp: datetime


class LlmMetricsResponse(BaseModel):
    """LLM observability summary, model breakdown, timeseries, and recent spans."""

    window: str
    total_spans: int
    total_input_tokens: int
    total_output_tokens: int
    total_cost_usd: float
    by_model: list[LlmModelBreakdown]
    recent_spans: list[LlmSpanRead]
    timeseries: list[LlmTimeSeriesPoint] = Field(default_factory=list)
