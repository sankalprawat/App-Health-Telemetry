"""Git commit and GitHub sync schemas."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class GitCommitRead(BaseModel):
    """Serialized Git commit metadata and lazy diff summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    commit_sha: str
    branch: str
    author_name: str
    message: str
    diff_summary: str | None
    files_changed: list[dict[str, Any]] | dict[str, Any] | None
    committed_at: datetime


class GitSyncResponse(BaseModel):
    """Summary returned after a conditional GitHub commit sync."""

    synced_count: int
    not_modified: bool
    etag: str | None
    last_synced_at: datetime | None
    commits: list[GitCommitRead]
