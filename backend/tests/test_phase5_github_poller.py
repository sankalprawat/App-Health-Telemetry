"""Phase 5 tests for conditional ETag GitHub polling, lazy diff fetching, and Git endpoints."""

import uuid
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.main import app
from app.models.project import Project
from app.services.github_poller import poll_active_projects_once, sync_project_commits


@pytest.fixture
async def db_setup() -> AsyncGenerator[
    tuple[AsyncSession, async_sessionmaker[AsyncSession]], None
]:
    """Create an isolated in-memory SQLite async database and return (session, factory)."""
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


async def test_conditional_etag_polling_and_lazy_diff_fetching(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
) -> None:
    db, _ = db_setup
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as api_client:
        signup = await api_client.post(
            "/api/v1/auth/signup",
            json={"email": "git@example.com", "password": "Password123!"},
        )
        headers = {"Authorization": f"Bearer {signup.json()['access_token']}"}
        proj_resp = await api_client.post(
            "/api/v1/projects",
            headers=headers,
            json={
                "name": "API Repo",
                "github_repo": "acme/api-service",
                "github_branch": "main",
                "github_pat": "ghp_test_token_999",
            },
        )
        project_id = uuid.UUID(proj_resp.json()["id"])

    project = (
        await db.execute(select(Project).where(Project.id == project_id))
    ).scalar_one()

    now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    seen_requests: list[tuple[str, str | None, str | None]] = []
    phase = {"step": 1}

    def github_handler(request: httpx.Request) -> httpx.Response:
        seen_requests.append(
            (
                request.url.path,
                request.headers.get("If-None-Match"),
                request.headers.get("Authorization"),
            )
        )
        if request.url.path == "/repos/acme/api-service/commits":
            if phase["step"] == 1:
                return httpx.Response(
                    200,
                    headers={"ETag": 'W/"etag-v1"'},
                    json=[
                        {
                            "sha": "1111111111111111111111111111111111111111",
                            "commit": {
                                "message": "feat: add timeout retry",
                                "author": {"name": "Alice", "date": now_iso},
                            },
                        }
                    ],
                )
            if phase["step"] == 2:
                return httpx.Response(304)
            return httpx.Response(
                200,
                headers={"ETag": 'W/"etag-v2"'},
                json=[
                    {
                        "sha": "2222222222222222222222222222222222222222",
                        "commit": {
                            "message": "fix: guard null payload",
                            "author": {"name": "Bob", "date": now_iso},
                        },
                    },
                    {
                        "sha": "1111111111111111111111111111111111111111",
                        "commit": {
                            "message": "feat: add timeout retry",
                            "author": {"name": "Alice", "date": now_iso},
                        },
                    },
                ],
            )

        if request.url.path.endswith("1111111111111111111111111111111111111111"):
            return httpx.Response(
                200,
                json={
                    "files": [
                        {
                            "filename": "app/client.py",
                            "status": "modified",
                            "additions": 10,
                            "deletions": 2,
                            "patch": "@@ -1,2 +1,10 @@\n+retry=3",
                        }
                    ]
                },
            )
        if request.url.path.endswith("2222222222222222222222222222222222222222"):
            return httpx.Response(
                200,
                json={
                    "files": [
                        {
                            "filename": "app/handler.py",
                            "status": "modified",
                            "additions": 4,
                            "deletions": 1,
                            "patch": "@@ -5 +5 @@\n+if payload is None: return",
                        }
                    ]
                },
            )
        return httpx.Response(404)

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(github_handler)
    ) as gh_client:
        # Step 1: Initial 200 OK -> fetches commit list + 1 detail diff
        res1 = await sync_project_commits(db, project, http_client=gh_client)
        assert res1.synced_count == 1
        assert res1.not_modified is False
        assert res1.etag == 'W/"etag-v1"'
        assert "app/client.py" in (res1.commits[0].diff_summary or "")
        assert seen_requests[0][2] == "Bearer ghp_test_token_999"

        # Step 2: 304 Not Modified -> sends If-None-Match and fetches zero diffs
        phase["step"] = 2
        res2 = await sync_project_commits(db, project, http_client=gh_client)
        assert res2.not_modified is True
        assert res2.synced_count == 0
        assert seen_requests[2] == (
            "/repos/acme/api-service/commits",
            'W/"etag-v1"',
            "Bearer ghp_test_token_999",
        )
        assert len(seen_requests) == 3

        # Step 3: 200 OK with 1 new + 1 existing commit -> fetches diff ONLY for 2222...
        phase["step"] = 3
        res3 = await sync_project_commits(db, project, http_client=gh_client)
        assert res3.synced_count == 1
        assert res3.commits[0].commit_sha.startswith("2222")
        assert len(seen_requests) == 5  # list + only 1 new detail request


