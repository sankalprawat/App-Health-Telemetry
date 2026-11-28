"""Batch 2 tests: atomic incident upsert, ingest truncation, chunk_text, embedding worker, demo seeder."""

import asyncio
import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.main import app
from app.models.embedding import KnowledgeEmbedding
from app.models.project import ApiKey, Project
from app.models.telemetry import Incident
from app.models.user import User
from app.services.clustering import aggregate_incident_deltas, upsert_incidents_for_batch
from app.services.demo_seeder import seed_demo_project
from app.services.embeddings import EmbeddingQueueWorker, chunk_text


@pytest.fixture
async def db_setup() -> AsyncGenerator[
    tuple[AsyncSession, async_sessionmaker[AsyncSession]], None
]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with session_factory() as session:
            yield session, session_factory
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


async def test_ingest_truncates_oversized_fields_without_422_batch_drop(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
) -> None:
    _db, _ = db_setup
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        signup = await client.post(
            "/api/v1/auth/signup",
            json={"email": "trunc@example.com", "password": "Password123!"},
        )
        headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}
        proj_id = (
            await client.post("/api/v1/projects", headers=headers, json={"name": "Trunc"})
        ).json()["id"]
        raw_key = (
            await client.post(
                f"/api/v1/projects/{proj_id}/keys",
                headers=headers,
                json={"name": "SDK"},
            )
        ).json()["raw_key"]

        resp = await client.post(
            "/api/v1/ingest",
            headers={"X-API-Key": raw_key},
            json={
                "http_events": [
                    {
                        "request_id": "req-" + ("x" * 200),
                        "method": "POST",
                        "route": "/api/" + ("a" * 400),
                        "status_code": 500,
                        "latency_ms": 120.0,
                        "error_message": "RuntimeError: " + ("e" * 6000),
                        "stack_trace": "Traceback\n" + ("s" * 20000),
                    },
                    {
                        "request_id": "valid-req",
                        "method": "GET",
                        "route": "/health",
                        "status_code": 200,
                        "latency_ms": 5.0,
                    },
                ],
                "llm_spans": [
                    {
                        "request_id": "req-" + ("y" * 200),
                        "span_id": "sp-" + ("z" * 200),
                        "gen_ai.provider.name": "openai" + ("p" * 120),
                        "gen_ai.request.model": "gpt-4o" + ("m" * 200),
                        "gen_ai.usage.input_tokens": 10,
                        "gen_ai.usage.output_tokens": 5,
                        "gen_ai.client.operation.duration": 0.2,
                        "error_message": "err-" + ("q" * 5000),
                    }
                ],
            },
        )
        assert resp.status_code == 202
        body = resp.json()
        assert body["accepted_http_events"] == 2
        assert body["accepted_llm_spans"] == 1
        assert body["incidents_touched"] == 1


async def test_atomic_batch_incident_aggregation_sorts_and_merges(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
) -> None:
    db, _ = db_setup
    user = User(email="agg@example.com", password_hash="x")
    db.add(user)
    await db.flush()
    project = Project(owner_id=user.id, name="Agg", slug="agg")
    db.add(project)
    await db.flush()

    now = datetime.now(UTC)
    deltas_1 = aggregate_incident_deltas(
        [
            ("/api/b", 500, "TimeoutError: b", "TimeoutError at b.py:1", now - timedelta(minutes=2)),
            ("/api/a", 500, "ValueError: a", "ValueError at a.py:1", now - timedelta(minutes=5)),
            ("/api/a", 500, "ValueError: a", "ValueError at a.py:9", now - timedelta(minutes=1)),
        ]
    )
    # Must be deterministically sorted by fingerprint
    assert [d.fingerprint for d in deltas_1] == sorted(d.fingerprint for d in deltas_1)
    assert len(deltas_1) == 2

    fp_map_1 = await upsert_incidents_for_batch(db, project.id, deltas_1)
    await db.commit()
    assert len(fp_map_1) == 2

    # Upsert second batch in reverse order with earlier + later timestamps
    deltas_2 = aggregate_incident_deltas(
        [
            ("/api/a", 500, "ValueError: a", "ValueError at a.py:2", now - timedelta(minutes=10)),
            ("/api/b", 500, "TimeoutError: b", "TimeoutError at b.py:3", now),
        ]
    )
    fp_map_2 = await upsert_incidents_for_batch(db, project.id, deltas_2)
    await db.commit()
    assert fp_map_2 == fp_map_1

    incidents = (
        await db.execute(select(Incident).where(Incident.project_id == project.id))
    ).scalars().all()
    by_route = {inc.route: inc for inc in incidents}
    assert by_route["/api/a"].occurrence_count == 3
    assert by_route["/api/b"].occurrence_count == 2


