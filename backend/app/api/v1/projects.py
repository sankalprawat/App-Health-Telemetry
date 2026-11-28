"""Project CRUD and hashed API Key management routes."""

import re
import secrets
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user, get_owned_project
from app.core.security import encrypt_secret, generate_api_key
from app.models.embedding import KnowledgeEmbedding
from app.models.git_commit import GitCommit
from app.models.project import ApiKey, Project
from app.models.user import User
from app.schemas.project import (
    ApiKeyCreate,
    ApiKeyCreatedResponse,
    ApiKeyRead,
    ProjectCreate,
    ProjectRead,
    ProjectUpdate,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return cleaned or f"project-{secrets.token_hex(3)}"


def _to_project_read(project: Project) -> ProjectRead:
    return ProjectRead(
        id=project.id,
        owner_id=project.owner_id,
        name=project.name,
        slug=project.slug,
        is_demo=project.is_demo,
        github_repo=project.github_repo,
        github_branch=project.github_branch,
        has_github_pat=bool(project.github_pat_encrypted),
        last_synced_at=project.last_synced_at,
        created_at=project.created_at,
    )


@router.get("", response_model=list[ProjectRead])
async def list_projects(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ProjectRead]:
    """List all projects owned by the authenticated user."""
    result = await db.execute(
        select(Project)
        .where(Project.owner_id == current_user.id)
        .order_by(Project.created_at.desc())
    )
    return [_to_project_read(p) for p in result.scalars().all()]


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectRead:
    """Create a new tenant-isolated project."""
    base_slug = payload.slug or _slugify(payload.name)
    existing = await db.execute(
        select(Project).where(
            Project.owner_id == current_user.id, Project.slug == base_slug
        )
    )
    slug = base_slug
    if existing.scalar_one_or_none() is not None:
        if payload.slug is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A project with this slug already exists.",
            )
        slug = f"{base_slug}-{secrets.token_hex(2)}"

    project = Project(
        owner_id=current_user.id,
        name=payload.name.strip(),
        slug=slug,
        github_repo=payload.github_repo.strip() if payload.github_repo else None,
        github_branch=payload.github_branch.strip(),
        github_pat_encrypted=encrypt_secret(payload.github_pat)
        if payload.github_pat
        else None,
    )
    db.add(project)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A project with this slug already exists.",
        ) from exc
    await db.refresh(project)
    return _to_project_read(project)


@router.get("/{project_id}", response_model=ProjectRead)
async def get_project(
    project: Annotated[Project, Depends(get_owned_project)],
) -> ProjectRead:
    """Fetch metadata for a single owned project."""
    return _to_project_read(project)


@router.patch("/{project_id}", response_model=ProjectRead)
async def update_project(
    payload: ProjectUpdate,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProjectRead:
    """Update project name or GitHub repository configuration."""
    git_target_changed = False
    if payload.name is not None:
        project.name = payload.name.strip()
    if payload.github_repo is not None:
        new_repo = payload.github_repo.strip() or None
        if new_repo != project.github_repo:
            git_target_changed = True
        project.github_repo = new_repo
    if payload.github_branch is not None:
        new_branch = payload.github_branch.strip()
        if new_branch != project.github_branch:
            git_target_changed = True
        project.github_branch = new_branch
    if payload.github_pat is not None:
        project.github_pat_encrypted = (
            encrypt_secret(payload.github_pat) if payload.github_pat else None
        )

    if git_target_changed:
        project.github_etag = None
        project.last_synced_at = None
        await db.execute(delete(GitCommit).where(GitCommit.project_id == project.id))
        await db.execute(
            delete(KnowledgeEmbedding).where(
                KnowledgeEmbedding.project_id == project.id,
                KnowledgeEmbedding.source_type == "commit",
            )
        )

    await db.commit()
    await db.refresh(project)
    return _to_project_read(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Delete an owned project and cascade all isolated telemetry."""
    await db.delete(project)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{project_id}/keys", response_model=list[ApiKeyRead])
async def list_api_keys(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ApiKeyRead]:
    """List API keys belonging to the owned project."""
    result = await db.execute(
        select(ApiKey)
        .where(ApiKey.project_id == project.id)
        .order_by(ApiKey.created_at.desc())
    )
    return [ApiKeyRead.model_validate(key) for key in result.scalars().all()]


@router.post(
    "/{project_id}/keys",
    response_model=ApiKeyCreatedResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_api_key(
    payload: ApiKeyCreate,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ApiKeyCreatedResponse:
    """Generate a new SHA-256 hashed API key and return the raw secret once."""
    raw_key, key_prefix, key_hash = generate_api_key()
    api_key = ApiKey(
        project_id=project.id,
        name=payload.name.strip(),
        key_prefix=key_prefix,
        key_hash=key_hash,
    )
    db.add(api_key)
    await db.commit()
    await db.refresh(api_key)

    return ApiKeyCreatedResponse(
        id=api_key.id,
        project_id=api_key.project_id,
        name=api_key.name,
        key_prefix=api_key.key_prefix,
        last_used_at=api_key.last_used_at,
        revoked_at=api_key.revoked_at,
        created_at=api_key.created_at,
        raw_key=raw_key,
    )


@router.delete("/{project_id}/keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: uuid.UUID,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Revoke an active project API key."""
    result = await db.execute(
        select(ApiKey).where(ApiKey.id == key_id, ApiKey.project_id == project.id)
    )
    api_key = result.scalar_one_or_none()
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="API key not found.",
        )

    if api_key.revoked_at is None:
        api_key.revoked_at = datetime.now(UTC)
        await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
