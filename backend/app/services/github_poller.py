"""Conditional ETag GitHub commit poller and lazy diff fetcher."""

import asyncio
import logging
import re
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.security import decrypt_secret
from app.models.git_commit import GitCommit
from app.models.project import Project
from app.schemas.git import GitCommitRead, GitSyncResponse
from app.services.clustering import as_utc
from app.services.embeddings import index_commit

logger = logging.getLogger(__name__)

_REPO_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_GITHUB_API_BASE = "https://api.github.com"
_MAX_DIFF_FETCH_PER_SYNC = 10


def parse_github_repo(repo: str | None) -> str:
    """Validate and normalize an owner/repo string."""
    if not repo or not repo.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Project does not have a GitHub repository configured.",
        )
    cleaned = repo.strip().strip("/")
    if not _REPO_PATTERN.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid GitHub repository format. Expected 'owner/repo'.",
        )
    return cleaned


def build_github_headers(
    etag: str | None = None, pat_encrypted: str | None = None
) -> dict[str, str]:
    """Construct GitHub REST API headers with optional ETag and decrypted PAT."""
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "AppHealthTele/0.1",
    }
    if etag:
        headers["If-None-Match"] = etag
    if pat_encrypted:
        try:
            pat = decrypt_secret(pat_encrypted)
            if pat:
                headers["Authorization"] = f"Bearer {pat}"
        except Exception:
            logger.warning("Failed to decrypt stored GitHub PAT; proceeding unauthenticated.")
    return headers


def format_diff_summary(
    files: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], str]:
    """Build compact files_changed metadata and a capped diff summary string."""
    files_changed: list[dict[str, Any]] = []
    summary_parts: list[str] = []

    for f in files[:25]:
        filename = str(f.get("filename", ""))
        file_status = str(f.get("status", "modified"))
        additions = int(f.get("additions", 0) or 0)
        deletions = int(f.get("deletions", 0) or 0)
        files_changed.append(
            {
                "filename": filename,
                "status": file_status,
                "additions": additions,
                "deletions": deletions,
            }
        )
        line = f"{file_status}: {filename} (+{additions}/-{deletions})"
        patch = f.get("patch")
        if isinstance(patch, str) and patch.strip():
            trimmed_patch = patch.strip()[:280]
            line = f"{line}\n{trimmed_patch}"
        summary_parts.append(line)

    summary = "\n".join(summary_parts)[:2000]
    return files_changed, summary


def _parse_commit_timestamp(commit_item: dict[str, Any]) -> datetime:
    commit_obj = commit_item.get("commit", {}) or {}
    author_obj = commit_obj.get("author") or commit_obj.get("committer") or {}
    raw_date = author_obj.get("date")
    if isinstance(raw_date, str) and raw_date.strip():
        try:
            return as_utc(datetime.fromisoformat(raw_date.replace("Z", "+00:00")))
        except ValueError:
            pass
    return datetime.now(UTC)


