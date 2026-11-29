# Performance Predictions & Architectural Bottleneck Analysis (`PREDICTIONS.md`)

> **Phase 1 Lock-In Notice:** Written strictly from static code inspection on **2026-11-28** *before* executing any load test, benchmark, or profiler run. None of the estimates below will be modified after Phase 2 begins; all gaps will be reconciled in `REPORT.md`.

---

## 1. System Architecture Map

AppHealthTele is a multi-tenant AI-Native Application & LLM Observability Hub consisting of:
- **Backend API:** FastAPI (`Python 3.13`, `uvicorn`, async SQLAlchemy 2.x, Pydantic v2) — `backend/app/main.py`
- **Frontend Dashboard:** Next.js 16 App Router (client-side `fetch` via `frontend/src/lib/api.ts`, no SSR data proxy)
- **Push Reporter SDKs:** Zero-dependency Python (`sdk/python`) and TypeScript (`sdk/typescript`) bounded-RAM batching clients pushing to `POST /api/v1/ingest`
- **Database:** PostgreSQL 16 + `pgvector` (production/Supabase) or cross-dialect SQLite (`aiosqlite`, local/test)

```mermaid
flowchart LR
    SDK["SDKs (Python / TS)\nBatch 50 events / 5s"] -->|POST /api/v1/ingest\nX-API-Key| MW
    UI["Next.js Dashboard\n3 parallel fetches/load"] -->|GET /metrics/*, /incidents, /git\nBearer JWT| MW
    AuthC["Auth / Diagnostics Clients"] -->|POST /auth/*, /diagnostics/*| MW

    subgraph FastAPI ["FastAPI (1 Uvicorn Worker Process)"]
        MW["ASGI Middleware Stack\n1. CORS\n2. MaxBodySizeMiddleware (buffers full body)\n3. RateLimitMiddleware (in-memory sliding window)"]
        MW --> DEPS["Auth Dependencies\nget_current_user (SELECT users)\nget_owned_project (SELECT projects)\nget_project_by_api_key (JOIN + UPDATE last_used_at)"]
        DEPS --> ROUTES["API v1 Routers\n/health, /auth, /projects, /ingest,\n/metrics/{overview,routes,llm},\n/incidents, /git, /ai, /diagnostics, /demo"]
        ROUTES --> SVC["Services\nmetrics_service (Python percentiles/bucketing)\nclustering (Regex + SHA-256 + ON CONFLICT)\nrag_engine (SQL + FastEmbed + LiteLLM)\ndemo_seeder (loop inserts + inline ONNX)"]
        BG1["BG Worker 1: EmbeddingQueueWorker\nasyncio.Queue(500), FastEmbed ONNX in threadpool"]
        BG2["BG Worker 2: github_poller_loop\nEvery 300s, sequential GitHub REST + diffs"]
        BG3["BG Worker 3: retention_cleanup_loop\nEvery 3600s, batched DELETE WHERE timestamp < cutoff"]
        ROUTES -.->|enqueue_incidents| BG1
    end

    SVC --> DB[("SQLAlchemy AsyncEngine\nDefault pool: 5 + 10 overflow\nPostgres 16 / SQLite aiosqlite")]
    BG1 --> DB
    BG2 --> DB
    BG3 --> DB
    SVC -.->|LiteLLM HTTP 60s timeout| LLM["External BYOK LLM API"]
    BG2 -.->|httpx 10s timeout| GH["GitHub REST API"]
```

### 1.1 Entry Points & Middleware Chain (`backend/app/main.py`)
Requests traverse middleware in reverse registration order:
1. **`CORSMiddleware`** (`main.py:69-75`) — Header validation.
2. **`MaxBodySizeMiddleware`** (`core/middleware.py:36-122`) — For every non-`GET`/`HEAD`/`OPTIONS` request, streams and buffers the **entire request body in memory** (`chunks` -> `b"".join(chunks)`, capped at 2 MiB for `/ingest`, 64 KiB elsewhere) and replays it via a custom `replay_receive` closure before FastAPI/Pydantic parses JSON.
3. **`RateLimitMiddleware`** (`core/middleware.py:189-246`) — In-process `SlidingWindowRateLimiter` (`max_keys=10,000`, `deque[float]` per key). Active by default (`ENABLE_RATE_LIMITING=True`):
   - `/api/v1/auth/*`: **20 req/min** (0.33 req/s) per client IP (`X-Forwarded-For` or socket IP)
   - `/api/v1/ingest`: **300 req/min** (5.0 req/s) per hashed `X-API-Key` / `Bearer` token
   - `/api/v1/projects/*/diagnostics/*`: **20 req/min** (0.33 req/s) per client IP
   - All `/metrics/*`, `/incidents/*`, `/projects/*`, `/health`: **unthrottled**.

