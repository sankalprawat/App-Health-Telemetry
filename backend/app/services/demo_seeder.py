"""Seeded Demo Project generator and interactive Chaos Mode injectors."""

import hashlib
import random
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import generate_api_key
from app.models.embedding import KnowledgeEmbedding
from app.models.git_commit import GitCommit
from app.models.project import ApiKey, Project
from app.models.telemetry import HttpEvent, Incident, LlmSpan
from app.models.user import User
from app.schemas.demo import ChaosInjectResponse, ChaosScenario, DemoSeedResponse
from app.services.clustering import (
    estimate_llm_cost_usd,
    should_cluster_incident,
    upsert_incident_for_event,
)
from app.services.embeddings import index_commit, index_incident


async def seed_demo_project(db: AsyncSession, owner: User) -> DemoSeedResponse:
    """Create or reset a realistic Demo Project with 6h of HTTP, LLM, incident, and Git data."""

    async def _find_existing_demo() -> Project | None:
        return (
            await db.execute(
                select(Project)
                .where(Project.owner_id == owner.id, Project.is_demo.is_(True))
                .order_by(Project.created_at.asc())
                .limit(1)
            )
        ).scalars().first()

    existing_demo = await _find_existing_demo()

    if existing_demo is None:
        slug = f"demo-ecommerce-ai-{secrets.token_hex(2)}"
        project = Project(
            owner_id=owner.id,
            name="Demo E-Commerce & AI Chat",
            slug=slug,
            is_demo=True,
            github_repo="acme/demo-shop-ai",
            github_branch="main",
            last_synced_at=datetime.now(UTC),
            last_viewed_at=datetime.now(UTC),
        )
        db.add(project)
        try:
            await db.flush()
        except IntegrityError:
            await db.rollback()
            existing_demo = await _find_existing_demo()
            if existing_demo is None:
                raise
            project = existing_demo

    if existing_demo is not None:
        project = existing_demo
        project.last_synced_at = datetime.now(UTC)
        project.last_viewed_at = datetime.now(UTC)
        for model_cls in (
            HttpEvent,
            LlmSpan,
            Incident,
            GitCommit,
            KnowledgeEmbedding,
        ):
            await db.execute(
                delete(model_cls).where(model_cls.project_id == project.id)
            )
        await db.flush()

    # Ensure at least one active demo API key exists
    existing_key = (
        await db.execute(
            select(ApiKey)
            .where(ApiKey.project_id == project.id, ApiKey.revoked_at.is_(None))
            .order_by(ApiKey.created_at.asc())
            .limit(1)
        )
    ).scalars().first()
    if existing_key is None:
        _, key_prefix, key_hash = generate_api_key()
        db.add(
            ApiKey(
                project_id=project.id,
                name="Demo SDK Key",
                key_prefix=key_prefix,
                key_hash=key_hash,
            )
        )
    else:
        key_prefix = existing_key.key_prefix

    now = datetime.now(UTC)
    rng = random.Random(42)
    batch_incidents: dict[str, Incident] = {}

    # Seed 2 baseline Git commits
    baseline_commits = [
        GitCommit(
            project_id=project.id,
            commit_sha=hashlib.sha1(f"{project.id}-base-1".encode()).hexdigest(),
            branch="main",
            author_name="Maya Lin",
            message="feat: add semantic product recommendations on /api/chat",
            diff_summary="modified: app/routes/chat.py (+42/-8)\n+ Added gpt-4o-mini streaming helper",
            files_changed=[
                {
                    "filename": "app/routes/chat.py",
                    "status": "modified",
                    "additions": 42,
                    "deletions": 8,
                }
            ],
            committed_at=now - timedelta(hours=4, minutes=30),
        ),
        GitCommit(
            project_id=project.id,
            commit_sha=hashlib.sha1(f"{project.id}-base-2".encode()).hexdigest(),
            branch="main",
            author_name="Liam Patel",
            message="perf: warm redis catalog cache for /api/products",
            diff_summary="modified: app/cache/catalog.py (+24/-4)\n+ Added 120s TTL cache warming",
            files_changed=[
                {
                    "filename": "app/cache/catalog.py",
                    "status": "modified",
                    "additions": 24,
                    "deletions": 4,
                }
            ],
            committed_at=now - timedelta(hours=2, minutes=15),
        ),
    ]
    for gc in baseline_commits:
        db.add(gc)

    # Seed 6 hours of baseline traffic across 4 routes
    routes_cfg = [
        ("GET", "/api/products", 45.0, 20.0, False),
        ("POST", "/api/checkout", 115.0, 35.0, False),
        ("POST", "/api/chat", 340.0, 90.0, True),
        ("GET", "/api/auth/session", 18.0, 8.0, False),
    ]
    llm_models = [
        ("openai", "gpt-4o-mini", 420, 160, 0.32),
        ("anthropic", "claude-3-5-sonnet-latest", 610, 220, 0.58),
        ("gemini", "gemini-2.5-flash", 380, 140, 0.27),
    ]

    http_count = 0
    llm_count = 0
    for step in range(36):
        ts_base = now - timedelta(minutes=(35 - step) * 10)
        for method, route, base_lat, jitter, has_llm in routes_cfg:
            req_id = f"demo-{step}-{uuid.uuid4().hex[:8]}"
            ts = ts_base + timedelta(seconds=rng.randint(0, 480))
            status_code = 200
            error_msg = None
            stack_trace = None
            incident_id = None

            if route == "/api/checkout" and step in (10, 24):
                status_code = 500
                error_msg = "ValidationError: Missing idempotency_key header"
                stack_trace = (
                    'Traceback (most recent call last):\n'
                    f'  File "app/routes/checkout.py", line {25 + step}, in create_order\n'
                    '    raise ValidationError("Missing idempotency_key header")\n'
                    'ValidationError: Missing idempotency_key header'
                )
            elif route == "/api/products" and step == 17:
                status_code = 404

            if should_cluster_incident(status_code, error_msg, stack_trace):
                inc = await upsert_incident_for_event(
                    db=db,
                    project_id=project.id,
                    route=route,
                    status_code=status_code,
                    error_message=error_msg,
                    stack_trace=stack_trace,
                    occurred_at=ts,
                    batch_cache=batch_incidents,
                )
                incident_id = inc.id

            latency_ms = round(max(8.0, base_lat + rng.uniform(-jitter, jitter)), 2)
            db.add(
                HttpEvent(
                    project_id=project.id,
                    request_id=req_id,
                    incident_id=incident_id,
                    method=method,
                    route=route,
                    status_code=status_code,
                    latency_ms=latency_ms,
                    error_message=error_msg,
                    stack_trace=stack_trace,
                    timestamp=ts,
                )
            )
            http_count += 1

            if has_llm:
                provider, model, base_in, base_out, base_dur = llm_models[
                    step % len(llm_models)
                ]
                in_tok = base_in + rng.randint(-60, 120)
                out_tok = base_out + rng.randint(-30, 80)
                dur = round(base_dur + rng.uniform(0.05, 0.25), 3)
                db.add(
                    LlmSpan(
                        project_id=project.id,
                        request_id=req_id,
                        span_id=uuid.uuid4().hex,
                        gen_ai_provider_name=provider,
                        gen_ai_request_model=model,
                        gen_ai_usage_input_tokens=in_tok,
                        gen_ai_usage_output_tokens=out_tok,
                        gen_ai_client_operation_duration=dur,
                        estimated_cost_usd=estimate_llm_cost_usd(
                            provider, model, in_tok, out_tok
                        ),
                        status="ok",
                        timestamp=ts,
                    )
                )
                llm_count += 1

    await db.commit()

    if get_settings().ENABLE_AUTO_EMBEDDING:
        try:
            for gc in baseline_commits:
                await db.refresh(gc)
                await index_commit(db, gc)
            for inc in batch_incidents.values():
                await index_incident(db, inc)
            await db.commit()
        except Exception:
            await db.rollback()

    return DemoSeedResponse(
        project_id=project.id,
        project_name=project.name,
        http_events_seeded=http_count,
        llm_spans_seeded=llm_count,
        incidents_seeded=len(batch_incidents),
        commits_seeded=len(baseline_commits),
        demo_api_key_prefix=key_prefix,
    )