async def sync_project_commits(
    db: AsyncSession,
    project: Project,
    *,
    http_client: httpx.AsyncClient | None = None,
    per_page: int = 15,
) -> GitSyncResponse:
    """Poll GitHub commits conditionally using ETag and lazily fetch diffs for new SHAs."""
    repo = parse_github_repo(project.github_repo)
    branch = project.github_branch or "main"
    list_url = f"{_GITHUB_API_BASE}/repos/{repo}/commits"

    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=10.0)

    try:
        list_headers = build_github_headers(
            etag=project.github_etag,
            pat_encrypted=project.github_pat_encrypted,
        )
        try:
            resp = await client.get(
                list_url,
                headers=list_headers,
                params={"sha": branch, "per_page": per_page},
            )
        except httpx.HTTPError as exc:
            logger.warning("GitHub commit list request failed for '%s': %s", repo, exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to contact GitHub API while syncing '{repo}'.",
            ) from exc

        now_utc = datetime.now(UTC)

        if resp.status_code == 304:
            project.last_synced_at = now_utc
            await db.commit()
            return GitSyncResponse(
                synced_count=0,
                not_modified=True,
                etag=project.github_etag,
                last_synced_at=project.last_synced_at,
                commits=[],
            )

        if resp.status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"GitHub API error ({resp.status_code}) while syncing '{repo}'.",
            )

        new_etag = resp.headers.get("ETag") or resp.headers.get("etag")
        items = resp.json()
        if not isinstance(items, list):
            items = []

        candidate_shas = [
            str(item["sha"])
            for item in items
            if isinstance(item, dict) and item.get("sha")
        ]
        existing_shas: set[str] = set()
        if candidate_shas:
            existing_rows = (
                await db.execute(
                    select(GitCommit.commit_sha).where(
                        GitCommit.project_id == project.id,
                        GitCommit.commit_sha.in_(candidate_shas),
                    )
                )
            ).scalars().all()
            existing_shas = set(existing_rows)

        new_items = [
            item
            for item in items
            if isinstance(item, dict)
            and item.get("sha")
            and str(item["sha"]) not in existing_shas
        ]

        detail_headers = build_github_headers(
            etag=None, pat_encrypted=project.github_pat_encrypted
        )
        rows_to_insert: list[dict[str, Any]] = []

        for idx, item in enumerate(new_items):
            sha = str(item["sha"])[:40]
            commit_obj = item.get("commit", {}) or {}
            author_obj = commit_obj.get("author") or {}
            author_name = str(author_obj.get("name") or "unknown")[:120]
            message = str(commit_obj.get("message") or "").strip() or "(no message)"
            committed_at = _parse_commit_timestamp(item)

            files_changed: list[dict[str, Any]] | None = None
            diff_summary: str | None = None

            if idx < _MAX_DIFF_FETCH_PER_SYNC:
                detail_url = f"{_GITHUB_API_BASE}/repos/{repo}/commits/{sha}"
                try:
                    detail_resp = await client.get(detail_url, headers=detail_headers)
                    if detail_resp.status_code == 200:
                        detail_data = detail_resp.json()
                        raw_files = detail_data.get("files") or []
                        if isinstance(raw_files, list):
                            files_changed, diff_summary = format_diff_summary(raw_files)
                except httpx.HTTPError:
                    logger.warning("Skipping diff fetch for %s@%s due to network error.", repo, sha[:7])

            rows_to_insert.append(
                {
                    "id": uuid.uuid4(),
                    "project_id": project.id,
                    "commit_sha": sha,
                    "branch": branch[:120],
                    "author_name": author_name,
                    "message": message,
                    "diff_summary": diff_summary,
                    "files_changed": files_changed,
                    "committed_at": committed_at,
                }
            )

        inserted_ids: list[uuid.UUID] = []
        if rows_to_insert:
            bind = db.get_bind()
            dialect_name = bind.dialect.name if bind is not None else "sqlite"
            insert_fn = pg_insert if dialect_name == "postgresql" else sqlite_insert
            stmt = (
                insert_fn(GitCommit)
                .values(rows_to_insert)
                .on_conflict_do_nothing(index_elements=["project_id", "commit_sha"])
                .returning(GitCommit.id)
            )
            inserted_ids = list((await db.execute(stmt)).scalars().all())

        if new_etag:
            project.github_etag = new_etag[:255]
        project.last_synced_at = now_utc

        await db.commit()

        inserted_commits: list[GitCommit] = []
        if inserted_ids:
            inserted_commits = list(
                (
                    await db.execute(
                        select(GitCommit)
                        .where(GitCommit.id.in_(inserted_ids))
                        .order_by(GitCommit.committed_at.desc())
                    )
                )
                .scalars()
                .all()
            )

        if inserted_commits and get_settings().ENABLE_AUTO_EMBEDDING:
            try:
                for gc in inserted_commits:
                    await index_commit(db, gc)
                await db.commit()
            except Exception:
                await db.rollback()
                logger.warning("Best-effort commit embedding failed during GitHub sync.")

        return GitSyncResponse(
            synced_count=len(inserted_commits),
            not_modified=False,
            etag=project.github_etag,
            last_synced_at=project.last_synced_at,
            commits=[GitCommitRead.model_validate(gc) for gc in inserted_commits],
        )
    finally:
        if owns_client:
            await client.aclose()


async def poll_active_projects_once(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    active_within_minutes: int = 30,
    http_client: httpx.AsyncClient | None = None,
) -> int:
    """Poll GitHub commits for active projects viewed within active_within_minutes."""
    cutoff = datetime.now(UTC) - timedelta(minutes=active_within_minutes)
    synced_projects = 0

    async with session_factory() as db:
        projects = (
            await db.execute(
                select(Project).where(
                    Project.is_demo.is_(False),
                    Project.github_repo.is_not(None),
                    Project.last_viewed_at.is_not(None),
                    Project.last_viewed_at >= cutoff,
                )
            )
        ).scalars().all()
        project_ids = [p.id for p in projects]

    for project_id in project_ids:
        try:
            async with session_factory() as db:
                project = (
                    await db.execute(select(Project).where(Project.id == project_id))
                ).scalar_one_or_none()
                if project is None or not project.github_repo:
                    continue
                await sync_project_commits(db, project, http_client=http_client)
                synced_projects += 1
        except Exception:
            logger.exception("GitHub poll failed for project %s", project_id)

    return synced_projects


async def github_poller_loop(
    session_factory: async_sessionmaker[AsyncSession],
    interval_seconds: int = 300,
    on_tick: Callable[[int], None] | None = None,
) -> None:
    """Background task polling active projects every interval_seconds."""
    while True:
        try:
            await asyncio.sleep(interval_seconds)
            count = await poll_active_projects_once(session_factory)
            if on_tick:
                on_tick(count)
        except asyncio.CancelledError:
            break
        except Exception:
            logger.exception("Unexpected error in GitHub poller loop.")
