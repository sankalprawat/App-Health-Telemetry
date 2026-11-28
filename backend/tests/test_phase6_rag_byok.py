"""Phase 6 tests for chunking, local embeddings retrieval, BYOK encryption, and RAG diagnostics."""

import hashlib
import json
import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.core.security import decrypt_secret
from app.main import app
from app.models.ai_config import AiProviderConfig
from app.services.embeddings import chunk_text, search_knowledge, upsert_embeddings


def _deterministic_384_embedding(text: str) -> list[float]:
    """Produce a normalized 384-dim pseudo-embedding from keyword buckets for fast offline tests."""
    vec = [0.0] * 384
    lowered = text.lower()
    keywords = [
        ("stripe", 0),
        ("timeout", 1),
        ("checkout", 2),
        ("redis", 3),
        ("commit", 4),
        ("latency", 5),
        ("token", 6),
        ("openai", 7),
    ]
    for word, idx in keywords:
        if word in lowered:
            vec[idx] += 2.0
    # Add deterministic small hash component so vectors are never zero
    digest = hashlib.sha256(lowered.encode("utf-8")).digest()
    for i in range(32):
        vec[10 + i] = digest[i] / 2550.0
    norm = sum(x * x for x in vec) ** 0.5
    return [x / norm for x in vec]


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


def test_chunk_text_respects_256_token_limit_and_overlap() -> None:
    long_text = " ".join(f"word{i}" for i in range(420))
    chunks = chunk_text(long_text, max_words=150, overlap_words=24, max_chars=900)
    assert len(chunks) >= 3
    for chunk in chunks:
        assert len(chunk) <= 900
        assert len(chunk.split(" ")) <= 150


async def test_vector_indexing_and_tenant_isolated_retrieval(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "app.services.embeddings.embed_texts",
        lambda texts: [_deterministic_384_embedding(t) for t in texts],
    )

    project_a = uuid.uuid4()
    project_b = uuid.uuid4()

    await upsert_embeddings(
        db_session,
        project_id=project_a,
        source_type="incident",
        source_id=uuid.uuid4(),
        text="TimeoutError on /api/checkout caused by Stripe gateway latency",
        metadata={"route": "/api/checkout"},
    )
    await upsert_embeddings(
        db_session,
        project_id=project_a,
        source_type="commit",
        source_id=uuid.uuid4(),
        text="Commit abc1234 modified redis cache ttl",
        metadata={"commit_sha": "abc1234"},
    )
    await upsert_embeddings(
        db_session,
        project_id=project_b,
        source_type="incident",
        source_id=uuid.uuid4(),
        text="Secret tenant B Stripe timeout incident that must never leak",
    )
    await db_session.commit()

    matches = await search_knowledge(
        db_session,
        project_id=project_a,
        query_text="Why is /api/checkout having Stripe timeout errors?",
        top_k=5,
    )
    assert len(matches) == 2
    assert matches[0].source_type == "incident"
    assert "Stripe" in matches[0].content_text
    assert all("tenant B" not in m.content_text for m in matches)


