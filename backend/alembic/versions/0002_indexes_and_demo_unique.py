"""Add composite query indexes and partial unique index for demo projects.

Revision ID: 0002_indexes_and_demo_unique
Revises: 0001_initial_schema
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_indexes_and_demo_unique"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create composite indexes for incidents, embeddings, commits, and single demo per owner."""
    op.create_index(
        "ix_http_events_project_incident_ts",
        "http_events",
        ["project_id", "incident_id", "timestamp"],
        unique=False,
    )
    op.create_index(
        "ix_knowledge_embeddings_project_source_id",
        "knowledge_embeddings",
        ["project_id", "source_type", "source_id"],
        unique=False,
    )
    op.create_index(
        "ix_git_commits_project_committed_at",
        "git_commits",
        ["project_id", "committed_at"],
        unique=False,
    )
    op.create_index(
        "uq_projects_owner_demo",
        "projects",
        ["owner_id"],
        unique=True,
        postgresql_where=sa.text("is_demo = true"),
    )


def downgrade() -> None:
    """Drop indexes added in revision 0002."""
    op.drop_index("uq_projects_owner_demo", table_name="projects")
    op.drop_index("ix_git_commits_project_committed_at", table_name="git_commits")
    op.drop_index(
        "ix_knowledge_embeddings_project_source_id", table_name="knowledge_embeddings"
    )
    op.drop_index("ix_http_events_project_incident_ts", table_name="http_events")
