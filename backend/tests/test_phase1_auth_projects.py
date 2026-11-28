"""Phase 1 integration tests for health, auth, tenant isolation, API keys, and encryption."""

import uuid
from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, build_async_engine_args, get_db
from app.core.security import decrypt_secret, encrypt_secret, hash_api_key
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


async def test_health_endpoint(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


async def test_signup_login_and_me_flow(client: AsyncClient) -> None:
    signup_resp = await client.post(
        "/api/v1/auth/signup",
        json={
            "email": "alice@example.com",
            "password": "StrongPassword123!",
            "full_name": "Alice Dev",
        },
    )
    assert signup_resp.status_code == 201
    signup_data = signup_resp.json()
    assert signup_data["token_type"] == "bearer"
    assert signup_data["user"]["email"] == "alice@example.com"
    assert "password" not in signup_data["user"]

    dup_resp = await client.post(
        "/api/v1/auth/signup",
        json={"email": "alice@example.com", "password": "StrongPassword123!"},
    )
    assert dup_resp.status_code == 409

    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "StrongPassword123!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    me_resp = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "alice@example.com"


async def test_project_crud_and_multi_tenant_isolation(client: AsyncClient) -> None:
    alice = await client.post(
        "/api/v1/auth/signup",
        json={"email": "alice2@example.com", "password": "Password123!"},
    )
    bob = await client.post(
        "/api/v1/auth/signup",
        json={"email": "bob@example.com", "password": "Password123!"},
    )
    alice_headers = {"Authorization": f"Bearer {alice.json()['access_token']}"}
    bob_headers = {"Authorization": f"Bearer {bob.json()['access_token']}"}

    create_resp = await client.post(
        "/api/v1/projects",
        headers=alice_headers,
        json={
            "name": "Payments API",
            "github_repo": "acme/payments",
            "github_pat": "ghp_secret_pat_12345",
        },
    )
    assert create_resp.status_code == 201
    project = create_resp.json()
    project_id = project["id"]
    assert project["slug"] == "payments-api"
    assert project["has_github_pat"] is True
    assert "ghp_secret_pat_12345" not in str(project)

    # Bob cannot read, update, delete, or list keys for Alice's project
    assert (
        await client.get(f"/api/v1/projects/{project_id}", headers=bob_headers)
    ).status_code == 404
    assert (
        await client.patch(
            f"/api/v1/projects/{project_id}",
            headers=bob_headers,
            json={"name": "Hijacked"},
        )
    ).status_code == 404
    assert (
        await client.get(f"/api/v1/projects/{project_id}/keys", headers=bob_headers)
    ).status_code == 404
    assert (
        await client.delete(f"/api/v1/projects/{project_id}", headers=bob_headers)
    ).status_code == 404

    # Alice can update and delete her own project
    patch_resp = await client.patch(
        f"/api/v1/projects/{project_id}",
        headers=alice_headers,
        json={"name": "Payments Service v2"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["name"] == "Payments Service v2"

    del_resp = await client.delete(
        f"/api/v1/projects/{project_id}", headers=alice_headers
    )
    assert del_resp.status_code == 204


async def test_api_key_lifecycle_hashed_storage_and_revocation(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_resp = await client.post(
        "/api/v1/auth/signup",
        json={"email": "keys@example.com", "password": "Password123!"},
    )
    headers = {"Authorization": f"Bearer {user_resp.json()['access_token']}"}

    proj_resp = await client.post(
        "/api/v1/projects", headers=headers, json={"name": "Telemetry Target"}
    )
    project_id = proj_resp.json()["id"]

    key_resp = await client.post(
        f"/api/v1/projects/{project_id}/keys",
        headers=headers,
        json={"name": "Production SDK"},
    )
    assert key_resp.status_code == 201
    key_data = key_resp.json()
    raw_key = key_data["raw_key"]
    assert raw_key.startswith("aht_live_")
    assert key_data["key_prefix"] == raw_key[:16]

    # Verify DB stores SHA-256 hash and not plaintext
    stored = (
        await db_session.execute(
            select(ApiKey).where(ApiKey.project_id == uuid.UUID(project_id))
        )
    ).scalar_one()
    assert stored.key_hash == hash_api_key(raw_key)
    assert stored.key_hash != raw_key

    # List endpoint never returns raw_key
    list_resp = await client.get(
        f"/api/v1/projects/{project_id}/keys", headers=headers
    )
    assert list_resp.status_code == 200
    keys = list_resp.json()
    assert len(keys) == 1
    assert "raw_key" not in keys[0]
    assert keys[0]["revoked_at"] is None

    # Revoke key
    revoke_resp = await client.delete(
        f"/api/v1/projects/{project_id}/keys/{key_data['id']}", headers=headers
    )
    assert revoke_resp.status_code == 204

    list_after = await client.get(
        f"/api/v1/projects/{project_id}/keys", headers=headers
    )
    assert list_after.json()[0]["revoked_at"] is not None


def test_fernet_encryption_round_trip() -> None:
    secret = "sk-proj-example-secret-value"
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    assert decrypt_secret(encrypted) == secret


def test_build_async_engine_args_for_supabase_and_sqlite() -> None:
    supa_url, supa_kwargs = build_async_engine_args(
        "postgresql://postgres.abc:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require"
    )
    assert supa_url == (
        "postgresql+asyncpg://postgres.abc:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres"
    )
    assert supa_kwargs["pool_pre_ping"] is True
    assert supa_kwargs["connect_args"]["ssl"] == "require"
    assert supa_kwargs["connect_args"]["statement_cache_size"] == 0
    assert supa_kwargs["connect_args"]["prepared_statement_cache_size"] == 0

    local_url, local_kwargs = build_async_engine_args(
        "postgresql+asyncpg://apphealth:pw@localhost:5432/apphealthtele"
    )
    assert local_url == "postgresql+asyncpg://apphealth:pw@localhost:5432/apphealthtele"
    assert local_kwargs == {"pool_pre_ping": True}

    sqlite_url, sqlite_kwargs = build_async_engine_args("sqlite+aiosqlite:///:memory:")
    assert sqlite_url == "sqlite+aiosqlite:///:memory:"
    assert sqlite_kwargs == {}
