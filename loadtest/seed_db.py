"""Seed an isolated local SQLite database for AppHealthTele stress testing.

NEVER connects to backend/.env or Supabase. Always writes to loadtest/perf_test.db.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import random
import sys
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
LOADTEST_DIR = ROOT / "loadtest"
DB_PATH = LOADTEST_DIR / "perf_test.db"
CTX_PATH = LOADTEST_DIR / "test_context.json"

# Force isolated local test environment BEFORE importing app modules
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_PATH.as_posix()}"
os.environ["JWT_SECRET_KEY"] = "loadtest-local-jwt-secret-key-at-least-32-bytes-long"
os.environ["ENCRYPTION_KEY"] = "NiqKCie38kNBqUdCmvOzYeTG-UxkJn4GDRGdNN_xkD8="
os.environ["ENABLE_RATE_LIMITING"] = "false"
os.environ["ENABLE_AUTO_EMBEDDING"] = "false"
os.environ["ENABLE_GITHUB_POLLER"] = "false"
os.environ["ENABLE_RETENTION_CLEANUP"] = "false"

sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import insert  # noqa: E402
from app.core.database import AsyncSessionLocal, Base, engine  # noqa: E402
from app.core.security import create_access_token, generate_api_key, hash_password  # noqa: E402
from app.models import (  # noqa: E402, F401
    AiProviderConfig,
    ApiKey,
    GitCommit,
    HttpEvent,
    Incident,
    KnowledgeEmbedding,
    LlmSpan,
    Project,
    User,
)
from app.services.clustering import (  # noqa: E402
    compute_incident_fingerprint,
    estimate_llm_cost_usd,
    extract_error_type,
)

HTTP_EVENT_COUNT = 10_000
LLM_SPAN_COUNT = 2_500
INCIDENT_TEMPLATES = 25
COMMIT_COUNT = 15


async def seed() -> None:
    t0 = time.perf_counter()
    if DB_PATH.exists():
        DB_PATH.unlink()
    for suffix in ("-wal", "-shm", "-journal"):
        p = Path(f"{DB_PATH}{suffix}")
        if p.exists():
            p.unlink()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    rng = random.Random(20261128)
    now = datetime.now(UTC)

    user_email = "perf@example.com"
    user_password = "PerfTestPassword123!"
    user_id = uuid.uuid4()
    project_id = uuid.uuid4()
    secondary_project_id = uuid.uuid4()

    raw_api_key, key_prefix, key_hash = generate_api_key()
    _, sec_prefix, sec_hash = generate_api_key()

    async with AsyncSessionLocal() as db:
        db.add(
            User(
                id=user_id,
                email=user_email,
                password_hash=hash_password(user_password),
                full_name="Perf Benchmark Engineer",
                created_at=now - timedelta(days=7),
            )
        )
        db.add(
            Project(
                id=project_id,
                owner_id=user_id,
                name="Perf Benchmark App",
                slug="perf-benchmark-app",
                is_demo=False,
                github_repo="acme/perf-benchmark-app",
                github_branch="main",
                last_synced_at=now - timedelta(minutes=10),
                last_viewed_at=now - timedelta(minutes=5),
                created_at=now - timedelta(days=7),
            )
        )
        db.add(
            Project(
                id=secondary_project_id,
                owner_id=user_id,
                name="Secondary Tenant App",
                slug="secondary-tenant-app",
                is_demo=False,
                created_at=now - timedelta(days=5),
            )
        )
        db.add(
            ApiKey(
                id=uuid.uuid4(),
                project_id=project_id,
                name="Perf SDK Key",
                key_prefix=key_prefix,
                key_hash=key_hash,
                created_at=now - timedelta(days=7),
            )
        )
        db.add(
            ApiKey(
                id=uuid.uuid4(),
                project_id=secondary_project_id,
                name="Secondary SDK Key",
                key_prefix=sec_prefix,
                key_hash=sec_hash,
                created_at=now - timedelta(days=5),
            )
        )
        await db.commit()

        # Pre-generate 25 realistic incident templates
        routes_cfg = [
            ("GET", "/api/products", 42.0, 22.0, False),
            ("POST", "/api/checkout", 118.0, 45.0, False),
            ("POST", "/api/chat", 360.0, 120.0, True),
            ("POST", "/api/summarize", 480.0, 140.0, True),
            ("GET", "/api/auth/session", 16.0, 7.0, False),
            ("GET", "/api/orders", 75.0, 30.0, False),
        ]
        error_classes = [
            ("ServiceUnavailableError", 503, "Postgres connection pool exhausted"),
            ("TimeoutError", 504, "Upstream payment gateway timed out after 3000ms"),
            ("ValueError", 500, "Invalid SKU payload format in cart item"),
            ("KeyError", 500, "Missing session_id in decoded token claims"),
            ("RuntimeError", 502, "LLM stream closed unexpectedly mid-chunk"),
        ]

        incident_rows: list[dict] = []
        incident_meta: list[tuple[uuid.UUID, str, str, int, str, str]] = []
        for idx in range(INCIDENT_TEMPLATES):
            method, route, _, _, _ = routes_cfg[idx % len(routes_cfg)]
            err_cls, code, msg = error_classes[idx % len(error_classes)]
            variant_msg = f"{err_cls}: {msg} [shard={idx // 5}]"
            stack = (
                "Traceback (most recent call last):\n"
                f'  File "app/routes/{route.strip("/").replace("/", "_")}.py", line {20 + idx * 3}, in handler\n'
                f'    result = await service.execute_step_{idx % 5}(ctx)\n'
                f'  File "app/services/core.py", line {110 + idx}, in execute_step_{idx % 5}\n'
                f'    raise {err_cls}("{msg}")\n'
                f"{variant_msg}"
            )
            err_type = extract_error_type(variant_msg, stack, code)
            fp = compute_incident_fingerprint(route, err_type, stack, variant_msg)
            inc_id = uuid.uuid4()
            incident_rows.append(
                {
                    "id": inc_id,
                    "project_id": project_id,
                    "fingerprint": fp,
                    "title": f"{err_type} on {route}: {variant_msg}"[:255],
                    "error_type": err_type,
                    "route": route,
                    "sample_stack_trace": stack,
                    "status": "open" if idx < 18 else ("resolved" if idx < 22 else "ignored"),
                    "occurrence_count": 0,
                    "first_seen_at": now - timedelta(hours=23),
                    "last_seen_at": now - timedelta(minutes=rng.randint(1, 120)),
                }
            )
            incident_meta.append((inc_id, method, route, code, variant_msg, stack))

        # Generate 10,000 HTTP events + 2,500 LLM spans across last 24h
        llm_models = [
            ("openai", "gpt-4o-mini", 420, 160, 0.34),
            ("openai", "gpt-4o", 980, 340, 0.92),
            ("anthropic", "claude-3-5-sonnet-latest", 740, 260, 0.65),
            ("gemini", "gemini-2.5-flash", 380, 140, 0.25),
        ]

        http_rows: list[dict] = []
        llm_rows: list[dict] = []
        inc_counts = {row["id"]: 0 for row in incident_rows}
        llm_req_pool: list[tuple[str, datetime]] = []

        for i in range(HTTP_EVENT_COUNT):
            ts = now - timedelta(seconds=rng.uniform(5.0, 23.5 * 3600.0))
            req_id = f"req-{i:06d}-{rng.randint(1000, 9999)}"
            is_error = (i % 10 == 0)  # 10% error rate
            if is_error:
                inc_id, method, route, status_code, err_msg, stack = incident_meta[
                    i % len(incident_meta)
                ]
                inc_counts[inc_id] += 1
                latency_ms = round(rng.uniform(250.0, 2400.0), 2)
                has_llm = route in ("/api/chat", "/api/summarize")
            else:
                method, route, base_lat, jitter, has_llm = routes_cfg[i % len(routes_cfg)]
                status_code = 404 if (i % 50 == 1) else 200
                err_msg = None
                stack = None
                inc_id = None
                latency_ms = round(max(4.0, base_lat + rng.uniform(-jitter, jitter * 2.5)), 2)

            http_rows.append(
                {
                    "id": uuid.uuid4(),
                    "project_id": project_id,
                    "request_id": req_id,
                    "incident_id": inc_id,
                    "method": method,
                    "route": route,
                    "status_code": status_code,
                    "latency_ms": latency_ms,
                    "error_message": err_msg,
                    "stack_trace": stack,
                    "timestamp": ts,
                }
            )
            if has_llm:
                llm_req_pool.append((req_id, ts))

        for row in incident_rows:
            row["occurrence_count"] = max(1, inc_counts[row["id"]])

        for j in range(LLM_SPAN_COUNT):
            req_id, ts = llm_req_pool[j % len(llm_req_pool)]
            provider, model, base_in, base_out, base_dur = llm_models[j % len(llm_models)]
            in_tok = max(10, base_in + rng.randint(-120, 450))
            out_tok = max(10, base_out + rng.randint(-60, 220))
            dur = round(max(0.05, base_dur + rng.uniform(-0.1, 0.8)), 3)
            span_status = "error" if (j % 40 == 0) else "ok"
            llm_rows.append(
                {
                    "id": uuid.uuid4(),
                    "project_id": project_id,
                    "request_id": req_id,
                    "span_id": f"span-{j:06d}-{rng.randint(1000, 9999)}",
                    "gen_ai_provider_name": provider,
                    "gen_ai_request_model": model,
                    "gen_ai_usage_input_tokens": in_tok,
                    "gen_ai_usage_output_tokens": out_tok,
                    "gen_ai_client_operation_duration": dur,
                    "estimated_cost_usd": estimate_llm_cost_usd(provider, model, in_tok, out_tok),
                    "status": span_status,
                    "error_message": "RateLimitError: 429" if span_status == "error" else None,
                    "timestamp": ts,
                }
            )

        # Add 500 background rows for secondary tenant so indexes actually filter by project_id
        for k in range(500):
            ts = now - timedelta(seconds=rng.uniform(10.0, 20 * 3600.0))
            http_rows.append(
                {
                    "id": uuid.uuid4(),
                    "project_id": secondary_project_id,
                    "request_id": f"sec-{k:05d}",
                    "incident_id": None,
                    "method": "GET",
                    "route": "/api/other",
                    "status_code": 200,
                    "latency_ms": round(rng.uniform(10.0, 90.0), 2),
                    "error_message": None,
                    "stack_trace": None,
                    "timestamp": ts,
                }
            )

        commit_rows = []
        for c in range(COMMIT_COUNT):
            commit_rows.append(
                {
                    "id": uuid.uuid4(),
                    "project_id": project_id,
                    "commit_sha": hashlib.sha1(f"perf-commit-{c}".encode()).hexdigest(),
                    "branch": "main",
                    "author_name": f"Dev {(c % 4) + 1}",
                    "message": f"perf: update handler module #{c}",
                    "diff_summary": f"modified: app/routes/mod_{c}.py (+{10 + c}/-{2 + c})",
                    "files_changed": [
                        {
                            "filename": f"app/routes/mod_{c}.py",
                            "status": "modified",
                            "additions": 10 + c,
                            "deletions": 2 + c,
                        }
                    ],
                    "committed_at": now - timedelta(hours=c * 1.4 + 0.5),
                }
            )

        # Bulk insert in chunks
        await db.execute(insert(Incident), incident_rows)
        for chunk_start in range(0, len(http_rows), 500):
            await db.execute(insert(HttpEvent), http_rows[chunk_start : chunk_start + 500])
        for chunk_start in range(0, len(llm_rows), 500):
            await db.execute(insert(LlmSpan), llm_rows[chunk_start : chunk_start + 500])
        await db.execute(insert(GitCommit), commit_rows)
        await db.commit()

    token = create_access_token(str(user_id))
    context = {
        "db_path": str(DB_PATH),
        "user_id": str(user_id),
        "email": user_email,
        "password": user_password,
        "jwt_token": token,
        "project_id": str(project_id),
        "secondary_project_id": str(secondary_project_id),
        "api_key": raw_api_key,
        "sample_incident_id": str(incident_rows[0]["id"]),
        "seeded_counts": {
            "primary_http_events": HTTP_EVENT_COUNT,
            "secondary_http_events": 500,
            "llm_spans": LLM_SPAN_COUNT,
            "incidents": len(incident_rows),
            "commits": len(commit_rows),
        },
    }
    CTX_PATH.write_text(json.dumps(context, indent=2), encoding="utf-8")
    await engine.dispose()
    elapsed = time.perf_counter() - t0
    size_mb = DB_PATH.stat().st_size / (1024 * 1024)
    print(
        f"Seeded {DB_PATH.name} ({size_mb:.2f} MB) in {elapsed:.2f}s: "
        f"{HTTP_EVENT_COUNT} primary http_events, {LLM_SPAN_COUNT} llm_spans, "
        f"{len(incident_rows)} incidents, {len(commit_rows)} commits."
    )


if __name__ == "__main__":
    asyncio.run(seed())
