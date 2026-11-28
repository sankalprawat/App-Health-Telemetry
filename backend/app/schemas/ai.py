"""Optional BYOK AI configuration and RAG diagnostics schemas."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

ProviderPreset = Literal["openai", "anthropic", "gemini", "custom"]


class AiConfigUpsert(BaseModel):
    """Payload to save or update encrypted BYOK AI provider settings."""

    provider_preset: ProviderPreset
    base_url: str | None = Field(default=None, max_length=500)
    model_name: str = Field(min_length=1, max_length=150)
    api_key: str = Field(min_length=1, max_length=500)


class AiConfigRead(BaseModel):
    """Sanitized BYOK configuration returned to clients (never leaks api_key)."""

    model_config = ConfigDict(from_attributes=True)

    configured: bool
    provider_preset: ProviderPreset | None = None
    base_url: str | None = None
    model_name: str | None = None
    has_saved_key: bool = False
    updated_at: datetime | None = None


class SessionAiCredentials(BaseModel):
    """Transient BYOK credentials used only in memory for a single request."""

    provider_preset: ProviderPreset
    base_url: str | None = Field(default=None, max_length=500)
    model_name: str = Field(min_length=1, max_length=150)
    api_key: str = Field(min_length=1, max_length=500)


class DiagnosticPinpointRequest(BaseModel):
    """Request body for 'Pinpoint Weak Points' hybrid RAG diagnosis."""

    window: str = Field(default="24h")
    session_ai: SessionAiCredentials | None = None


class DiagnosticAskRequest(BaseModel):
    """Request body for free-form diagnostic Q&A."""

    question: str = Field(min_length=3, max_length=2000)
    window: str = Field(default="24h")
    session_ai: SessionAiCredentials | None = None


class EvidenceSource(BaseModel):
    """Grounded pgvector match returned alongside an AI diagnosis."""

    source_type: str
    source_id: uuid.UUID
    score: float
    excerpt: str
    metadata: dict[str, Any] | None = None


class DiagnosticResponse(BaseModel):
    """Structured root-cause diagnosis grounded in SQL rollups and pgvector matches."""

    summary: str
    suspected_weak_points: list[str]
    correlated_commits: list[str]
    recommended_actions: list[str]
    evidence_sources: list[EvidenceSource]
    model_used: str
    used_session_key: bool