async def inject_chaos_scenario(
    db: AsyncSession, project: Project, scenario: ChaosScenario
) -> ChaosInjectResponse:
    """Inject synthetic telemetry + a suspect Git commit for live portfolio demonstrations."""
    now = datetime.now(UTC)
    commit_ts = now - timedelta(minutes=2)
    unique_sha = hashlib.sha1(
        f"{project.id}:{scenario}:{now.isoformat()}:{secrets.token_hex(4)}".encode()
    ).hexdigest()

    batch_incidents: dict[str, Incident] = {}
    http_injected = 0
    llm_injected = 0

    if scenario == "503_spike":
        commit_msg = "chore: reduce postgres pool_size from 20 to 2"
        diff_summary = (
            "modified: app/core/db.py (+2/-2)\n"
            "- POOL_SIZE = 20\n"
            "+ POOL_SIZE = 2\n"
            "modified: app/routes/checkout.py (+4/-1)"
        )
        files_changed = [
            {
                "filename": "app/core/db.py",
                "status": "modified",
                "additions": 2,
                "deletions": 2,
            }
        ]
        for idx in range(18):
            ts = now - timedelta(seconds=(18 - idx) * 5)
            stack = (
                "Traceback (most recent call last):\n"
                f'  File "app/core/db.py", line {40 + idx}, in acquire_connection\n'
                '    raise ServiceUnavailableError("Postgres connection pool exhausted (2/2 in use)")\n'
                "ServiceUnavailableError: Postgres connection pool exhausted"
            )
            err = "ServiceUnavailableError: Postgres connection pool exhausted"
            inc = await upsert_incident_for_event(
                db=db,
                project_id=project.id,
                route="/api/checkout",
                status_code=503,
                error_message=err,
                stack_trace=stack,
                occurred_at=ts,
                batch_cache=batch_incidents,
            )
            db.add(
                HttpEvent(
                    project_id=project.id,
                    request_id=f"chaos-503-{idx}-{uuid.uuid4().hex[:6]}",
                    incident_id=inc.id,
                    method="POST",
                    route="/api/checkout",
                    status_code=503,
                    latency_ms=round(820.0 + idx * 14.5, 2),
                    error_message=err,
                    stack_trace=stack,
                    timestamp=ts,
                )
            )
            http_injected += 1

    elif scenario == "latency_regression":
        commit_msg = "refactor: bypass redis product catalog cache"
        diff_summary = (
            "modified: app/cache/catalog.py (+3/-18)\n"
            "- return await redis.get(cache_key)\n"
            "+ return await db.query_full_catalog_unindexed()"
        )
        files_changed = [
            {
                "filename": "app/cache/catalog.py",
                "status": "modified",
                "additions": 3,
                "deletions": 18,
            }
        ]
        for idx in range(16):
            ts = now - timedelta(seconds=(16 - idx) * 6)
            is_timeout = idx % 5 == 0
            status_code = 504 if is_timeout else 200
            err = "GatewayTimeoutError: /api/products exceeded 3000ms" if is_timeout else None
            stack = (
                'File "app/cache/catalog.py", line 18, in get_products\n'
                "GatewayTimeoutError: full table scan exceeded 3000ms"
                if is_timeout
                else None
            )
            inc_id = None
            if should_cluster_incident(status_code, err, stack):
                inc = await upsert_incident_for_event(
                    db=db,
                    project_id=project.id,
                    route="/api/products",
                    status_code=status_code,
                    error_message=err,
                    stack_trace=stack,
                    occurred_at=ts,
                    batch_cache=batch_incidents,
                )
                inc_id = inc.id
            db.add(
                HttpEvent(
                    project_id=project.id,
                    request_id=f"chaos-lat-{idx}-{uuid.uuid4().hex[:6]}",
                    incident_id=inc_id,
                    method="GET",
                    route="/api/products",
                    status_code=status_code,
                    latency_ms=round(2150.0 + (idx % 6) * 240.0, 2),
                    error_message=err,
                    stack_trace=stack,
                    timestamp=ts,
                )
            )
            http_injected += 1

    else:  # token_leak
        commit_msg = "feat: send unbounded full session history to gpt-4o"
        diff_summary = (
            "modified: app/routes/chat.py (+9/-3)\n"
            "- messages = history[-6:]\n"
            "+ messages = history  # include entire raw document dump"
        )
        files_changed = [
            {
                "filename": "app/routes/chat.py",
                "status": "modified",
                "additions": 9,
                "deletions": 3,
            }
        ]
        for idx in range(12):
            ts = now - timedelta(seconds=(12 - idx) * 8)
            req_id = f"chaos-tok-{idx}-{uuid.uuid4().hex[:6]}"
            in_tok = 22000 + idx * 2400
            out_tok = 950 + idx * 40
            dur = round(2.1 + idx * 0.12, 3)

            db.add(
                HttpEvent(
                    project_id=project.id,
                    request_id=req_id,
                    incident_id=None,
                    method="POST",
                    route="/api/chat",
                    status_code=200,
                    latency_ms=round(dur * 1000.0 + 45.0, 2),
                    timestamp=ts,
                )
            )
            db.add(
                LlmSpan(
                    project_id=project.id,
                    request_id=req_id,
                    span_id=uuid.uuid4().hex,
                    gen_ai_provider_name="openai",
                    gen_ai_request_model="gpt-4o",
                    gen_ai_usage_input_tokens=in_tok,
                    gen_ai_usage_output_tokens=out_tok,
                    gen_ai_client_operation_duration=dur,
                    estimated_cost_usd=estimate_llm_cost_usd(
                        "openai", "gpt-4o", in_tok, out_tok
                    ),
                    status="ok",
                    timestamp=ts,
                )
            )
            http_injected += 1
            llm_injected += 1

    suspect_commit = GitCommit(
        project_id=project.id,
        commit_sha=unique_sha,
        branch=project.github_branch or "main",
        author_name="Chaos Bot",
        message=commit_msg,
        diff_summary=diff_summary,
        files_changed=files_changed,
        committed_at=commit_ts,
    )
    db.add(suspect_commit)
    await db.commit()

    if get_settings().ENABLE_AUTO_EMBEDDING:
        try:
            await db.refresh(suspect_commit)
            await index_commit(db, suspect_commit)
            for inc in batch_incidents.values():
                await index_incident(db, inc)
            await db.commit()
        except Exception:
            await db.rollback()

    return ChaosInjectResponse(
        project_id=project.id,
        scenario=scenario,
        http_events_injected=http_injected,
        llm_spans_injected=llm_injected,
        incidents_touched=len(batch_incidents),
        suspect_commit_sha=unique_sha,
        suspect_commit_message=commit_msg,
    )
