"""Project and API Key schemas."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ProjectCreate(BaseModel):
    """Payload to create a new multi-tenant project."""

    name: str = Field(min_length=1, max_length=120)
    slug: str | None = Field(default=None, min_length=1, max_length=140, pattern=r"^[a-z0-9-]+$")
    github_repo: str | None = Field(default=None, max_length=255)
    github_branch: str = Field(default="main", min_length=1, max_length=120)
    github_pat: str | None = Field(default=None, max_length=500)


class ProjectUpdate(BaseModel):
    """Payload to update project metadata or GitHub settings."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    github_repo: str | None = Field(default=None, max_length=255)
    github_branch: str | None = Field(default=None, min_length=1, max_length=120)
    github_pat: str | None = Field(default=None, max_length=500)


class ProjectRead(BaseModel):
    """Project representation safe for client responses (never leaks encrypted PAT)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_id: uuid.UUID
    name: str
    slug: str
    is_demo: bool
    github_repo: str | None
    github_branch: str
    has_github_pat: bool
    last_synced_at: datetime | None
    created_at: datetime


class ApiKeyCreate(BaseModel):
    """Payload to generate a new project ingest API key."""

    name: str = Field(min_length=1, max_length=100)


class ApiKeyRead(BaseModel):
    """Stored API key metadata (never exposes key_hash or plaintext key)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    key_prefix: str
    last_used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class ApiKeyCreatedResponse(ApiKeyRead):
    """One-time response when creating an API key, including the plaintext secret."""

    raw_key: str
