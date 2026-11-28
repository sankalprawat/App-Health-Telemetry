"""Schemas for one-click Demo seeding and interactive Chaos Mode injection."""

import uuid
from typing import Literal

from pydantic import BaseModel

ChaosScenario = Literal["503_spike", "latency_regression", "token_leak"]


class DemoSeedResponse(BaseModel):
    """Summary returned after creating or resetting a seeded demo project."""

    project_id: uuid.UUID
    project_name: str
    http_events_seeded: int
    llm_spans_seeded: int
    incidents_seeded: int
    commits_seeded: int
    demo_api_key_prefix: str


class ChaosInjectRequest(BaseModel):
    """Payload to trigger a synthetic failure/anomaly scenario."""

    scenario: ChaosScenario


class ChaosInjectResponse(BaseModel):
    """Summary of synthetic telemetry and suspect commit injected by Chaos Mode."""

    project_id: uuid.UUID
    scenario: ChaosScenario
    http_events_injected: int
    llm_spans_injected: int
    incidents_touched: int
    suspect_commit_sha: str
    suspect_commit_message: str
