"""Optional BYOK AI provider configuration routes (Fernet encrypted at rest)."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_owned_project
from app.core.security import encrypt_secret
from app.core.ssrf import validate_ai_base_url
from app.models.ai_config import AiProviderConfig
from app.models.project import Project
from app.schemas.ai import AiConfigRead, AiConfigUpsert

router = APIRouter(prefix="/projects/{project_id}/ai", tags=["ai-settings"])


@router.get("/config", response_model=AiConfigRead)
async def get_ai_config(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiConfigRead:
    """Return sanitized BYOK provider settings (never exposes raw API key)."""
    cfg = (
        await db.execute(
            select(AiProviderConfig).where(AiProviderConfig.project_id == project.id)
        )
    ).scalar_one_or_none()

    if cfg is None:
        return AiConfigRead(configured=False, has_saved_key=False)

    return AiConfigRead(
        configured=True,
        provider_preset=cfg.provider_preset,  # type: ignore[arg-type]
        base_url=cfg.base_url,
        model_name=cfg.model_name,
        has_saved_key=bool(cfg.api_key_encrypted),
        updated_at=cfg.updated_at,
    )


@router.put("/config", response_model=AiConfigRead)
async def upsert_ai_config(
    payload: AiConfigUpsert,
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AiConfigRead:
    """Save or update an encrypted BYOK AI provider configuration."""
    settings = get_settings()
    raw_base = payload.base_url.strip() if payload.base_url else ""
    if payload.provider_preset == "custom":
        clean_base: str | None = validate_ai_base_url(
            raw_base,
            allow_private=settings.ALLOW_PRIVATE_AI_BASE_URLS,
            allowed_hosts=settings.ALLOWED_AI_BASE_HOSTS,
        )
    else:
        if raw_base:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Custom base_url is only allowed when provider_preset is 'custom'.",
            )
        clean_base = None

    cfg = (
        await db.execute(
            select(AiProviderConfig).where(AiProviderConfig.project_id == project.id)
        )
    ).scalar_one_or_none()

    encrypted_key = encrypt_secret(payload.api_key.strip())

    if cfg is None:
        cfg = AiProviderConfig(
            project_id=project.id,
            provider_preset=payload.provider_preset,
            base_url=clean_base,
            model_name=payload.model_name.strip(),
            api_key_encrypted=encrypted_key,
            updated_at=datetime.now(UTC),
        )
        db.add(cfg)
    else:
        cfg.provider_preset = payload.provider_preset
        cfg.base_url = clean_base
        cfg.model_name = payload.model_name.strip()
        cfg.api_key_encrypted = encrypted_key
        cfg.updated_at = datetime.now(UTC)

    await db.commit()
    await db.refresh(cfg)

    return AiConfigRead(
        configured=True,
        provider_preset=cfg.provider_preset,  # type: ignore[arg-type]
        base_url=cfg.base_url,
        model_name=cfg.model_name,
        has_saved_key=True,
        updated_at=cfg.updated_at,
    )


@router.delete("/config", status_code=status.HTTP_204_NO_CONTENT)
async def delete_ai_config(
    project: Annotated[Project, Depends(get_owned_project)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Remove saved BYOK AI credentials for a project."""
    cfg = (
        await db.execute(
            select(AiProviderConfig).where(AiProviderConfig.project_id == project.id)
        )
    ).scalar_one_or_none()
    if cfg is not None:
        await db.delete(cfg)
        await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