### 1.2 Request Flows & Database Access (`backend/app/core/database.py`, `deps.py`)
- **Engine & Pool:** `create_async_engine(..., echo=False, future=True)` with **default SQLAlchemy pool settings** (`pool_size=5`, `max_overflow=10` => **15 max concurrent connections**, `pool_timeout=30s`). On PostgreSQL: `pool_pre_ping=True` (adds a liveness ping per checkout) and `statement_cache_size=0` on Supabase/PgBouncer (disables prepared statement caching). On SQLite (`aiosqlite`), SQLAlchemy uses `NullPool` or single-thread serialized file I/O with a single database-wide writer lock.
- **Per-Request Auth Overhead (`core/deps.py`):**
  - Every JWT-protected project endpoint executes **2 sequential DB round-trips** before reaching business logic: `SELECT users WHERE id = ?` (`deps.py:42`) followed by `SELECT projects WHERE id = ? AND owner_id = ?` (`deps.py:59`).
  - Every `/ingest` request executes `SELECT api_keys JOIN projects WHERE key_hash = ? AND revoked_at IS NULL` (`deps.py:89-93`) and **mutates `api_key.last_used_at = datetime.now(UTC)`** (`deps.py:102`).
- **Caching:** **None.** Zero application-level caching (no Redis, no in-memory TTL cache for users, projects, API keys, or metrics rollups). Every dashboard refresh re-scans raw telemetry tables from scratch.

### 1.3 External Calls & Background Jobs (`main.py:22-56`)
- **External Calls:**
  - `rag_engine.py:99-140`: `litellm.acompletion(..., timeout=60.0)` with per-request `SSRFGuardedAsyncTransport` (`max_keepalive_connections=0` — fresh TCP+TLS+DNS handshake on every custom-endpoint call).
  - `github_poller.py:113-289`: `httpx.AsyncClient(timeout=10.0)` to `api.github.com` (1 list call + up to 10 sequential per-commit diff fetches).
- **Background Workers (all co-located in the single Uvicorn process):**
  1. `EmbeddingQueueWorker` (`services/embeddings.py:406-562`): Single consumer loop, `asyncio.Queue(maxsize=500)`, `batch_size=10`. Runs `FastEmbed` ONNX CPU inference in `asyncio.to_thread()`.
  2. `github_poller_loop` (`services/github_poller.py:330-345`): Sleeps 300s, queries active projects (`last_viewed_at >= now - 30m`), syncs sequentially.
  3. `retention_cleanup_loop` (`services/retention.py:75-91`): Sleeps 3600s, deletes expired `http_events` and `llm_spans` in batches of 5,000 (up to 20 batches/tick).

---

## 2. Static Bottleneck Inventory (Ranked by Predicted Impact)