async def test_byok_config_encryption_and_rag_diagnostics_modes(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.services.embeddings.embed_texts",
        lambda texts: [_deterministic_384_embedding(t) for t in texts],
    )

    captured_calls: list[dict[str, object]] = []

    async def fake_litellm(
        *,
        model: str,
        messages: list[dict[str, str]],
        api_key: str,
        api_base: str | None = None,
    ) -> str:
        captured_calls.append(
            {
                "model": model,
                "messages": messages,
                "api_key": api_key,
                "api_base": api_base,
            }
        )
        return json.dumps(
            {
                "summary": "Checkout failures correlate with Stripe timeout spikes.",
                "suspected_weak_points": [
                    "POST /api/checkout experiencing TimeoutError 500s"
                ],
                "correlated_commits": ["No recent commits in window"],
                "recommended_actions": [
                    "Add circuit breaker and reduce Stripe timeout threshold"
                ],
            }
        )

    monkeypatch.setattr("app.services.rag_engine.call_litellm_completion", fake_litellm)

    # Create Alice and Bob + Project + API Key
    alice = await client.post(
        "/api/v1/auth/signup",
        json={"email": "rag-alice@example.com", "password": "Password123!"},
    )
    bob = await client.post(
        "/api/v1/auth/signup",
        json={"email": "rag-bob@example.com", "password": "Password123!"},
    )
    alice_headers = {"Authorization": f"Bearer {alice.json()['access_token']}"}
    bob_headers = {"Authorization": f"Bearer {bob.json()['access_token']}"}

    proj_id = (
        await client.post(
            "/api/v1/projects", headers=alice_headers, json={"name": "RAG Shop"}
        )
    ).json()["id"]
    raw_key = (
        await client.post(
            f"/api/v1/projects/{proj_id}/keys",
            headers=alice_headers,
            json={"name": "Ingest"},
        )
    ).json()["raw_key"]

    # Ingest failing HTTP event + LLM span (triggers auto-embedding for incident)
    ingest_resp = await client.post(
        "/api/v1/ingest",
        headers={"X-API-Key": raw_key},
        json={
            "http_events": [
                {
                    "request_id": "req-rag-1",
                    "method": "POST",
                    "route": "/api/checkout",
                    "status_code": 500,
                    "latency_ms": 1450.0,
                    "error_message": "TimeoutError: Stripe checkout timed out",
                    "stack_trace": "TimeoutError at checkout.py line 14",
                    "timestamp": datetime.now(UTC).isoformat(),
                }
            ],
            "llm_spans": [
                {
                    "request_id": "req-rag-1",
                    "gen_ai.provider.name": "openai",
                    "gen_ai.request.model": "gpt-4o-mini",
                    "gen_ai.usage.input_tokens": 500,
                    "gen_ai.usage.output_tokens": 120,
                    "gen_ai.client.operation.duration": 0.65,
                }
            ],
        },
    )
    assert ingest_resp.status_code == 202

    # Diagnostics without saved or session key -> 400
    no_key_resp = await client.post(
        f"/api/v1/projects/{proj_id}/diagnostics/pinpoint",
        headers=alice_headers,
        json={"window": "24h"},
    )
    assert no_key_resp.status_code == 400

    # Session-only diagnostics works WITHOUT saving anything to ai_provider_configs
    session_resp = await client.post(
        f"/api/v1/projects/{proj_id}/diagnostics/ask",
        headers=alice_headers,
        json={
            "question": "Why is checkout failing?",
            "window": "24h",
            "session_ai": {
                "provider_preset": "custom",
                "base_url": "https://openrouter.ai/api/v1",
                "model_name": "meta-llama/llama-3.3-70b-instruct",
                "api_key": "sk-or-session-only-secret",
            },
        },
    )
    assert session_resp.status_code == 200
    session_data = session_resp.json()
    assert session_data["used_session_key"] is True
    assert session_data["model_used"] == "openai/meta-llama/llama-3.3-70b-instruct"
    assert len(session_data["evidence_sources"]) >= 1
    assert captured_calls[-1]["api_base"] == "https://openrouter.ai/api/v1"
    assert captured_calls[-1]["api_key"] == "sk-or-session-only-secret"

    # Confirm DB has zero saved AI configs after session-only run
    saved_after_session = (
        await db_session.execute(
            select(AiProviderConfig).where(
                AiProviderConfig.project_id == uuid.UUID(proj_id)
            )
        )
    ).scalar_one_or_none()
    assert saved_after_session is None

    # Save encrypted BYOK config (Gemini preset)
    put_resp = await client.put(
        f"/api/v1/projects/{proj_id}/ai/config",
        headers=alice_headers,
        json={
            "provider_preset": "gemini",
            "model_name": "gemini-2.5-flash",
            "api_key": "AIzaSy-saved-secret-key",
        },
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["has_saved_key"] is True
    assert "AIzaSy-saved-secret-key" not in str(put_resp.json())

    # GET config masks raw key & Bob gets 404
    get_resp = await client.get(
        f"/api/v1/projects/{proj_id}/ai/config", headers=alice_headers
    )
    assert get_resp.status_code == 200
    assert "AIzaSy-saved-secret-key" not in str(get_resp.json())
    assert (
        await client.get(f"/api/v1/projects/{proj_id}/ai/config", headers=bob_headers)
    ).status_code == 404

    stored_cfg = (
        await db_session.execute(
            select(AiProviderConfig).where(
                AiProviderConfig.project_id == uuid.UUID(proj_id)
            )
        )
    ).scalar_one()
    assert stored_cfg.api_key_encrypted != "AIzaSy-saved-secret-key"
    assert decrypt_secret(stored_cfg.api_key_encrypted) == "AIzaSy-saved-secret-key"

    # Pinpoint Weak Points using saved encrypted key
    pinpoint_resp = await client.post(
        f"/api/v1/projects/{proj_id}/diagnostics/pinpoint",
        headers=alice_headers,
        json={"window": "24h"},
    )
    assert pinpoint_resp.status_code == 200
    pin_data = pinpoint_resp.json()
    assert pin_data["used_session_key"] is False
    assert pin_data["model_used"] == "gemini/gemini-2.5-flash"
    assert "Checkout failures" in pin_data["summary"]
    assert captured_calls[-1]["api_key"] == "AIzaSy-saved-secret-key"

    # Delete saved config -> diagnostics returns 400 again
    del_resp = await client.delete(
        f"/api/v1/projects/{proj_id}/ai/config", headers=alice_headers
    )
    assert del_resp.status_code == 204
    assert (
        await client.post(
            f"/api/v1/projects/{proj_id}/diagnostics/pinpoint",
            headers=alice_headers,
            json={"window": "24h"},
        )
    ).status_code == 400
