"""Async SQLAlchemy engine, session factory, and declarative base."""

import ssl
from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings

_CLOUD_SSL_HOSTS = ("supabase.co", "supabase.com", "neon.tech", "render.com")


class Base(DeclarativeBase):
    """Base class for all ORM models."""


def build_async_engine_args(raw_url: str) -> tuple[str, dict[str, Any]]:
    """Normalize DB URLs and apply Supabase PgBouncer & SSL safeguards for asyncpg."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    if not url.startswith("postgresql+asyncpg://"):
        return url, {}

    parsed = urlparse(url)
    sslmode = ""
    pgbouncer = ""
    filtered_query: list[tuple[str, str]] = []

    for key, val in parse_qsl(parsed.query, keep_blank_values=True):
        lowered = key.lower()
        if lowered == "sslmode":
            sslmode = val.strip().lower()
        elif lowered == "pgbouncer":
            pgbouncer = val.strip().lower()
        else:
            filtered_query.append((key, val))

    normalized_url = urlunparse(parsed._replace(query=urlencode(filtered_query)))
    hostname = (parsed.hostname or "").lower()
    is_cloud_host = any(host in hostname for host in _CLOUD_SSL_HOSTS)

    connect_args: dict[str, Any] = {}
    if sslmode == "verify-full":
        ssl_ctx = ssl.create_default_context()
        ssl_ctx.check_hostname = True
        ssl_ctx.verify_mode = ssl.CERT_REQUIRED
        connect_args["ssl"] = ssl_ctx
    elif sslmode == "verify-ca":
        ssl_ctx = ssl.create_default_context()
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_REQUIRED
        connect_args["ssl"] = ssl_ctx
    elif sslmode in ("require", "prefer") or (
        is_cloud_host and sslmode != "disable"
    ):
        connect_args["ssl"] = "require"

    # Supabase pooler / PgBouncer rejects asyncpg prepared statement caching
    if "supabase" in hostname or parsed.port == 6543 or pgbouncer == "true":
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0

    engine_kwargs: dict[str, Any] = {"pool_pre_ping": True}
    if connect_args:
        engine_kwargs["connect_args"] = connect_args

    return normalized_url, engine_kwargs


settings = get_settings()
_db_url, _engine_kwargs = build_async_engine_args(settings.DATABASE_URL)
engine = create_async_engine(_db_url, echo=False, future=True, **_engine_kwargs)
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Yield an async database session per request."""
    async with AsyncSessionLocal() as session:
        yield session