| # | Severity | Bottleneck | Exact Location | Mechanism / Root Cause |
|---|---|---|---|---|
| **B1** | Critical | **Unbounded raw row fetching + 4× Python Timsorts on the event loop in `metrics_service`** | `backend/app/services/metrics_service.py:46-60, 78-168, 194-267, 381-408` | `get_overview_metrics()` and `get_route_metrics()` load **every** `HttpEvent` and `LlmSpan` row in the time window (`1h`–`30d`) into Python RAM with no SQL `GROUP BY`, `date_trunc`, `percentile_cont`, or `LIMIT`. `compute_percentile()` calls `sorted(values)` from scratch on every call — sorting the full latency array **twice** (p50 & p95) plus sorting every time bucket or route **twice** synchronously on the single asyncio event loop thread. `get_llm_metrics()` scans all `llm_spans` a second time for timeseries bucketing. |
| **B2** | Critical | **Hidden `UPDATE projects` + `COMMIT` on `GET /metrics/overview`** | `backend/app/api/v1/metrics.py:25-26` | Every `GET /metrics/overview` writes `project.last_viewed_at = now` and commits before running 3 `SELECT`s. On SQLite this acquires an exclusive **database-wide write lock on every read**, causing lock contention and `database is locked` errors under concurrency. On PostgreSQL it creates hot-row lock contention and MVCC dead-tuple bloat on the `projects` row. |
| **B3** | Critical | **Hot-row `UPDATE api_keys.last_used_at` + ORM row-by-row inserts + duplicate regex fingerprinting on `POST /ingest`** | `backend/app/core/deps.py:102`, `backend/app/api/v1/ingest.py:43-119`, `backend/app/services/clustering.py:59-96, 196-231` | (a) Every ingest updates the same `api_keys` row and holds its row lock through the full batch commit (serializing concurrent SDK pushes for the same key in Postgres and holding the global write lock in SQLite). (b) Instantiates up to 1,000 ORM objects via `db.add()` instead of Core bulk `INSERT`. (c) `ingest.py:51-59` computes `extract_error_type` + `compute_incident_fingerprint` (6 regexes over up to 16 KB stack trace + SHA-256), then `aggregate_incident_deltas` (`clustering.py:202-208`) **re-runs the exact same regexes and SHA-256 a second time** on the event loop. |
| **B4** | High | **Single Uvicorn worker + default `5+10` DB pool + zero caching + 2 auth DB queries/req** | `backend/Dockerfile:19`, `docker-compose.yml:39`, `backend/app/core/database.py:70, 79`, `backend/app/core/deps.py:42, 59` | App runs as 1 Python process (1 event loop, 1 GIL). Every authenticated project request makes 2 sequential DB round-trips (`users`, `projects`) with zero caching. Default `pool_size=5, max_overflow=10` (15 connections max) + `pool_pre_ping=True` caps DB concurrency. Frontend dashboard (`page.tsx:137-147`) fires 3 concurrent API calls per load, multiplying DB load 3×. |
| **B5** | High | **Expensive `SELECT DISTINCT` subquery + heap-fetch join in `GET /metrics/routes`** | `backend/app/services/metrics_service.py:206-230` | `SELECT DISTINCT method, route, request_id FROM http_events WHERE project_id = ? AND timestamp >= ?` joined with `llm_spans` forces a temp sort/hash-aggregate over all events in the window; existing `(project_id, timestamp)` index does not cover `(method, route, request_id)`. |
| **B6** | High | **Long-held DB sessions + N+1 deletes + ONNX CPU spikes in RAG `/diagnostics/*` & `demo/seed`** | `backend/app/services/rag_engine.py:169-376`, `backend/app/services/embeddings.py:212-319, 384-403`, `backend/app/services/demo_seeder.py:186, 245-250` | `/diagnostics/*` runs `get_overview_metrics()` + `get_route_metrics()` sequentially, loads **all** `knowledge_embeddings` for the project into Python, runs N+1 `DELETE` statements per pending item, runs CPU-heavy FastEmbed ONNX inference, and then holds the `AsyncSession` scope open across a 60s `litellm.acompletion()` external call. On SQLite, `search_knowledge()` loads all 384-float JSON vectors into Python for linear cosine similarity. |
| **B7** | Medium | **Bcrypt cost-12 CPU saturation on `/auth/login` & `/auth/signup`** | `backend/app/core/security.py:18-36`, `backend/app/api/v1/auth.py:37, 68` | Although offloaded via `asyncio.to_thread()`, bcrypt cost=12 consumes ~150–250 ms of CPU per call, quickly saturating all host CPU cores and starving the event loop / ONNX worker; default rate limit caps per-IP traffic at 20 req/min (0.33 req/s). |
| **B8** | Medium | **Hard in-process rate-limit ceilings (`429`) & non-shared worker state** | `backend/app/core/config.py:70-74`, `backend/app/core/middleware.py:124-246` | Default limits cap `/ingest` at **300 req/min (5 req/s)** per API key and `/auth/*` and `/diagnostics/*` at **20 req/min (0.33 req/s)** per IP. In-process `dict` state won't coordinate across multi-worker deployments; `_extract_client_ip` trusts spoofable `X-Forwarded-For`. |
| **B9** | Medium | **Missing indexes for retention cleanup, incident listing, and active-project polling** | `backend/app/models/telemetry.py:20-89`, `backend/app/services/retention.py:29-32`, `backend/app/api/v1/incidents.py:37-40`, `backend/app/services/github_poller.py:304-310` | (1) `http_events` and `llm_spans` lack a standalone `(timestamp)` index — hourly `retention.py` (`WHERE timestamp < cutoff LIMIT 5000`) executes a **full table scan**. (2) `incidents` lacks `(project_id, status, last_seen_at DESC)` — list/count queries scan all project incidents and sort in memory. (3) `projects` lacks an index on `last_viewed_at` for `github_poller_loop`. |
| **B10** | Low–Med | **Sequential GitHub diff fetching & inline N+1 embedding in `github_poller.py`** | `backend/app/services/github_poller.py:200-221, 272-274, 314-325` | Polls active projects one-by-one, fetches up to 10 commit diffs sequentially (up to 10× network RTT), and calls `index_commit()` one-by-one inside the request/poll transaction. |

