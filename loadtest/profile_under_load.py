"""Phase 3 Under-Load Profiler: cProfile + SQLAlchemy query latency + EXPLAIN QUERY PLAN.

Runs the real FastAPI app on a local port inside a profiled Uvicorn process while
applying live concurrent HTTP load, then dumps:
  - loadtest/results/cprofile_top.txt (top functions by cumulative and self CPU time)
  - loadtest/results/profile_report.json (per-SQL-template timings, EXPLAIN plans, scaling test)
"""

from __future__ import annotations

import asyncio
import cProfile
import io
import json
import os
import pstats
import re
import shutil
import sqlite3
import sys
import threading
import time
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
LOADTEST_DIR = ROOT / "loadtest"
RESULTS_DIR = LOADTEST_DIR / "results"
DB_PATH = LOADTEST_DIR / "perf_profile.db"
DB_BACKUP_PATH = LOADTEST_DIR / "perf_test_baseline.db"
CTX_PATH = LOADTEST_DIR / "test_context.json"

# Prepare clean isolated DB copy before importing backend modules
shutil.copy2(DB_BACKUP_PATH, DB_PATH)

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_PATH.as_posix()}"
os.environ["JWT_SECRET_KEY"] = "loadtest-local-jwt-secret-key-at-least-32-bytes-long"
os.environ["ENCRYPTION_KEY"] = "NiqKCie38kNBqUdCmvOzYeTG-UxkJn4GDRGdNN_xkD8="
os.environ["ENABLE_RATE_LIMITING"] = "false"
os.environ["ENABLE_AUTO_EMBEDDING"] = "false"
os.environ["ENABLE_GITHUB_POLLER"] = "false"
os.environ["ENABLE_RETENTION_CLEANUP"] = "false"

sys.path.insert(0, str(BACKEND_DIR))

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from sqlalchemy import event, insert  # noqa: E402
from app.core.database import AsyncSessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.telemetry import HttpEvent  # noqa: E402

_WS_RE = re.compile(r"\s+")
_IN_RE = re.compile(r"IN \([^)]+\)", re.IGNORECASE)
_VALUES_RE = re.compile(r"VALUES\s*\([^)]+\)(?:\s*,\s*\([^)]+\))*", re.IGNORECASE)

query_stats: dict[str, list[float]] = defaultdict(list)


def _normalize_sql(stmt: str) -> str:
    s = _WS_RE.sub(" ", stmt.strip())
    s = _IN_RE.sub("IN (?...)", s)
    s = _VALUES_RE.sub("VALUES (...)", s)
    return s[:180]


@event.listens_for(engine.sync_engine, "before_cursor_execute")
def _before_exec(conn, cursor, statement, parameters, context, executemany):
    context._perf_t0 = time.perf_counter()


@event.listens_for(engine.sync_engine, "after_cursor_execute")
def _after_exec(conn, cursor, statement, parameters, context, executemany):
    t0 = getattr(context, "_perf_t0", None)
    if t0 is not None:
        ms = (time.perf_counter() - t0) * 1000.0
        key = _normalize_sql(statement)
        query_stats[key].append(ms)


def _percentile(vals: list[float], p: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, int(round((len(s) - 1) * (p / 100.0))))
    return round(s[idx], 3)


