"""FastAPI application entrypoint."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.middleware import MaxBodySizeMiddleware, RateLimitMiddleware
from app.services.embeddings import embedding_worker
from app.services.github_poller import github_poller_loop
from app.services.retention import retention_cleanup_loop

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Validate security config, start background workers, and cancel cleanly on exit."""
    runtime_settings = get_settings()
    if runtime_settings.ENABLE_AUTO_EMBEDDING:
        embedding_worker.start(AsyncSessionLocal)

    poller_task: asyncio.Task[None] | None = None
    if runtime_settings.ENABLE_GITHUB_POLLER:
        poller_task = asyncio.create_task(
            github_poller_loop(
                AsyncSessionLocal,
                interval_seconds=runtime_settings.GITHUB_POLL_INTERVAL_SECONDS,
            )
        )

    retention_task: asyncio.Task[None] | None = None
    if runtime_settings.ENABLE_RETENTION_CLEANUP and runtime_settings.RETENTION_DAYS > 0:
        retention_task = asyncio.create_task(
            retention_cleanup_loop(
                AsyncSessionLocal,
                retention_days=runtime_settings.RETENTION_DAYS,
                interval_seconds=runtime_settings.RETENTION_INTERVAL_SECONDS,
            )
        )
    try:
        yield
    finally:
        await embedding_worker.stop()
        for task in (poller_task, retention_task):
            if task is not None:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(RateLimitMiddleware)
app.add_middleware(MaxBodySizeMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=settings.CORS_ALLOW_CREDENTIALS,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)