---

## 3. Environment Assumptions & Capacity Estimation Methodology

### 3.1 Local Stress-Test Environment (Primary Prediction Target for Phase 2)
Because `backend/.env` points to a remote Supabase instance (which must **never** be load-tested) and neither Docker nor `pgvector` is installed locally, Phase 2 will execute against an isolated **local** environment:
- **Host Hardware:** Windows 11 (`AMD64 Family 25 Model 80`, Ryzen 5000-series **6 physical cores / 12 logical CPUs**), **7.36 GB RAM** (~0.76–1.5 GB free RAM — server and load generator share the host, reserving ~15–20% CPU for the load generator).
- **App Runtime:** 1× `uvicorn app.main:app` process (`Python 3.13.13`), default asyncio event loop, `ENABLE_GITHUB_POLLER=false`, `ENABLE_RETENTION_CLEANUP=false`, `ENABLE_AUTO_EMBEDDING=false` for deterministic core telemetry testing (ONNX embedding impact profiled separately).
- **Database:** Local file-backed SQLite (`sqlite+aiosqlite:///loadtest/perf_test.db`, default journal mode as configured by `database.py` with zero custom SQLite pragmas!) seeded with a realistic medium-scale project:
  - **10,000 `http_events`** across 6 routes over the last 24h (~10% error rate with stack traces)
  - **2,500 `llm_spans`** linked to `/api/chat` and `/api/summarize` requests
  - **25 `incidents`**, **15 `git_commits`**, **2 projects**, **2 API keys**
- **Network:** Loopback `127.0.0.1` (<0.5 ms TCP RTT).
- **Rate Limiting:** Tested in two modes:
  1. **Default Config (`ENABLE_RATE_LIMITING=true`):** Verifies the hard HTTP 429 ceilings (`5 req/s` ingest, `0.33 req/s` auth).
  2. **Uncapped Capacity Mode (`ENABLE_RATE_LIMITING=false`):** Measures true server, event-loop, CPU, and DB limits.
- **Definition of "Maximum Sustainable Load":** Highest throughput (req/s) and concurrent users (VUs) where **error rate < 1%** AND **p95 latency < 500 ms** (for reads/ingest; `< 1,000 ms` for bcrypt login).

### 3.2 Reference Production/Staging Environment (Docker Compose + PostgreSQL 16)
For deployment planning, we also estimate limits for the repository's `docker-compose.yml` topology:
- 1× Uvicorn worker (2 vCPU, 2 GB RAM) + PostgreSQL 16 + pgvector (2 vCPU, 4 GB RAM, 1–2 ms LAN RTT, default SQLAlchemy pool `5 + 10 = 15`, same 10,000 `http_events` / 2,500 `llm_spans` active window).

---

## 4. Quantitative Load Predictions (Pre-Test Lock-In)

### 4.1 Per-Endpoint Service-Time Reasoning (Local `1 Uvicorn + SQLite` @ 10k HTTP / 2.5k LLM rows)

1. **`GET /api/v1/health`** (`SELECT 1`):
   - Per-request service time: ~1.5–2.5 ms (ASGI + `aiosqlite` threadpool hop + `SELECT 1`).
   - Single event loop + `aiosqlite` serialization: **~400–650 req/s** sustainable; breaking point ~600–900 req/s.
