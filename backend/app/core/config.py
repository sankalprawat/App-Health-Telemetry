"""Application configuration loaded via Pydantic Settings."""

import json
import logging
import secrets
from functools import lru_cache
from typing import Annotated, Literal

from cryptography.fernet import Fernet
from pydantic import PrivateAttr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

logger = logging.getLogger(__name__)

_INSECURE_JWT_DEFAULTS = frozenset(
    {
        "dev-insecure-jwt-secret-change-in-production",
        "dev-insecure-jwt-secret-change-in-prod",
        "change-this-to-a-long-random-secret-in-production",
        "changeme",
        "secret",
    }
)


def _parse_str_list(value: str | list[str]) -> list[str]:
    """Support either a JSON array or a comma-separated string."""
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return []
        if stripped.startswith("["):
            parsed = json.loads(stripped)
            if not isinstance(parsed, list):
                raise ValueError("Expected a JSON list of strings.")
            return [str(item).strip() for item in parsed if str(item).strip()]
        return [item.strip() for item in stripped.split(",") if item.strip()]
    return [str(item).strip() for item in value if str(item).strip()]


class Settings(BaseSettings):
    """Runtime settings for the AppHealthTele FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AppHealthTele API"
    APP_ENV: Literal["development", "test", "production"] = "production"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = (
        "postgresql+asyncpg://apphealth:apphealth_dev_password@localhost:5432/apphealthtele"
    )

    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    ENCRYPTION_KEY: str = ""

    CORS_ORIGINS: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    CORS_ALLOW_CREDENTIALS: bool = False

    ALLOW_PRIVATE_AI_BASE_URLS: bool = False
    ALLOWED_AI_BASE_HOSTS: Annotated[list[str], NoDecode] = []

    ENABLE_RATE_LIMITING: bool = True
    RATE_LIMIT_AUTH_PER_MINUTE: int = 20
    RATE_LIMIT_DIAGNOSTICS_PER_MINUTE: int = 20
    RATE_LIMIT_INGEST_PER_MINUTE: int = 300

    MAX_INGEST_BODY_BYTES: int = 2 * 1024 * 1024  # 2 MiB
    MAX_DEFAULT_BODY_BYTES: int = 64 * 1024  # 64 KiB

    ENABLE_GITHUB_POLLER: bool = True
    GITHUB_POLL_INTERVAL_SECONDS: int = 300

    ENABLE_RETENTION_CLEANUP: bool = True
    RETENTION_DAYS: int = 30
    RETENTION_INTERVAL_SECONDS: int = 3600

    EMBEDDING_MODEL_NAME: str = "sentence-transformers/all-MiniLM-L6-v2"
    ENABLE_AUTO_EMBEDDING: bool = True

    _ephemeral_fernet_key: bytes | None = PrivateAttr(default=None)

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        """Support either a JSON array or a comma-separated string for CORS origins."""
        return _parse_str_list(value)

    @field_validator("ALLOWED_AI_BASE_HOSTS", mode="before")
    @classmethod
    def parse_allowed_ai_hosts(cls, value: str | list[str]) -> list[str]:
        """Support either a JSON array or a comma-separated host allowlist."""
        return [host.lower() for host in _parse_str_list(value)]

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        """Enforce independent, non-default secrets in production and safe CORS settings."""
        if self.CORS_ALLOW_CREDENTIALS and "*" in self.CORS_ORIGINS:
            raise ValueError(
                "CORS_ORIGINS cannot contain '*' when CORS_ALLOW_CREDENTIALS is enabled."
            )

        jwt_key = self.JWT_SECRET_KEY.strip()
        enc_key = self.ENCRYPTION_KEY.strip()

        if self.APP_ENV == "production":
            if (
                not jwt_key
                or len(jwt_key) < 32
                or jwt_key.lower() in _INSECURE_JWT_DEFAULTS
            ):
                raise ValueError(
                    "JWT_SECRET_KEY must be set to a strong secret (>=32 chars, non-default) "
                    "when APP_ENV=production."
                )
            if not enc_key:
                raise ValueError(
                    "ENCRYPTION_KEY must be set to an independent Fernet key when APP_ENV=production."
                )
        else:
            if not jwt_key:
                jwt_key = secrets.token_urlsafe(48)
                logger.warning(
                    "JWT_SECRET_KEY not set in %s mode; using an ephemeral process-local secret.",
                    self.APP_ENV,
                )

        self.JWT_SECRET_KEY = jwt_key
        self.ENCRYPTION_KEY = enc_key

        if enc_key:
            try:
                Fernet(enc_key.encode("utf-8"))
            except Exception as exc:
                raise ValueError(
                    "ENCRYPTION_KEY must be a valid 32-byte url-safe base64 Fernet key."
                ) from exc
        else:
            self._ephemeral_fernet_key = Fernet.generate_key()
            logger.warning(
                "ENCRYPTION_KEY not set in %s mode; using an ephemeral process-local Fernet key.",
                self.APP_ENV,
            )

        return self

    def resolved_fernet_key(self) -> bytes:
        """Return the configured independent Fernet key (or ephemeral dev/test key)."""
        if self.ENCRYPTION_KEY:
            return self.ENCRYPTION_KEY.encode("utf-8")
        if self._ephemeral_fernet_key is not None:
            return self._ephemeral_fernet_key
        raise RuntimeError(
            "ENCRYPTION_KEY is not configured; cannot encrypt or decrypt secrets."
        )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