def _run_explain_plans(ctx: dict[str, Any]) -> dict[str, list[str]]:
    conn = sqlite3.connect(str(DB_PATH))
    cur = conn.cursor()
    pid = ctx["project_id"].replace("-", "")
    since = (datetime.now(UTC) - timedelta(hours=24)).isoformat()
    cutoff = (datetime.now(UTC) - timedelta(days=30)).isoformat()

    queries = {
        "overview_http_scan": (
            "SELECT timestamp, status_code, latency_ms FROM http_events "
            "WHERE project_id = ? AND timestamp >= ? ORDER BY timestamp ASC",
            (pid, since),
        ),
        "routes_distinct_llm_join": (
            "SELECT anon.method, anon.route, count(llm_spans.id), coalesce(sum(llm_spans.estimated_cost_usd), 0) "
            "FROM (SELECT DISTINCT method, route, request_id FROM http_events WHERE project_id = ? AND timestamp >= ?) AS anon "
            "JOIN llm_spans ON llm_spans.project_id = ? AND llm_spans.timestamp >= ? AND llm_spans.request_id = anon.request_id "
            "GROUP BY anon.method, anon.route",
            (pid, since, pid, since),
        ),
        "incidents_list_by_status_order": (
            "SELECT id, title, last_seen_at FROM incidents "
            "WHERE project_id = ? AND status = 'open' ORDER BY last_seen_at DESC LIMIT 100",
            (pid,),
        ),
        "retention_expired_http_scan": (
            "SELECT id FROM http_events WHERE timestamp < ? LIMIT 5000",
            (cutoff,),
        ),
        "retention_expired_llm_scan": (
            "SELECT id FROM llm_spans WHERE timestamp < ? LIMIT 5000",
            (cutoff,),
        ),
        "github_poller_active_projects": (
            "SELECT id FROM projects WHERE is_demo = 0 AND github_repo IS NOT NULL "
            "AND last_viewed_at IS NOT NULL AND last_viewed_at >= ?",
            (since,),
        ),
    }

    plans: dict[str, list[str]] = {}
    for name, (sql, params) in queries.items():
        rows = cur.execute(f"EXPLAIN QUERY PLAN {sql}", params).fetchall()
        plans[name] = [str(r[-1]) for r in rows]
    conn.close()
    return plans


async def _drive_load(ctx: dict[str, Any], base_url: str) -> dict[str, Any]:
    jwt_headers = {"Authorization": f"Bearer {ctx['jwt_token']}"}
    ingest_headers = {"X-API-Key": ctx["api_key"]}
    pid = ctx["project_id"]

    # Build a 50-event + 10-span ingest payload (10% errors)
    now_iso = datetime.now(UTC).isoformat()
    ingest_payload = {
        "http_events": [
            {
                "request_id": f"prof-{i}-{uuid.uuid4().hex[:8]}",
                "method": "POST" if i % 2 == 0 else "GET",
                "route": "/api/checkout" if i % 2 == 0 else "/api/products",
                "status_code": 503 if i % 10 == 0 else 200,
                "latency_ms": 140.5,
                "error_message": "ServiceUnavailableError: pool exhausted" if i % 10 == 0 else None,
                "stack_trace": (
                    'Traceback (most recent call last):\n  File "app/db.py", line 42, in acquire\n'
                    '    raise ServiceUnavailableError("pool exhausted")\n'
                    if i % 10 == 0
                    else None
                ),
                "timestamp": now_iso,
            }
            for i in range(50)
        ],
        "llm_spans": [
            {
                "request_id": f"prof-{j}-span",
                "span_id": uuid.uuid4().hex[:16],
                "gen_ai.provider.name": "openai",
                "gen_ai.request.model": "gpt-4o-mini",
                "gen_ai.usage.input_tokens": 500,
                "gen_ai.usage.output_tokens": 180,
                "gen_ai.client.operation.duration": 0.35,
                "status": "ok",
                "timestamp": now_iso,
            }
            for j in range(10)
        ],
    }

    timings: dict[str, list[float]] = defaultdict(list)
    status_counts: dict[str, dict[int, int]] = defaultdict(lambda: defaultdict(int))

    async with httpx.AsyncClient(base_url=base_url, timeout=30.0) as client:
        # Warm up 1 request
        await client.get("/api/v1/health")

        async def worker(wid: int) -> None:
            for step in range(8):
                mod = (wid + step) % 10
                t0 = time.perf_counter()
                try:
                    if mod < 4:
                        ep = "GET /metrics/overview"
                        r = await client.get(
                            f"/api/v1/projects/{pid}/metrics/overview?window=24h",
                            headers=jwt_headers,
                        )
                    elif mod < 6:
                        ep = "GET /metrics/routes"
                        r = await client.get(
                            f"/api/v1/projects/{pid}/metrics/routes?window=24h",
                            headers=jwt_headers,
                        )
                    elif mod < 8:
                        ep = "GET /metrics/llm"
                        r = await client.get(
                            f"/api/v1/projects/{pid}/metrics/llm?window=24h",
                            headers=jwt_headers,
                        )
                    elif mod == 8:
                        ep = "GET /incidents"
                        r = await client.get(
                            f"/api/v1/projects/{pid}/incidents",
                            headers=jwt_headers,
                        )
                    else:
                        ep = "POST /ingest"
                        r = await client.post(
                            "/api/v1/ingest",
                            json=ingest_payload,
                            headers=ingest_headers,
                        )
                    status_counts[ep][r.status_code] += 1
                except httpx.HTTPError:
                    status_counts[ep][0] += 1
                timings[ep].append((time.perf_counter() - t0) * 1000.0)

        await asyncio.gather(*(worker(i) for i in range(4)))

    return {
        ep: {
            "count": len(vals),
            "avg_ms": round(sum(vals) / len(vals), 2),
            "p50_ms": _percentile(vals, 50),
            "p95_ms": _percentile(vals, 95),
            "statuses": dict(status_counts[ep]),
        }
        for ep, vals in timings.items()
    }


