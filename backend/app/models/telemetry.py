"""Telemetry ORM models: Incident, HttpEvent, and LlmSpan (OTel GenAI conventions)."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Incident(Base):
    """Deduplicated error incident clustered by stack trace + route fingerprint."""

    __tablename__ = "incidents"
    __table_args__ = (
        UniqueConstraint("project_id", "fingerprint", name="uq_incidents_project_fingerprint"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    error_type: Mapped[str] = mapped_column(String(120), nullable=False)
    route: Mapped[str] = mapped_column(String(255), nullable=False)
    sample_stack_trace: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="open", nullable=False)
    occurrence_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )


class HttpEvent(Base):
    """Individual HTTP API request telemetry event isolated by project_id."""

    __tablename__ = "http_events"
    __table_args__ = (
        Index("ix_http_events_project_ts", "project_id", "timestamp"),
        Index("ix_http_events_project_route_ts", "project_id", "route", "timestamp"),
        Index("ix_http_events_project_request_id", "project_id", "request_id"),
        Index(
            "ix_http_events_project_incident_ts",
            "project_id",
            "incident_id",
            "timestamp",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    request_id: Mapped[str] = mapped_column(String(64), nullable=False)
    incident_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True
    )
    method: Mapped[str] = mapped_column(String(10), nullable=False)
    route: Mapped[str] = mapped_column(String(255), nullable=False)
    status_code: Mapped[int] = mapped_column(Integer, nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    stack_trace: Mapped[str | None] = mapped_column(Text, nullable=True)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )


class LlmSpan(Base):
    """LLM invocation telemetry using OpenTelemetry GenAI semantic conventions."""

    __tablename__ = "llm_spans"
    __table_args__ = (
        Index("ix_llm_spans_project_ts", "project_id", "timestamp"),
        Index("ix_llm_spans_project_request_id", "project_id", "request_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    span_id: Mapped[str] = mapped_column(String(64), nullable=False)
    gen_ai_provider_name: Mapped[str] = mapped_column(String(80), nullable=False)
    gen_ai_request_model: Mapped[str] = mapped_column(String(120), nullable=False)
    gen_ai_usage_input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    gen_ai_usage_output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    gen_ai_client_operation_duration: Mapped[float] = mapped_column(Float, nullable=False)
    estimated_cost_usd: Mapped[Decimal] = mapped_column(
        Numeric(12, 6), default=Decimal("0.000000"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), default="ok", nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
