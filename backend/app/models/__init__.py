"""ORM model registry for SQLAlchemy metadata & Alembic discovery."""

from app.core.database import Base
from app.models.ai_config import AiProviderConfig
from app.models.embedding import KnowledgeEmbedding
from app.models.git_commit import GitCommit
from app.models.project import ApiKey, Project
from app.models.telemetry import HttpEvent, Incident, LlmSpan
from app.models.user import User

__all__ = [
    "Base",
    "User",
    "Project",
    "ApiKey",
    "Incident",
    "HttpEvent",
    "LlmSpan",
    "GitCommit",
    "KnowledgeEmbedding",
    "AiProviderConfig",
]
