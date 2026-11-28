"""Batch 3 tests: metrics scalar queries, LLM timeseries, GitHub poller, repo purge, retention, and error resilience."""

import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.main import app
from app.models.ai_config import AiProviderConfig
from app.models.embedding import KnowledgeEmbedding
from app.models.git_commit import GitCommit
from app.models.project import Project
from app.models.telemetry import HttpEvent, Incident, LlmSpan
from app.models.user import User
from app.schemas.metrics import RouteMetricItem
from app.services.embeddings import ensure_project_knowledge_indexed
from app.services.github_poller import poll_active_projects_once, sync_project_commits
from app.services.metrics_service import get_llm_metrics
from app.services.retention import purge_expired_telemetry_once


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


async def test_llm_metrics_returns_timeseries_and_bounds_recent_spans_to_50(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
) -> None:
    db, _ = db_setup
    user = User(email="llm-ts@example.com", password_hash="x")
    db.add(user)
    await db.flush()
    project = Project(owner_id=user.id, name="LLM TS", slug="llm-ts")
    db.add(project)
    await db.flush()

    now = datetime.now(UTC)
    # Insert 65 spans with distinct request_ids across 2 time buckets
    for i in range(65):
        ts = now - timedelta(minutes=2 if i < 30 else 20)
        req_id = f"req-llm-{i}"
        db.add(
            HttpEvent(
                project_id=project.id,
                request_id=req_id,
                method="POST",
                route="/api/chat",
                status_code=200,
                latency_ms=100.0,
                timestamp=ts,
            )
        )
        db.add(
            LlmSpan(
                project_id=project.id,
                request_id=req_id,
                span_id=f"sp-{i}",
                gen_ai_provider_name="openai",
                gen_ai_request_model="gpt-4o-mini",
                gen_ai_usage_input_tokens=100,
                gen_ai_usage_output_tokens=50,
                gen_ai_client_operation_duration=0.25,
                estimated_cost_usd=Decimal("0.001000"),
                status="ok",
                timestamp=ts,
            )
        )
    await db.commit()

    res = await get_llm_metrics(db, project.id, "1h")
    assert res.total_spans == 65
    assert res.total_input_tokens == 6500
    assert res.total_output_tokens == 3250
    assert len(res.recent_spans) == 50
    assert all(s.route == "/api/chat" for s in res.recent_spans)
    assert len(res.timeseries) >= 2
    assert sum(pt.llm_tokens for pt in res.timeseries) == 9750


async def test_repo_switch_clears_etag_commits_and_commit_embeddings_only(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
) -> None:
    db, _ = db_setup
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        signup = await client.post(
            "/api/v1/auth/signup",
            json={"email": "reposwitch@example.com", "password": "Password123!"},
        )
        headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}
        proj_id = uuid.UUID(
            (
                await client.post(
                    "/api/v1/projects",
                    headers=headers,
                    json={"name": "RepoSwitch", "github_repo": "acme/old-repo"},
                )
            ).json()["id"]
        )

        # Seed etag, commit, commit embedding, and incident embedding
        proj = (await db.execute(select(Project).where(Project.id == proj_id))).scalar_one()
        proj.github_etag = 'W/"old-etag"'
        proj.last_synced_at = datetime.now(UTC)

        commit = GitCommit(
            project_id=proj_id,
            commit_sha="a" * 40,
            branch="main",
            author_name="Dev",
            message="old commit",
            committed_at=datetime.now(UTC),
        )
        db.add(commit)
        await db.flush()
        db.add(
            KnowledgeEmbedding(
                project_id=proj_id,
                source_type="commit",
                source_id=commit.id,
                chunk_index=0,
                content_text="old commit chunk",
                embedding=[0.1] * 384,
            )
        )
        inc_id = uuid.uuid4()
        db.add(
            KnowledgeEmbedding(
                project_id=proj_id,
                source_type="incident",
                source_id=inc_id,
                chunk_index=0,
                content_text="keep incident chunk",
                embedding=[0.1] * 384,
            )
        )
        await db.commit()

        # Switch github_repo -> must purge etag, old commits, and commit embeddings (keep incident)
        patch = await client.patch(
            f"/api/v1/projects/{proj_id}",
            headers=headers,
            json={"github_repo": "acme/new-repo"},
        )
        assert patch.status_code == 200
        assert patch.json()["last_synced_at"] is None

        await db.refresh(proj)
        assert proj.github_etag is None
        remaining_commits = (
            await db.execute(select(GitCommit).where(GitCommit.project_id == proj_id))
        ).scalars().all()
        assert remaining_commits == []

        remaining_embs = (
            await db.execute(
                select(KnowledgeEmbedding).where(KnowledgeEmbedding.project_id == proj_id)
            )
        ).scalars().all()
        assert len(remaining_embs) == 1
        assert remaining_embs[0].source_type == "incident"