async def _measure_data_volume_scaling(ctx: dict[str, Any], base_url: str) -> list[dict[str, Any]]:
    """Measure overview & routes latency at 10k vs 25k http_events to verify O(N log N) scaling."""
    jwt_headers = {"Authorization": f"Bearer {ctx['jwt_token']}"}
    pid = ctx["project_id"]
    results = []

    async with httpx.AsyncClient(base_url=base_url, timeout=60.0) as client:
        for label, extra_rows in [("~10k_rows", 0), ("~25k_rows", 15_000)]:
            if extra_rows > 0:
                now = datetime.now(UTC)
                proj_uuid = uuid.UUID(pid)
                rows = [
                    {
                        "id": uuid.uuid4(),
                        "project_id": proj_uuid,
                        "request_id": f"scale-{i}",
                        "incident_id": None,
                        "method": "GET" if i % 2 == 0 else "POST",
                        "route": f"/api/scale-route-{i % 6}",
                        "status_code": 200,
                        "latency_ms": 20.0 + (i % 500) * 0.7,
                        "error_message": None,
                        "stack_trace": None,
                        "timestamp": now - timedelta(seconds=(i % 70_000) + 10),
                    }
                    for i in range(extra_rows)
                ]
                async with AsyncSessionLocal() as db:
                    for start in range(0, len(rows), 1000):
                        await db.execute(insert(HttpEvent), rows[start : start + 1000])
                    await db.commit()

            ov_times = []
            rt_times = []
            for _ in range(3):
                t0 = time.perf_counter()
                r1 = await client.get(
                    f"/api/v1/projects/{pid}/metrics/overview?window=24h",
                    headers=jwt_headers,
                )
                ov_times.append((time.perf_counter() - t0) * 1000.0)
                assert r1.status_code == 200

            t0 = time.perf_counter()
            r2 = await client.get(
                f"/api/v1/projects/{pid}/metrics/routes?window=24h",
                headers=jwt_headers,
            )
            rt_times.append((time.perf_counter() - t0) * 1000.0)
            assert r2.status_code == 200

            results.append(
                {
                    "dataset": label,
                    "overview_avg_ms": round(sum(ov_times) / len(ov_times), 1),
                    "routes_avg_ms": round(sum(rt_times) / len(rt_times), 1),
                }
            )
    return results