2. **`GET /api/v1/projects/{id}/metrics/overview?window=24h`**:
   - Auth (`SELECT user` + `SELECT project`): ~1.5 ms
   - Hidden write (`UPDATE projects SET last_viewed_at` + SQLite `COMMIT` fsync): **~5–15 ms** + acquires global write lock!
   - `SELECT` 10,000 `http_events` scalar tuples via `aiosqlite` + SQLAlchemy: **~25–45 ms**
   - `SELECT` 2,500 `llm_spans` scalar tuples: **~8–15 ms**
   - `COUNT(incidents)`: ~0.5 ms
   - Python event-loop CPU (10k `_bucket_timestamp()` + `as_utc()` + `fromtimestamp()`, 2× `sorted(10k)`, 24×2 bucket sorts, Pydantic): **~15–25 ms**
   - Total serialized service time: **~55–100 ms/req** -> **~10–18 req/s** sustainable (**~4–8 concurrent VUs**). Beyond ~10–15 VUs, the `UPDATE projects` SQLite write lock will queue requests sharply and trigger `OperationalError: database is locked` (HTTP 500) once busy timeout (5s) is exceeded.
3. **`GET /api/v1/projects/{id}/metrics/routes?window=24h`**:
   - Read-only (no write lock!).
   - Auth (~1.5 ms) + `SELECT` 10,000 `http_events` (~25–45 ms) + `SELECT DISTINCT (method, route, request_id)` subquery JOIN `llm_spans` (~20–45 ms) + Python grouping & 2× per-route `sorted()` (~10–20 ms).
   - Total service time: **~55–110 ms/req** -> **~10–18 req/s** sustainable (**~5–10 concurrent VUs**). No lock errors under read-only load, but p95 degrades linearly once event loop CPU hits 100%.
4. **`GET /api/v1/projects/{id}/metrics/llm?window=24h`**:
   - Read-only, smaller table (2,500 rows).
   - Auth (~1.5 ms) + SQL `GROUP BY` (~4–8 ms) + top 50 spans & `IN` route join (~3–6 ms) + 2,500-row scan & Python bucketing (~10–18 ms).
   - Total service time: **~20–35 ms/req** -> **~28–50 req/s** sustainable (**~12–20 concurrent VUs**).
5. **`GET /api/v1/projects/{id}/incidents`**:
   - Read-only, 25 rows (`LIMIT 100`).
   - Auth (~1.5 ms) + indexed project scan + sort 25 rows + Pydantic (~3–6 ms).
   - Total service time: **~5–10 ms/req** -> **~100–180 req/s** sustainable (**~20–40 concurrent VUs**).
6. **`POST /api/v1/ingest`** (50 `http_events` [10% failing with stack traces] + 10 `llm_spans` per batch):
   - **Default rate-limited mode:** Hard ceiling at **5.0 req/s (300 req/min)** per API key -> HTTP 429 above 5 req/s.
   - **Uncapped mode:** `MaxBodySizeMiddleware` buffering (~0.5 ms) + Pydantic 60-item validation (~3–5 ms) + `SELECT api_key JOIN project` + `UPDATE last_used_at` (~1 ms) + 2× regex fingerprinting on 5 errors (~1–2 ms) + `ON CONFLICT` incident upsert (~1–2 ms) + 60 ORM `db.add()` & `COMMIT` fsync (**~12–25 ms** holding SQLite write lock).
   - Total service time: **~20–40 ms/req** -> **~25–45 batch req/s** (1,250–2,250 events/s) sustainable at **~4–8 concurrent VUs**; above ~15–25 concurrent writers, SQLite writer lock contention pushes p95 > 500 ms and risks `database is locked` (500s).
7. **`POST /api/v1/auth/login`** (bcrypt cost=12 via `asyncio.to_thread`):
   - **Default rate-limited mode:** Hard ceiling at **0.33 req/s (20 req/min)** per IP -> HTTP 429.
   - **Uncapped mode:** ~180–260 ms single-core bcrypt CPU time. `bcrypt` releases the GIL, scaling across ~6 physical cores -> **~22–34 req/s** sustainable at **~8–12 concurrent VUs**; above 12 VUs CPU hits 100% and latency climbs linearly (~40 ms/VU).