async def test_poller_skips_demo_projects_and_handles_http_errors_and_conflicts(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
) -> None:
    db, session_factory = db_setup
    user = User(email="poll-demo@example.com", password_hash="x")
    db.add(user)
    await db.flush()

    now = datetime.now(UTC)
    demo_proj = Project(
        owner_id=user.id,
        name="Demo",
        slug="demo-1",
        is_demo=True,
        github_repo="acme/demo-shop-ai",
        last_viewed_at=now,
    )
    real_proj = Project(
        owner_id=user.id,
        name="Real",
        slug="real-1",
        is_demo=False,
        github_repo="acme/real-app",
        last_viewed_at=now,
    )
    db.add_all([demo_proj, real_proj])
    await db.commit()

    polled: list[str] = []

    def mock_gh(request: httpx.Request) -> httpx.Response:
        polled.append(request.url.path)
        return httpx.Response(200, headers={"ETag": 'W/"v1"'}, json=[])

    async with httpx.AsyncClient(transport=httpx.MockTransport(mock_gh)) as gh:
        synced = await poll_active_projects_once(session_factory, http_client=gh)
        assert synced == 1
        assert polled == ["/repos/acme/real-app/commits"]

    # Network timeout -> HTTP 502 (not unhandled 500)
    def timeout_gh(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timed out")

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_gh)) as gh_timeout:
        with pytest.raises(Exception) as exc_info:
            await sync_project_commits(db, real_proj, http_client=gh_timeout)
        assert getattr(exc_info.value, "status_code", None) == 502


async def test_invalid_fernet_token_returns_400_and_integrity_error_returns_409(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db, _ = db_setup
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        signup = await client.post(
            "/api/v1/auth/signup",
            json={"email": "invalidtok@example.com", "password": "Password123!"},
        )
        headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}
        proj_id = uuid.UUID(
            (
                await client.post(
                    "/api/v1/projects", headers=headers, json={"name": "BadKey"}
                )
            ).json()["id"]
        )

        # Store corrupted ciphertext simulating ENCRYPTION_KEY rotation
        db.add(
            AiProviderConfig(
                project_id=proj_id,
                provider_preset="openai",
                model_name="gpt-4o-mini",
                api_key_encrypted="gAAAAABcorrupted-token-bytes",
            )
        )
        await db.commit()

        resp = await client.post(
            f"/api/v1/projects/{proj_id}/diagnostics/pinpoint",
            headers=headers,
            json={"window": "24h"},
        )
        assert resp.status_code == 400
        assert "re-save" in resp.json()["detail"].lower()

        # Simulated concurrent IntegrityError on signup -> 409
        orig_commit = AsyncSession.commit

        async def fail_once_commit(self: AsyncSession) -> None:
            raise IntegrityError("INSERT INTO users", {}, Exception("UNIQUE constraint"))

        monkeypatch.setattr(AsyncSession, "commit", fail_once_commit)
        race_signup = await client.post(
            "/api/v1/auth/signup",
            json={"email": "race-user@example.com", "password": "Password123!"},
        )
        assert race_signup.status_code == 409
        monkeypatch.setattr(AsyncSession, "commit", orig_commit)


async def test_ensure_knowledge_skips_unchanged_route_anomalies_and_retention_purges(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db, session_factory = db_setup
    embed_calls = {"count": 0}

    def counting_embed(texts: list[str]) -> list[list[float]]:
        embed_calls["count"] += 1
        return [[0.2] * 384 for _ in texts]

    monkeypatch.setattr("app.services.embeddings.embed_texts", counting_embed)

    user = User(email="ret@example.com", password_hash="x")
    db.add(user)
    await db.flush()
    project = Project(owner_id=user.id, name="Ret", slug="ret")
    db.add(project)
    await db.flush()

    routes = [
        RouteMetricItem(
            route="/api/slow",
            method="GET",
            request_count=10,
            error_count=2,
            error_rate_pct=20.0,
            p50_latency_ms=400.0,
            p95_latency_ms=900.0,
            llm_span_count=0,
            llm_cost_usd=0.0,
        )
    ]
    await ensure_project_knowledge_indexed(
        db, project_id=project.id, window="24h", routes=routes, incidents=[], commits=[]
    )
    assert embed_calls["count"] == 1

    # Second call with identical route metrics -> zero re-embedding calls
    await ensure_project_knowledge_indexed(
        db, project_id=project.id, window="24h", routes=routes, incidents=[], commits=[]
    )
    assert embed_calls["count"] == 1

    # Retention cleanup removes expired rows and keeps recent ones
    now = datetime.now(UTC)
    db.add_all(
        [
            HttpEvent(
                project_id=project.id,
                request_id="old-http",
                method="GET",
                route="/old",
                status_code=200,
                latency_ms=10.0,
                timestamp=now - timedelta(days=45),
            ),
            HttpEvent(
                project_id=project.id,
                request_id="new-http",
                method="GET",
                route="/new",
                status_code=200,
                latency_ms=10.0,
                timestamp=now - timedelta(days=2),
            ),
            LlmSpan(
                project_id=project.id,
                request_id="old-http",
                span_id="old-sp",
                gen_ai_provider_name="openai",
                gen_ai_request_model="gpt-4o-mini",
                gen_ai_usage_input_tokens=10,
                gen_ai_usage_output_tokens=5,
                gen_ai_client_operation_duration=0.1,
                estimated_cost_usd=Decimal("0.000100"),
                timestamp=now - timedelta(days=45),
            ),
        ]
    )
    await db.commit()

    del_http, del_llm = await purge_expired_telemetry_once(
        session_factory, retention_days=30, batch_size=10
    )
    assert del_http == 1
    assert del_llm == 1

    remaining = (
        await db.execute(select(HttpEvent).where(HttpEvent.project_id == project.id))
    ).scalars().all()
    assert [e.request_id for e in remaining] == ["new-http"]