async def test_active_poller_skips_idle_projects_and_api_routes(
    db_setup: tuple[AsyncSession, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db, session_factory = db_setup
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as api_client:
        alice = await api_client.post(
            "/api/v1/auth/signup",
            json={"email": "poll-alice@example.com", "password": "Password123!"},
        )
        bob = await api_client.post(
            "/api/v1/auth/signup",
            json={"email": "poll-bob@example.com", "password": "Password123!"},
        )
        alice_headers = {"Authorization": f"Bearer {alice.json()['access_token']}"}
        bob_headers = {"Authorization": f"Bearer {bob.json()['access_token']}"}

        active_proj = (
            await api_client.post(
                "/api/v1/projects",
                headers=alice_headers,
                json={"name": "Active App", "github_repo": "acme/active"},
            )
        ).json()["id"]
        idle_proj = (
            await api_client.post(
                "/api/v1/projects",
                headers=alice_headers,
                json={"name": "Idle App", "github_repo": "acme/idle"},
            )
        ).json()["id"]

        # Viewing overview marks active_proj as recently viewed
        assert (
            await api_client.get(
                f"/api/v1/projects/{active_proj}/metrics/overview?window=24h",
                headers=alice_headers,
            )
        ).status_code == 200

        # Make idle_proj stale (> 30 minutes ago)
        idle_row = (
            await db.execute(
                select(Project).where(Project.id == uuid.UUID(idle_proj))
            )
        ).scalar_one()
        idle_row.last_viewed_at = datetime.now(UTC) - timedelta(hours=2)
        await db.commit()

        polled_repos: list[str] = []

        def mock_handler(request: httpx.Request) -> httpx.Response:
            polled_repos.append(request.url.path)
            return httpx.Response(200, headers={"ETag": 'W/"e1"'}, json=[])

        async with httpx.AsyncClient(
            transport=httpx.MockTransport(mock_handler)
        ) as gh_client:
            count = await poll_active_projects_once(
                session_factory, active_within_minutes=30, http_client=gh_client
            )
            assert count == 1
            assert polled_repos == ["/repos/acme/active/commits"]

        # Test manual Sync Now endpoint and tenant isolation
        now_iso = datetime.now(UTC).isoformat().replace("+00:00", "Z")

        async def fake_sync(_db: AsyncSession, project: Project) -> object:
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(
                    lambda req: httpx.Response(
                        200,
                        headers={"ETag": 'W/"manual"'},
                        json=[
                            {
                                "sha": "abcdef1234567890abcdef1234567890abcdef12",
                                "commit": {
                                    "message": "deploy: manual sync",
                                    "author": {"name": "Alice", "date": now_iso},
                                },
                            }
                        ]
                        if req.url.path.endswith("/commits")
                        else {"files": []},
                    )
                )
            ) as mock_client:
                return await sync_project_commits(
                    _db, project, http_client=mock_client
                )

        monkeypatch.setattr("app.api.v1.git.sync_project_commits", fake_sync)

        sync_resp = await api_client.post(
            f"/api/v1/projects/{active_proj}/git/sync", headers=alice_headers
        )
        assert sync_resp.status_code == 200
        assert sync_resp.json()["synced_count"] == 1

        commits_resp = await api_client.get(
            f"/api/v1/projects/{active_proj}/git/commits?window=24h",
            headers=alice_headers,
        )
        assert commits_resp.status_code == 200
        assert len(commits_resp.json()) == 1

        # Cross-tenant isolation -> 404
        assert (
            await api_client.get(
                f"/api/v1/projects/{active_proj}/git/commits", headers=bob_headers
            )
        ).status_code == 404
        assert (
            await api_client.post(
                f"/api/v1/projects/{active_proj}/git/sync", headers=bob_headers
            )
        ).status_code == 404
