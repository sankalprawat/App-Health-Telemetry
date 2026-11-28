"""Phase 2 integration tests for /ingest, clustering, metrics, and incidents."""

import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.main import app
from app.models.project import ApiKey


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


async def _setup_project_with_key(
    client: AsyncClient, email: str, project_name: str
) -> tuple[dict[str, str], str, str, str]:
    """Sign up user, create project, and mint an API key."""
    signup = await client.post(
        "/api/v1/auth/signup",
        json={"email": email, "password": "Password123!"},
    )
    assert signup.status_code == 201
    jwt_headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}

    proj = await client.post(
        "/api/v1/projects", headers=jwt_headers, json={"name": project_name}
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    key = await client.post(
        f"/api/v1/projects/{project_id}/keys",
        headers=jwt_headers,
        json={"name": "SDK Key"},
    )
    assert key.status_code == 201
    key_data = key.json()
    return jwt_headers, project_id, key_data["id"], key_data["raw_key"]


async def test_ingest_auth_headers_revocation_and_last_used(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    # Missing key -> 401
    assert (
        await client.post("/api/v1/ingest", json={"http_events": [], "llm_spans": []})
    ).status_code == 401

    # Invalid key -> 401
    assert (
        await client.post(
            "/api/v1/ingest",
            headers={"X-API-Key": "aht_live_invalid"},
            json={"http_events": [], "llm_spans": []},
        )
    ).status_code == 401

    jwt_headers, project_id, key_id, raw_key = await _setup_project_with_key(
        client, "ingest-auth@example.com", "Auth Service"
    )

    # X-API-Key works
    resp1 = await client.post(
        "/api/v1/ingest",
        headers={"X-API-Key": raw_key},
        json={
            "http_events": [
                {
                    "request_id": "req-1",
                    "method": "get",
                    "route": "/healthz",
                    "status_code": 200,
                    "latency_ms": 12.5,
                }
            ]
        },
    )
    assert resp1.status_code == 202
    assert resp1.json()["accepted_http_events"] == 1

    # Authorization: Bearer <api_key> also works
    resp2 = await client.post(
        "/api/v1/ingest",
        headers={"Authorization": f"Bearer {raw_key}"},
        json={"http_events": [], "llm_spans": []},
    )
    assert resp2.status_code == 202

    stored_key = (
        await db_session.execute(select(ApiKey).where(ApiKey.id == uuid.UUID(key_id)))
    ).scalar_one()
    assert stored_key.last_used_at is not None

    # Revoke key -> 401
    del_resp = await client.delete(
        f"/api/v1/projects/{project_id}/keys/{key_id}", headers=jwt_headers
    )
    assert del_resp.status_code == 204
    assert (
        await client.post(
            "/api/v1/ingest",
            headers={"X-API-Key": raw_key},
            json={"http_events": []},
        )
    ).status_code == 401


async def test_incident_clustering_deduplication_and_status_lifecycle(
    client: AsyncClient,
) -> None:
    jwt_headers, project_id, _, raw_key = await _setup_project_with_key(
        client, "cluster@example.com", "Checkout API"
    )

    now = datetime.now(UTC)
    trace_1 = (
        'Traceback (most recent call last):\n'
        '  File "/app/payments.py", line 42, in charge\n'
        '    raise TimeoutError("Stripe gateway timed out at 0x7f9a1234abcd")\n'
        'TimeoutError: Stripe gateway timed out'
    )
    trace_2 = (
        'Traceback (most recent call last):\n'
        '  File "/app/payments.py", line 99, in charge\n'
        '    raise TimeoutError("Stripe gateway timed out at 0x7f9a9999ef01")\n'
        'TimeoutError: Stripe gateway timed out'
    )

    # 3 equivalent 500s with varying line numbers/addresses + 1 distinct 502 on another route
    resp = await client.post(
        "/api/v1/ingest",
        headers={"X-API-Key": raw_key},
        json={
            "http_events": [
                {
                    "request_id": "r1",
                    "method": "POST",
                    "route": "/api/checkout",
                    "status_code": 500,
                    "latency_ms": 510.0,
                    "error_message": "TimeoutError: Stripe gateway timed out",
                    "stack_trace": trace_1,
                    "timestamp": (now - timedelta(minutes=5)).isoformat(),
                },
                {
                    "request_id": "r2",
                    "method": "POST",
                    "route": "/api/checkout",
                    "status_code": 500,
                    "latency_ms": 520.0,
                    "error_message": "TimeoutError: Stripe gateway timed out",
                    "stack_trace": trace_2,
                    "timestamp": (now - timedelta(minutes=4)).isoformat(),
                },
                {
                    "request_id": "r3",
                    "method": "POST",
                    "route": "/api/checkout",
                    "status_code": 500,
                    "latency_ms": 530.0,
                    "error_message": "TimeoutError: Stripe gateway timed out",
                    "stack_trace": trace_1,
                    "timestamp": (now - timedelta(minutes=3)).isoformat(),
                },
                {
                    "request_id": "r4",
                    "method": "GET",
                    "route": "/api/inventory",
                    "status_code": 502,
                    "latency_ms": 310.0,
                    "error_message": "BadGatewayError: Redis unavailable",
                    "timestamp": (now - timedelta(minutes=2)).isoformat(),
                },
            ],
            "llm_spans": [
                {
                    "request_id": "r1",
                    "gen_ai.provider.name": "openai",
                    "gen_ai.request.model": "gpt-4o-mini",
                    "gen_ai.usage.input_tokens": 1000,
                    "gen_ai.usage.output_tokens": 250,
                    "gen_ai.client.operation.duration": 0.48,
                }
            ],
        },
    )
    assert resp.status_code == 202
    assert resp.json()["incidents_touched"] == 2

    incidents_resp = await client.get(
        f"/api/v1/projects/{project_id}/incidents", headers=jwt_headers
    )
    assert incidents_resp.status_code == 200
    incidents = incidents_resp.json()
    assert len(incidents) == 2

    checkout_inc = next(i for i in incidents if i["route"] == "/api/checkout")
    inv_inc = next(i for i in incidents if i["route"] == "/api/inventory")
    assert checkout_inc["occurrence_count"] == 3
    assert checkout_inc["error_type"] == "TimeoutError"
    assert inv_inc["occurrence_count"] == 1

    # Inspect incident detail & linked LLM span via request_id r1
    detail = await client.get(
        f"/api/v1/projects/{project_id}/incidents/{checkout_inc['id']}",
        headers=jwt_headers,
    )
    assert detail.status_code == 200
    detail_data = detail.json()
    assert len(detail_data["recent_events"]) == 3
    assert len(detail_data["linked_llm_spans"]) == 1
    assert detail_data["linked_llm_spans"][0]["route"] == "/api/checkout"

    # Mark checkout incident resolved, then send recurring error -> reopens
    patch_res = await client.patch(
        f"/api/v1/projects/{project_id}/incidents/{checkout_inc['id']}",
        headers=jwt_headers,
        json={"status": "resolved"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "resolved"

    # Mark inventory incident ignored, then send recurring error -> stays ignored
    patch_ign = await client.patch(
        f"/api/v1/projects/{project_id}/incidents/{inv_inc['id']}",
        headers=jwt_headers,
        json={"status": "ignored"},
    )
    assert patch_ign.status_code == 200
    assert patch_ign.json()["status"] == "ignored"

    await client.post(
        "/api/v1/ingest",
        headers={"X-API-Key": raw_key},
        json={
            "http_events": [
                {
                    "request_id": "r5",
                    "method": "POST",
                    "route": "/api/checkout",
                    "status_code": 500,
                    "latency_ms": 505.0,
                    "error_message": "TimeoutError: Stripe gateway timed out",
                    "stack_trace": trace_2,
                },
                {
                    "request_id": "r6",
                    "method": "GET",
                    "route": "/api/inventory",
                    "status_code": 502,
                    "latency_ms": 305.0,
                    "error_message": "BadGatewayError: Redis unavailable",
                },
            ]
        },
    )

    after_list = (
        await client.get(
            f"/api/v1/projects/{project_id}/incidents", headers=jwt_headers
        )
    ).json()
    after_checkout = next(i for i in after_list if i["id"] == checkout_inc["id"])
    after_inv = next(i for i in after_list if i["id"] == inv_inc["id"])
    assert after_checkout["status"] == "open"
    assert after_checkout["occurrence_count"] == 4
    assert after_inv["status"] == "ignored"
    assert after_inv["occurrence_count"] == 2


async def test_metrics_rollups_otel_cost_and_tenant_isolation(
    client: AsyncClient,
) -> None:
    alice_headers, alice_proj, _, alice_key = await _setup_project_with_key(
        client, "metrics-alice@example.com", "Alice App"
    )
    bob_headers, bob_proj, _, _ = await _setup_project_with_key(
        client, "metrics-bob@example.com", "Bob App"
    )

    now = datetime.now(UTC)
    ingest_resp = await client.post(
        "/api/v1/ingest",
        headers={"X-API-Key": alice_key},
        json={
            "http_events": [
                {
                    "request_id": "a1",
                    "method": "POST",
                    "route": "/api/chat",
                    "status_code": 200,
                    "latency_ms": 100.0,
                    "timestamp": (now - timedelta(minutes=10)).isoformat(),
                },
                {
                    "request_id": "a2",
                    "method": "POST",
                    "route": "/api/chat",
                    "status_code": 200,
                    "latency_ms": 200.0,
                    "timestamp": (now - timedelta(minutes=8)).isoformat(),
                },
                {
                    "request_id": "a3",
                    "method": "POST",
                    "route": "/api/chat",
                    "status_code": 400,
                    "latency_ms": 300.0,
                    "timestamp": (now - timedelta(minutes=6)).isoformat(),
                },
                {
                    "request_id": "a4",
                    "method": "GET",
                    "route": "/api/users",
                    "status_code": 500,
                    "latency_ms": 400.0,
                    "error_message": "DatabaseError: pool exhausted",
                    "timestamp": (now - timedelta(minutes=4)).isoformat(),
                },
            ],
            "llm_spans": [
                {
                    "request_id": "a1",
                    "gen_ai.provider.name": "openai",
                    "gen_ai.request.model": "gpt-4o",
                    "gen_ai.usage.input_tokens": 1000000,
                    "gen_ai.usage.output_tokens": 500000,
                    "gen_ai.client.operation.duration": 1.2,
                    "timestamp": (now - timedelta(minutes=10)).isoformat(),
                },
                {
                    "request_id": "a2",
                    "gen_ai.provider.name": "anthropic",
                    "gen_ai.request.model": "claude-3-5-sonnet-latest",
                    "gen_ai.usage.input_tokens": 2000,
                    "gen_ai.usage.output_tokens": 1000,
                    "gen_ai.client.operation.duration": 0.9,
                    "status": "error",
                    "error_message": "rate_limit",
                    "timestamp": (now - timedelta(minutes=8)).isoformat(),
                },
            ],
        },
    )
    assert ingest_resp.status_code == 202

    overview = await client.get(
        f"/api/v1/projects/{alice_proj}/metrics/overview?window=1h",
        headers=alice_headers,
    )
    assert overview.status_code == 200
    ov = overview.json()
    assert ov["total_requests"] == 4
    assert ov["error_4xx_count"] == 1
    assert ov["error_5xx_count"] == 1
    assert ov["error_rate_pct"] == 50.0
    assert ov["p50_latency_ms"] == 250.0
    assert ov["p95_latency_ms"] == 385.0
    assert ov["open_incidents_count"] == 1
    assert ov["total_llm_spans"] == 2
    assert ov["total_input_tokens"] == 1002000
    assert ov["total_output_tokens"] == 501000
    # gpt-4o: 1M*2.50 + 0.5M*10.00 = 7.50; claude-3-5-sonnet: 0.002*3.00 + 0.001*15.00 = 0.021
    assert ov["total_llm_cost_usd"] == pytest.approx(7.521, abs=1e-5)
    assert len(ov["timeseries"]) >= 1

    routes = await client.get(
        f"/api/v1/projects/{alice_proj}/metrics/routes?window=1h",
        headers=alice_headers,
    )
    assert routes.status_code == 200
    route_items = routes.json()
    chat_route = next(r for r in route_items if r["route"] == "/api/chat")
    assert chat_route["request_count"] == 3
    assert chat_route["llm_span_count"] == 2
    assert chat_route["llm_cost_usd"] == pytest.approx(7.521, abs=1e-5)

    llm_resp = await client.get(
        f"/api/v1/projects/{alice_proj}/metrics/llm?window=1h",
        headers=alice_headers,
    )
    assert llm_resp.status_code == 200
    llm_data = llm_resp.json()
    assert len(llm_data["by_model"]) == 2
    assert all(span["route"] == "/api/chat" for span in llm_data["recent_spans"])

    # Bob's project has zero events and Bob gets 404 on Alice's metrics/incidents
    bob_ov = await client.get(
        f"/api/v1/projects/{bob_proj}/metrics/overview?window=1h",
        headers=bob_headers,
    )
    assert bob_ov.status_code == 200
    assert bob_ov.json()["total_requests"] == 0
    assert (
        await client.get(
            f"/api/v1/projects/{alice_proj}/metrics/overview", headers=bob_headers
        )
    ).status_code == 404
    assert (
        await client.get(
            f"/api/v1/projects/{alice_proj}/incidents", headers=bob_headers
        )
    ).status_code == 404
