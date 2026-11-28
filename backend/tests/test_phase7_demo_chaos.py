"""Phase 7 tests for one-click Demo seeding, Chaos Mode injectors, and tenant isolation."""

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.main import app


@pytest.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Create an isolated in-memory SQLite async database per test."""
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
            yield session
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Return an HTTPX AsyncClient wired to the FastAPI app."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client


async def test_demo_seed_idempotent_reset_and_chaos_scenarios(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "app.services.embeddings.embed_texts",
        lambda texts: [[0.05] * 384 for _ in texts],
    )

    alice = await client.post(
        "/api/v1/auth/signup",
        json={"email": "demo-alice@example.com", "password": "Password123!"},
    )
    bob = await client.post(
        "/api/v1/auth/signup",
        json={"email": "demo-bob@example.com", "password": "Password123!"},
    )
    alice_headers = {"Authorization": f"Bearer {alice.json()['access_token']}"}
    bob_headers = {"Authorization": f"Bearer {bob.json()['access_token']}"}

    # First seed creates demo project + baseline telemetry
    seed1 = await client.post("/api/v1/demo/seed", headers=alice_headers)
    assert seed1.status_code == 200
    seed_data = seed1.json()
    project_id = seed_data["project_id"]
    assert seed_data["http_events_seeded"] == 144
    assert seed_data["llm_spans_seeded"] == 36
    assert seed_data["commits_seeded"] == 2
    assert seed_data["incidents_seeded"] >= 1
    assert seed_data["demo_api_key_prefix"].startswith("aht_live_")

    # Second seed idempotently resets the same demo project
    seed2 = await client.post("/api/v1/demo/seed", headers=alice_headers)
    assert seed2.status_code == 200
    assert seed2.json()["project_id"] == project_id

    projects = (await client.get("/api/v1/projects", headers=alice_headers)).json()
    assert len(projects) == 1
    assert projects[0]["is_demo"] is True

    # Bob cannot trigger chaos on Alice's demo project
    assert (
        await client.post(
            f"/api/v1/projects/{project_id}/chaos",
            headers=bob_headers,
            json={"scenario": "503_spike"},
        )
    ).status_code == 404

    # Trigger 503_spike
    chaos_503 = await client.post(
        f"/api/v1/projects/{project_id}/chaos",
        headers=alice_headers,
        json={"scenario": "503_spike"},
    )
    assert chaos_503.status_code == 200
    assert chaos_503.json()["http_events_injected"] == 18
    assert chaos_503.json()["incidents_touched"] == 1

    # Trigger latency_regression
    chaos_lat = await client.post(
        f"/api/v1/projects/{project_id}/chaos",
        headers=alice_headers,
        json={"scenario": "latency_regression"},
    )
    assert chaos_lat.status_code == 200
    assert chaos_lat.json()["http_events_injected"] == 16

    # Trigger token_leak
    chaos_tok = await client.post(
        f"/api/v1/projects/{project_id}/chaos",
        headers=alice_headers,
        json={"scenario": "token_leak"},
    )
    assert chaos_tok.status_code == 200
    assert chaos_tok.json()["llm_spans_injected"] == 12

    # Verify metrics, incidents, and commits reflect all 3 chaos injections
    overview = (
        await client.get(
            f"/api/v1/projects/{project_id}/metrics/overview?window=24h",
            headers=alice_headers,
        )
    ).json()
    assert overview["total_requests"] == 144 + 18 + 16 + 12
    assert overview["total_llm_spans"] == 36 + 12
    assert overview["error_5xx_count"] >= 20
    assert overview["total_llm_cost_usd"] > 0.5

    commits = (
        await client.get(
            f"/api/v1/projects/{project_id}/git/commits?window=24h",
            headers=alice_headers,
        )
    ).json()
    assert len(commits) == 5  # 2 baseline + 3 chaos suspect commits
