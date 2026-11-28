"""Shared pytest environment setup for backend tests."""

import os

import pytest
from cryptography.fernet import Fernet

# Configure explicit test-mode environment before importing app modules.
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "test-jwt-secret-key-with-sufficient-entropy-32-plus-chars",
)
os.environ.setdefault("ENCRYPTION_KEY", Fernet.generate_key().decode("utf-8"))
os.environ.setdefault("ENABLE_RATE_LIMITING", "false")


@pytest.fixture(autouse=True)
def _reset_rate_limiter_between_tests() -> None:
    """Keep sliding-window rate limiter isolated between tests."""
    from app.core.middleware import rate_limiter

    rate_limiter.reset()
