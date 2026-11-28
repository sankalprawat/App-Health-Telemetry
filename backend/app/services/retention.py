"""Bounded-batch telemetry retention cleanup service for http_events and llm_spans."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.telemetry import HttpEvent, LlmSpan

logger = logging.getLogger(__name__)


async def _delete_expired_in_batches(
    session_factory: async_sessionmaker[AsyncSession],
    model_cls: type[HttpEvent] | type[LlmSpan],
    *,
    cutoff: datetime,
    batch_size: int = 5000,
    max_batches: int = 20,
) -> int:
    deleted_total = 0
    for _ in range(max_batches):
        async with session_factory() as db:
            ids = list(
                (
                    await db.execute(
                        select(model_cls.id)
                        .where(model_cls.timestamp < cutoff)
                        .limit(batch_size)
                    )
                )
                .scalars()
                .all()
            )
            if not ids:
                break
            result = await db.execute(delete(model_cls).where(model_cls.id.in_(ids)))
            await db.commit()
            deleted_total += int(result.rowcount or len(ids))
            if len(ids) < batch_size:
                break
        await asyncio.sleep(0)
    return deleted_total


async def purge_expired_telemetry_once(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    retention_days: int = 30,
    batch_size: int = 5000,
) -> tuple[int, int]:
    """Delete http_events and llm_spans older than retention_days in bounded chunks."""
    if retention_days <= 0:
        return 0, 0

    cutoff = datetime.now(UTC) - timedelta(days=retention_days)
    deleted_http = await _delete_expired_in_batches(
        session_factory, HttpEvent, cutoff=cutoff, batch_size=batch_size
    )
    deleted_llm = await _delete_expired_in_batches(
        session_factory, LlmSpan, cutoff=cutoff, batch_size=batch_size
    )
    if deleted_http or deleted_llm:
        logger.info(
            "Telemetry retention purged %d http_events and %d llm_spans older than %d days.",
            deleted_http,
            deleted_llm,
            retention_days,
        )
    return deleted_http, deleted_llm


async def retention_cleanup_loop(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    retention_days: int = 30,
    interval_seconds: int = 3600,
) -> None:
    """Background loop periodically pruning expired telemetry rows."""
    while True:
        try:
            await asyncio.sleep(interval_seconds)
            await purge_expired_telemetry_once(
                session_factory, retention_days=retention_days
            )
        except asyncio.CancelledError:
            break
        except Exception:
            logger.exception("Unexpected error in telemetry retention cleanup loop.")