8. **Mixed Realistic Workload** (40% `/metrics/overview`, 20% `/metrics/routes`, 15% `/metrics/llm`, 15% `/incidents`, 10% `/ingest` 50-event batches — rate limiting disabled):
   - Weighted average service time ~45–75 ms, **compounded severely** by SQLite write-lock collisions between `GET /metrics/overview` (`UPDATE projects`) and `POST /ingest` (`INSERT` + `UPDATE api_keys`).
   - Predicted sustainable load: **~15–25 total req/s** at **~6–12 concurrent VUs**; breaking point around **20–35 VUs** with p95 > 1,500 ms and `database is locked` HTTP 500 spikes!

### 4.2 Summary Predictions Table

| Endpoint / Flow | Local Test Env (`1 Uvicorn + SQLite`, 10k HTTP / 2.5k LLM) — Max Sustainable RPS | Local Test Env — Max Concurrent Users (p95 < 500ms, err < 1%) | Local Test Env — Predicted Breaking Point & Failure Mode | Ref. Prod Env (`1 Uvicorn + PG 16`, pool 5+10) — Est. Max Sustainable RPS |
|---|---:|---:|---|---:|
| `GET /api/v1/health` | **400 – 650 req/s** | 25 – 40 VUs | ~700–900 req/s (event loop + aiosqlite queue) | 600 – 1,000 req/s |
| `GET /metrics/overview?window=24h` | **10 – 18 req/s** | 4 – 8 VUs | ~15–25 VUs (SQLite write lock from `last_viewed_at` + Python 4× sort CPU -> p95 > 1s & 500 lock errors) | 15 – 28 req/s |
| `GET /metrics/routes?window=24h` | **10 – 18 req/s** | 5 – 10 VUs | ~20–30 VUs (event-loop CPU 100% from 10k row hydration + `DISTINCT` join + sorts -> p95 > 2s) | 15 – 25 req/s |
| `GET /metrics/llm?window=24h` | **28 – 50 req/s** | 12 – 20 VUs | ~35–50 VUs (event-loop CPU saturation on 2.5k scan + Python bucketing) | 40 – 70 req/s |
| `GET /incidents` | **100 – 180 req/s** | 20 – 40 VUs | ~50–80 VUs (event loop + auth 2-query overhead) | 120 – 220 req/s |
| `POST /ingest` (50 HTTP + 10 LLM) — *Rate-Limited* | **5.0 req/s** (300/min) | 1 – 5 VUs | >5 req/s per API key -> **HTTP 429** | **5.0 req/s** (HTTP 429) |
| `POST /ingest` (50 HTTP + 10 LLM) — *Uncapped* | **25 – 45 req/s** | 4 – 8 VUs | ~15–25 VUs (SQLite single-writer lock contention -> p95 > 1s & `database is locked` 500s) | 30 – 60 req/s (PG `api_keys` hot-row lock) |
| `POST /auth/login` — *Rate-Limited* | **0.33 req/s** (20/min) | 1 VU | >20 req/min per IP -> **HTTP 429** | **0.33 req/s** (HTTP 429) |
| `POST /auth/login` — *Uncapped* | **22 – 34 req/s** | 8 – 12 VUs | ~15–20 VUs (100% CPU from bcrypt cost-12 -> linear latency spike > 1s) | 8 – 14 req/s (2 vCPU container) |
| **Mixed Dashboard + Ingest Flow** (*Uncapped*) | **15 – 25 req/s** | 6 – 12 VUs | ~20–35 VUs (`overview` + `ingest` write-lock deadlock/contention + event loop saturation -> p95 > 1.5s & 5xx) | 20 – 35 req/s |

### 4.3 Scaling Degradation Prediction (Data-Volume Sensitivity)
Because `metrics_service.py` scales as **$O(N \log N)$ in Python** on the single event loop:
- At **10k** `http_events` in window: `overview` ~55–100 ms -> ~10–18 req/s.
- At **50k** `http_events` in window: `overview` ~300–550 ms -> **~2–3 req/s** (1 single user refreshing the dashboard stalls the entire backend for ~0.5s).
- At **200k** `http_events` in window: `overview` ~1.5–2.5 s -> **<1 req/s**, >100 MB per-request RAM spikes -> OOM risk on 7.4 GB host or 2 GB container under 10 concurrent users.