def test_chunk_text_splits_oversized_tokens_and_avoids_overlap_cliff() -> None:
    # 1. Single oversized token (2,200 chars) must not lose characters
    huge_token = "A" * 900 + "B" * 900 + "C" * 400
    token_chunks = chunk_text(huge_token, max_words=150, overlap_words=24, max_chars=900)
    assert len(token_chunks) == 3
    assert all(len(c) <= 900 for c in token_chunks)
    assert "".join(token_chunks) == huge_token

    # 2. Long tokens forcing max_chars trim to ~25 words must neither skip words nor explode chunks
    long_words = [f"path/to/module_{i:03d}_handler_func.py" for i in range(60)]
    chunks = chunk_text(" ".join(long_words), max_words=150, overlap_words=24, max_chars=900)
    assert len(chunks) <= 6  # No overlap-cliff explosion
    seen_words = {w for c in chunks for w in c.split(" ")}
    assert seen_words == set(long_words)  # Zero skipped words


async def test_embedding_queue_worker_deduplicates_and_embeds_off_hot_path(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db, session_factory = db_setup
    monkeypatch.setattr(
        "app.services.embeddings.embed_texts",
        lambda texts: [[0.1] * 384 for _ in texts],
    )

    user = User(email="worker@example.com", password_hash="x")
    db.add(user)
    await db.flush()
    project = Project(owner_id=user.id, name="W", slug="w")
    db.add(project)
    await db.flush()
    inc = Incident(
        project_id=project.id,
        fingerprint="fp-worker-1",
        title="RuntimeError on /api/test",
        error_type="RuntimeError",
        route="/api/test",
        sample_stack_trace="RuntimeError: boom",
    )
    db.add(inc)
    await db.commit()

    worker = EmbeddingQueueWorker(maxsize=2, batch_size=5)
    worker.start(session_factory)
    try:
        # Duplicate enqueue coalesces to 1
        enqueued = worker.enqueue_incidents([inc.id, inc.id, inc.id])
        assert enqueued == 1
        assert worker._queue is not None
        await asyncio.wait_for(worker._queue.join(), timeout=5.0)
    finally:
        await worker.stop()

    rows = (
        await db.execute(
            select(KnowledgeEmbedding).where(
                KnowledgeEmbedding.project_id == project.id,
                KnowledgeEmbedding.source_id == inc.id,
            )
        )
    ).scalars().all()
    assert len(rows) >= 1


async def test_demo_seeder_handles_multiple_api_keys_and_integrity_race(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db, _ = db_setup
    monkeypatch.setattr(
        "app.services.embeddings.embed_texts",
        lambda texts: [[0.05] * 384 for _ in texts],
    )

    user = User(email="demoreset@example.com", password_hash="x")
    db.add(user)
    await db.commit()
    await db.refresh(user)

    first = await seed_demo_project(db, user)

    # Add a second active API key to the demo project (previously caused MultipleResultsFound)
    db.add(
        ApiKey(
            project_id=first.project_id,
            name="Extra Key",
            key_prefix="aht_live_extra00",
            key_hash="a" * 64,
        )
    )
    await db.commit()

    second = await seed_demo_project(db, user)
    assert second.project_id == first.project_id

    # Verify partial unique index prevents duplicate is_demo=True projects for same owner
    dup_demo = Project(
        owner_id=user.id,
        name="Dup Demo",
        slug="dup-demo-slug",
        is_demo=True,
    )
    db.add(dup_demo)
    with pytest.raises(IntegrityError):
        await db.flush()
    await db.rollback()