def main() -> None:
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    ctx = json.loads(CTX_PATH.read_text(encoding="utf-8"))

    # Start uvicorn inside a background thread so we can cProfile its server loop directly
    config = uvicorn.Config(app, host="127.0.0.1", port=8010, log_level="warning")
    server = uvicorn.Server(config)

    profiler = cProfile.Profile()

    def _run_server() -> None:
        profiler.enable()
        try:
            server.run()
        finally:
            profiler.disable()

    srv_thread = threading.Thread(target=_run_server, daemon=True)
    srv_thread.start()

    # Wait for server ready
    base_url = "http://127.0.0.1:8010"
    for _ in range(60):
        try:
            r = httpx.get(f"{base_url}/api/v1/health", timeout=1.0)
            if r.status_code == 200:
                break
        except Exception:
            time.sleep(0.2)

    query_stats.clear()
    load_summary = asyncio.run(_drive_load(ctx, base_url))

    # Capture SQL stats from the concurrent mixed load BEFORE the scaling test adds rows
    sql_summary = []
    for sql_tpl, times in query_stats.items():
        sql_summary.append(
            {
                "query": sql_tpl,
                "calls": len(times),
                "total_ms": round(sum(times), 2),
                "avg_ms": round(sum(times) / len(times), 2),
                "p95_ms": _percentile(times, 95),
                "max_ms": round(max(times), 2),
            }
        )
    sql_summary.sort(key=lambda x: x["total_ms"], reverse=True)

    # Stop server & capture cProfile output before scaling inserts pollute profile
    server.should_exit = True
    srv_thread.join(timeout=10.0)

    cum_buf = io.StringIO()
    pstats.Stats(profiler, stream=cum_buf).sort_stats("cumulative").print_stats(45)
    tot_buf = io.StringIO()
    pstats.Stats(profiler, stream=tot_buf).sort_stats("tottime").print_stats(45)

    cprofile_txt = (
        "=== TOP 45 BY CUMULATIVE TIME ===\n"
        + cum_buf.getvalue()
        + "\n=== TOP 45 BY SELF (TOTTIME) ===\n"
        + tot_buf.getvalue()
    )
    (RESULTS_DIR / "cprofile_top.txt").write_text(cprofile_txt, encoding="utf-8")

    # Run EXPLAIN QUERY PLANs
    explain_plans = _run_explain_plans(ctx)

    # Run 10k vs 25k scaling probe on a fresh uvicorn thread
    config2 = uvicorn.Config(app, host="127.0.0.1", port=8011, log_level="warning")
    server2 = uvicorn.Server(config2)
    t2 = threading.Thread(target=server2.run, daemon=True)
    t2.start()
    for _ in range(60):
        try:
            if httpx.get("http://127.0.0.1:8011/api/v1/health", timeout=1.0).status_code == 200:
                break
        except Exception:
            time.sleep(0.2)
    scaling = asyncio.run(_measure_data_volume_scaling(ctx, "http://127.0.0.1:8011"))
    server2.should_exit = True
    t2.join(timeout=10.0)

    report = {
        "concurrent_load_summary": load_summary,
        "top_sql_queries": sql_summary,
        "explain_query_plans": explain_plans,
        "data_volume_scaling": scaling,
    }
    (RESULTS_DIR / "profile_report.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    print("Profiling complete! Wrote cprofile_top.txt and profile_report.json.")
    print("\nTop 8 SQL queries by total time:")
    for row in sql_summary[:8]:
        print(
            f"  calls={row['calls']:4d} total={row['total_ms']:7.1f}ms avg={row['avg_ms']:6.2f}ms "
            f"p95={row['p95_ms']:6.2f}ms | {row['query'][:95]}"
        )
    print("\nData-volume scaling:")
    for row in scaling:
        print(f"  {row['dataset']}: overview={row['overview_avg_ms']}ms, routes={row['routes_avg_ms']}ms")


if __name__ == "__main__":
    main()
