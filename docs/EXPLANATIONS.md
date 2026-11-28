# Explanations & Design Decisions — AppHealthTele

> Layman-friendly and interview-ready explanations of why each piece of the architecture exists, how data flows through it, and what trade-offs we intentionally made.

---

## Step 0: Architectural Overview & Core Trade-offs

### 1. Why Outbound Push Telemetry Instead of Pull/Scraping?
- **Plain English:** Instead of our hub trying to reach inside your web apps to ask "how are you doing?", your web apps bundle small status reports in memory and periodically mail them outward to our `/api/v1/ingest` mailbox.
- **Interview Rationale:** Host applications often run behind NAT, private VPCs, serverless functions, or firewalls where inbound scraping is impossible or insecure. A push model requires only a single outbound HTTPS endpoint and a per-project API key, making self-hosting and multi-tenant isolation clean and firewall-friendly.

### 2. Why Non-Blocking RAM Buffering in the SDKs?
- **Plain English:** If your monitoring tool slows down or goes offline, it must never slow down or crash the customer-facing app you are monitoring.
- **Interview Rationale:** Both `sdk/typescript` and `sdk/python` record HTTP and LLM events into a bounded in-memory buffer (`O(1)` append) and flush asynchronously on a timer (e.g., every 5s) or batch threshold (e.g., 50 events). A hard max queue cap drops oldest/excess events under sustained outage to prevent unbounded RAM growth, and all network exceptions are swallowed silently so observability remains strictly non-intrusive.

### 3. Why OpenTelemetry GenAI Semantic Conventions + `request_id` Linking?
- **Plain English:** When a user hits `/api/chat` and it takes 6 seconds and costs \$0.04, you want to know *which* API route triggered *which* LLM call and *why* it was slow.
- **Interview Rationale:** Using standard OpenTelemetry GenAI attribute names (`gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.client.operation.duration`) prevents vendor lock-in and aligns with industry standards. Attaching the parent HTTP `request_id` to each LLM span lets us attribute token burn and latency directly to specific API endpoints.

### 4. Why Conditional ETag GitHub Polling Instead of Webhooks (for v1)?
- **Plain English:** Setting up GitHub webhooks requires public URLs, webhook secrets, and ngrok during local development. Instead, our backend politely asks GitHub every 5 minutes: "Has anything changed since tag X?" If not, GitHub says "304 Not Modified" at zero rate-limit cost.
- **Interview Rationale:** Using `If-None-Match` ETag headers makes polling work seamlessly on localhost and behind firewalls while preserving GitHub API rate limits (304 responses do not count against the primary core rate limit). Lazy diff fetching ensures we only request commit diffs when a genuinely new `commit_sha` appears, and polling runs only for recently active projects.

### 5. Why "Incident-First RAG" Instead of Embedding Raw Logs?
- **Plain English:** Embedding millions of repetitive log lines ("200 OK", "200 OK") wastes RAM, disk, and vector search quality—like putting every receipt in a filing cabinet when you only need to investigate the broken machines.
- **Interview Rationale:**
  - **Stage 1 (Deterministic SQL + Clustering):** SQL computes exact p50/p95 latencies, error spikes, and token costs without hallucination. Identical stack traces are normalized (stripping line numbers/memory addresses) and hashed into deduplicated `Incident` records.
  - **Stage 2 (Local `FastEmbed` + `pgvector`):** Only high-signal artifacts—incident summaries, commit diffs, and route anomaly summaries—are chunked (`<= 256` tokens) and embedded locally via `FastEmbed` (`all-MiniLM-L6-v2` quantized ONNX CPU, 384 dims). Zero external embedding API keys or GPU required.
  - **Stage 3 (Hybrid Grounded Context):** At query time, exact SQL metrics + top-`k` semantic matches (`pgvector` HNSW cosine search) are combined into a compact prompt for LiteLLM.

### 6. Why Optional BYOK via LiteLLM (100% Usable Without AI)?
- **Plain English:** Developers shouldn't have to pay for or connect an LLM key just to see latency charts, error clusters, or token spend. AI diagnostics are an optional superpower on top of solid deterministic charts.
- **Interview Rationale:** LiteLLM provides one unified adapter across OpenAI, Anthropic, Google Gemini, and any OpenAI-compatible endpoint (OpenRouter, Groq, Ollama, Azure). Stored keys are encrypted at rest using Fernet (AES-128-CBC + HMAC-SHA256 via `cryptography`, or AES-256-GCM wrapper) and never returned in API responses; a session-only mode avoids persisting keys to PostgreSQL entirely.

### 7. Why Built-In Demo & Chaos Mode?
- **Plain English:** A portfolio visitor or recruiter won't install an SDK on their own production app just to test your dashboard. One click should populate realistic data and let them "break" the app on purpose to watch alerts, deploy markers, and RAG diagnostics react live.
- **Interview Rationale:** Seeding a realistic demo project plus interactive Chaos Controls (`503 Spike`, `Latency Regression`, `Token Leak`) turns the app into a self-contained interactive proof of end-to-end telemetry ingestion, incident clustering, commit correlation, and RAG root-cause analysis.

---

## Phase 1: Foundation, Infrastructure & Multi-Tenant Core

### What We Built
- **Containerized Stack (`docker-compose.yml`, `.env.example`):** Defined PostgreSQL 16 (`pgvector/pgvector:pg16` with `pg_isready` healthcheck), FastAPI backend (`alembic upgrade head && uvicorn`), and Next.js 16 frontend.
- **Multi-Tenant Database & Migrations (`backend/app/models/`, `backend/alembic/`):** Created all 9 SQLAlchemy async models (`User`, `Project`, `ApiKey`, `Incident`, `HttpEvent`, `LlmSpan`, `GitCommit`, `KnowledgeEmbedding`, `AiProviderConfig`) and the `0001_initial_schema.py` migration enabling `CREATE EXTENSION IF NOT EXISTS vector;` and an HNSW cosine index on `knowledge_embeddings(embedding)`.
- **Security & Tenant Isolation (`backend/app/core/security.py`, `deps.py`):** Implemented bcrypt password hashing, HS256 JWT authentication, SHA-256 Project API Key generation (`aht_live_` prefix + one-time plaintext return), Fernet encryption at rest for secrets (GitHub PATs and future BYOK keys), and strict `get_owned_project` checks returning `404` on cross-tenant access.
- **Auth, Project & API Key UI (`frontend/`):** Built `/`, `/login`, `/signup`, and `/dashboard` using Next.js 16 (App Router), TypeScript, Tailwind CSS v4, and the Inter font with dark/light theme toggle, project switching/creation, and one-time API key reveal + revocation.

### How Data Flows
1. A developer signs up (`POST /api/v1/auth/signup`) or logs in (`POST /api/v1/auth/login`), receiving a signed JWT stored client-side.
2. Authenticated requests to `/api/v1/projects` pass `Authorization: Bearer <jwt>`, verified by `get_current_user`, and all queries filter by `owner_id == current_user.id`.
3. Generating a key (`POST /api/v1/projects/{id}/keys`) creates a 256-bit URL-safe token (`aht_live_...`), stores only `key_prefix` (16 chars) and `SHA-256(raw_key)` in `api_keys`, and returns `raw_key` exactly once.

### Key Design Decisions & Trade-offs
- **Cross-Dialect `EmbeddingVector` TypeDecorator:** Renders `pgvector.sqlalchemy.Vector(384)` on PostgreSQL and `JSON` on SQLite. *Trade-off:* Allows fast, zero-Docker async unit/integration tests via `sqlite+aiosqlite` while preserving native HNSW `vector(384)` indexing in PostgreSQL/Alembic.
- **SHA-256 for Machine API Keys vs. bcrypt for Passwords:** High-entropy API keys (`secrets.token_urlsafe(32)`) are hashed with SHA-256 so `/ingest` authentication stays sub-millisecond under batch load, while human passwords use salted `bcrypt`.
- **404 on Cross-Tenant Access:** `get_owned_project` returns `404 Not Found` rather than `403 Forbidden` when another user requests a project UUID, preventing project existence enumeration.

---

## Phase 2: Telemetry Ingestion & Incident Clustering

### What We Built
- **API Key Push Auth (`backend/app/core/deps.py`):** `get_project_by_api_key` authenticates `X-API-Key` or `Authorization: Bearer <key>` against active (`revoked_at IS NULL`) SHA-256 hashes in `api_keys` and updates `last_used_at`.
- **Batch Ingestion (`backend/app/api/v1/ingest.py`, `backend/app/schemas/ingest.py`):** `POST /api/v1/ingest` accepts bounded batches (`<= 500` HTTP events and `<= 500` LLM spans), supporting OpenTelemetry GenAI dotted attribute names (`gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.client.operation.duration`) and linking LLM spans to HTTP requests via `request_id`.
- **Deterministic Incident Clustering & Costing (`backend/app/services/clustering.py`):** Normalizes stack traces (stripping line/column numbers, hex memory addresses, UUIDs, and volatile numbers), hashes `route + error_type + normalized_trace` into a SHA-256 `fingerprint`, deduplicates within and across batches, reopens `resolved` incidents on recurrence while respecting `ignored`, and calculates `estimated_cost_usd` server-side.
- **AI-Free SQL Metrics & Incidents (`backend/app/services/metrics_service.py`, `api/v1/metrics.py`, `api/v1/incidents.py`):** Computes exact traffic, 4xx/5xx error rates, linear-interpolated p50/p95 latencies, time-series buckets, per-route LLM cost attribution, and clustered incident drill-downs without any LLM dependency.

### How Data Flows
1. SDKs push batches to `POST /api/v1/ingest` with `X-API-Key`.
2. Each `HttpEvent` with `status_code >= 500` or an error/stack trace is fingerprinted and linked to an upserted `Incident` (`occurrence_count += 1`).
3. Each `LlmSpan` computes `estimated_cost_usd` from the server-side pricing table and stores `request_id` for route-level cost rollups.
4. Dashboard endpoints (`/metrics/overview`, `/metrics/routes`, `/metrics/llm`, `/incidents`) enforce `get_owned_project` and aggregate only rows isolated to `project_id`.

### Key Design Decisions & Trade-offs
- **Server-Side Clustering & Model Pricing:** Centralizing stack-trace fingerprinting and token pricing on the FastAPI server keeps client SDKs lightweight and allows instant pricing or normalization updates without SDK upgrades.
- **Cross-Dialect Percentile Interpolation:** `compute_percentile` uses linear interpolation matching PostgreSQL `percentile_cont`, ensuring identical p50/p95 numbers in both `asyncpg` production and `sqlite+aiosqlite` tests. *Trade-off:* Very large windows (>100k events/project) can later be moved to PostgreSQL-native `percentile_cont` SQL aggregation behind a dialect branch if needed.

---

## Phase 3: Non-Blocking Push Reporter SDKs (`sdk/typescript` & `sdk/python`)

### What We Built
- **Zero-Dependency TypeScript SDK (`sdk/typescript/`):** `TelemetryClient`, `AsyncLocalStorage` request context, `expressMiddleware`, `withTelemetry` (Next.js App Router wrapper), and `traceLlmCall` emitting OTel GenAI spans.
- **Zero-Dependency Python SDK (`sdk/python/`):** `TelemetryClient` (using `collections.deque`, `threading.Thread`, and stdlib `urllib.request`), `contextvars` request context, pure-ASGI `AppHealthMiddleware` (FastAPI/Starlette compatible), and `trace_llm_call` context manager.

### How Data Flows
1. Incoming HTTP requests pass through `expressMiddleware` / `withTelemetry` (TS) or `AppHealthMiddleware` (Python), binding a `request_id` in `AsyncLocalStorage` / `ContextVar`.
2. Nested LLM calls wrapped in `traceLlmCall` / `trace_llm_call` automatically read the active `request_id` and record OTel GenAI token/duration attributes into the in-memory queue.
3. On response completion or unhandled exception, the middleware records route template, status code, `latency_ms`, and stack trace into the bounded RAM queue (`O(1)` append).
4. A background timer/daemon thread flushes batches asynchronously to `POST /api/v1/ingest` with `X-API-Key`, silently swallowing any network errors or timeouts.

### Key Design Decisions & Trade-offs
- **Zero External Runtime Dependencies:** Relying solely on Node built-ins (`fetch`, `AsyncLocalStorage`, `node:crypto`) and Python stdlib (`urllib.request`, `threading`, `contextvars`) eliminates version conflicts in host applications.
- **Drop-Oldest Bounded Queue:** Enforcing `maxQueueSize` / `max_queue_size` prevents unbounded memory growth if the observability hub is unreachable, prioritizing host-app stability over guaranteed delivery of every telemetry event.

---

## Phase 4: Core Observability Dashboard UI (100% AI-Free)

### What We Built
- **Shared Dashboard Shell (`dashboard/layout.tsx`, `DashboardContext.tsx`):** Persistent minimalist sidebar with Project Switcher, inline project creator, dark/light theme toggle, Inter typography, global Time Window selector (`1h`, `6h`, `24h`, `7d`, `30d`), and manual refresh trigger.
- **Recharts Telemetry Visualizations (`components/charts/TelemetryCharts.tsx`):** `LatencyChart` (p50/p95 area chart), `TrafficErrorsChart` (requests + 4xx/5xx bars), and `LlmSpendChart` (dual-axis token burn & USD spend), with `deployMarkers` props ready for Phase 5 commit overlays.
- **Four Dedicated Views (100% AI-Free):**
  - `dashboard/page.tsx` (**Overview**): 5 KPI cards, latency & traffic/error charts, and per-route latency/error/LLM cost breakdown table.
  - `dashboard/llm/page.tsx` (**LLM Usage**): Token & spend KPIs, time-series burn chart, provider/model table, and recent OTel GenAI spans correlated with HTTP routes via `request_id`.
  - `dashboard/incidents/page.tsx` (**Incidents**): Status-filterable master-detail explorer displaying stack traces, HTTP samples, linked LLM spans, and `Resolve` / `Ignore` / `Reopen` actions.
  - `dashboard/settings/page.tsx` (**Settings**): Project metadata & GitHub repo/branch/PAT configuration, SHA-256 API key manager, and copyable TS/Python SDK snippets.

### How Data Flows
1. `DashboardProvider` authenticates via `/auth/me`, loads projects via `/projects`, and persists the active `project_id` in `localStorage`.
2. Each view subscribes to `(selectedProjectId, window, refreshTick)` and queries deterministic Phase 2 endpoints (`/metrics/overview`, `/metrics/routes`, `/metrics/llm`, `/incidents`) via typed methods in `src/lib/api.ts`.

### Key Design Decisions & Trade-offs
- **Dedicated Sub-Routes + Shared Context:** Splitting Overview, LLM Usage, Incidents, and Settings into Next.js App Router pages keeps views focused while `DashboardContext` avoids redundant `/auth/me` and `/projects` fetches across navigation.
- **Extensible Chart Marker Props:** Accepting `deployMarkers` (`ReferenceLine`) on `LatencyChart` and `TrafficErrorsChart` now lets Phase 5 overlay Git commits without rewriting chart components.

---

## Phase 5: GitHub Commit Polling & Deploy Markers

### What We Built
- **Conditional ETag Poller & Lazy Diff Fetcher (`backend/app/services/github_poller.py`):** Polls `GET /repos/{owner}/{repo}/commits` using `If-None-Match` and optional Fernet-decrypted GitHub PATs, treating `304 Not Modified` as a zero-diff no-op and lazily fetching per-commit diffs only for newly discovered `commit_sha` values.
- **Active-Project Background Loop (`backend/app/main.py`):** Runs `github_poller_loop` every 5 minutes in the FastAPI `lifespan`, polling only projects viewed in the last 30 minutes (`last_viewed_at`).
- **Git API & Overview Markers (`backend/app/api/v1/git.py`, `frontend/src/app/dashboard/page.tsx`):** Added `GET /git/commits`, `POST /git/sync` ("Sync Now"), a commit timeline feed, and bucket-snapped vertical `ReferenceLine` deploy markers on both `LatencyChart` and `TrafficErrorsChart`.

### How Data Flows
1. Configuring a repo/branch (and optional PAT) in Settings saves encrypted credentials on the `Project` record.
2. When the 5-minute active loop ticks—or the user clicks **Sync Now**—`sync_project_commits` sends `If-None-Match: <github_etag>`.
3. If GitHub returns `304`, only `last_synced_at` updates. If `200`, only unseen SHAs fetch `/commits/{sha}` diffs and insert into `git_commits`.
4. The Overview page snaps commit timestamps to the active time-series buckets to plot vertical commit markers directly above latency spikes or error regressions.

### Key Design Decisions & Trade-offs
- **ETag Polling + Lazy Diffs vs. Webhooks:** Avoids webhook secret setup and public tunnel requirements on localhost/self-hosted setups while keeping GitHub rate-limit consumption minimal.
- **Bucket Snapping for Chart Markers:** Snapping commit timestamps to the nearest Recharts `TimeSeriesPoint` bucket guarantees deterministic marker placement on categorical time axes even when commits happen between bucket boundaries.

---

## Phase 6: Local Embeddings (`FastEmbed` + `pgvector`) & Optional BYOK RAG Diagnostics

### What We Built
- **Local CPU Embeddings (`backend/app/services/embeddings.py`, `backend/Dockerfile`):** Pre-bakes `sentence-transformers/all-MiniLM-L6-v2` (384 dimensions) into the Docker image, chunks high-signal summaries (`chunk_text`, `max_words=150`, `max_chars=900`) safely within the 256-token window, and indexes *only* clustered incidents, Git commit diffs, and anomalous routes (never raw log lines).
- **Stage 3 Hybrid RAG Engine (`backend/app/services/rag_engine.py`):** Combines live SQL metric rollups + top-`k` `pgvector` cosine matches (`knowledge_embeddings`) and sends compact grounded context through **LiteLLM** (`openai`, `anthropic`, `gemini`, and `custom` OpenAI-compatible presets).
- **Encrypted BYOK & Session-Only Mode (`api/v1/ai_settings.py`, `api/v1/diagnostics.py`, `frontend/`):** Saved BYOK keys are encrypted with Fernet at rest and masked on read; users can also run `/dashboard/diagnostics` with a transient session-only key that never touches PostgreSQL.

### How Data Flows
1. New clustered incidents in `/ingest` and new commits in `github_poller.py` trigger best-effort local `FastEmbed` indexing into `knowledge_embeddings`.
2. When **Pinpoint Weak Points** or a diagnostic question is submitted, Stage 1 computes exact SQL metrics, Stage 2 embeds the query and searches `knowledge_embeddings` (using `pgvector` `<=>` cosine distance on Postgres or Python cosine fallback on SQLite), and Stage 3 asks LiteLLM for structured JSON root-cause output.

### Key Design Decisions & Trade-offs
- **Local ONNX Embeddings vs. External Embedding API:** Keeping embeddings local eliminates external embedding keys/latency and ensures indexing works even before a user connects a BYOK chat model.
- **Best-Effort Indexing Hooks:** Wrapping automatic embedding hooks in `try/except` ensures `/ingest` and GitHub polling never fail if ONNX weights are unavailable or temporarily slow.

---

## Phase 7: Live Demo, Chaos Mode & Production Hardening

### What We Built
- **Seeded Demo Project & Chaos Mode (`backend/app/services/demo_seeder.py`, `api/v1/demo.py`):**
  - `POST /api/v1/demo/seed` creates or idempotently resets `"Demo E-Commerce & AI Chat"` with 6 hours of baseline HTTP events (`144` requests across 4 routes), correlated OTel GenAI LLM spans (`36` spans), `2` baseline commits, and a starter clustered incident.
  - `POST /api/v1/projects/{id}/chaos` injects `503_spike`, `latency_regression`, or `token_leak` telemetry alongside a suspect Git commit and auto-indexes the anomaly + commit into `knowledge_embeddings`.
- **Interactive Demo & Chaos UI (`frontend/src/components/chaos/ChaosControls.tsx`, `dashboard/layout.tsx`, `dashboard/page.tsx`, `dashboard/diagnostics/page.tsx`):** Added one-click **Seed Demo Project** actions and **Chaos Controls** buttons that immediately refresh charts, commit markers, incidents, and RAG evidence.
- **Production Documentation (`README.md`):** Documented `docker compose up --build` quickstart, local dev, SDK usage, and Vercel + Render/Railway + Supabase deployment steps.

### How Data Flows
1. Clicking **Seed Demo Project** populates real database records for the signed-in user's `is_demo` project and selects it in `DashboardContext`.
2. Triggering a Chaos Control writes real `HttpEvent`, `LlmSpan`, `Incident`, `GitCommit`, and `KnowledgeEmbedding` rows and calls `triggerRefresh()`, letting visitors watch latency charts, deploy markers, incident clusters, and BYOK RAG diagnostics react live.

### Key Design Decisions & Trade-offs
- **Real Pipeline Seeding vs. Frontend Mocks:** Writing demo and chaos data through the actual ORM, clustering, cost estimation, and embedding pipeline exercises every production code path without special-cased UI mocks.
- **Idempotent Demo Reset:** Re-running `/demo/seed` clears and re-seeds the user's single `is_demo` project cleanly rather than duplicating demo projects.


---

## Audit Hardening — Batch 1: Security, Secrets & DoS Hardening

### 1. Independent Startup Secrets (`config.py`)
- **What changed:** `APP_ENV` defaults to `"production"`, where missing/weak/placeholder `JWT_SECRET_KEY` or missing/malformed `ENCRYPTION_KEY` fails fast at startup. Fernet encryption no longer derives its key from `sha256(JWT_SECRET_KEY)`; `development` and `test` modes generate ephemeral process-local keys if omitted.
- **Why:** Decoupling signing and encryption keys prevents JWT secret rotation from invalidating stored BYOK/GitHub secrets and eliminates predictable fallback secrets in production.

### 2. Socket-Layer SSRF Defense for BYOK AI Endpoints (`ssrf.py`, `ai_settings.py`, `rag_engine.py`)
- **What changed:** Non-custom presets (`openai`, `anthropic`, `gemini`) reject custom `base_url` values (HTTP 400). Custom OpenAI-compatible endpoints validate URLs at config time and route outbound requests through a per-request `AsyncOpenAI` + `httpx.AsyncClient(follow_redirects=False, trust_env=False)` backed by `SSRFGuardedNetworkBackend` (subclassing `httpcore.AnyIOBackend`).
- **How DNS rebinding & TLS SNI work together:** `connect_tcp()` resolves DNS once via `anyio.getaddrinfo`, rejects any disallowed IPv4/IPv6/IPv4-mapped IP (unless `ALLOW_PRIVATE_AI_BASE_URLS=True` or the host is in `ALLOWED_AI_BASE_HOSTS` for local Ollama/vLLM), and connects directly to the validated IP while `httpcore` passes the original hostname to `start_tls(server_hostname=...)`—preserving native TLS SNI and certificate verification without mutating global `litellm.aclient_session`.
- **Error & prompt hardening:** LiteLLM errors return a generic HTTP 502 (preventing secret/internal IP reflection), and RAG prompts wrap untrusted telemetry in `<telemetry_context>` tags with explicit untrusted-data instructions and closing-tag escaping.

### 3. Auth, Streamed Body Limits, Rate Limiting, DB SSL & CORS
- **Auth (`security.py`, `schemas/auth.py`, `auth.py`):** Enforces bcrypt's 72 UTF-8 byte ceiling at schema validation (returning 422 instead of 500) and offloads bcrypt to worker threads via `asyncio.to_thread`.
- **DoS Guards (`middleware.py`, `main.py`):** `MaxBodySizeMiddleware` counts actual streamed body bytes in ASGI `receive()` (defeating `Transfer-Encoding: chunked` bypasses; 2 MiB on `/ingest`, 64 KiB elsewhere -> 413), and `RateLimitMiddleware` bounds `/auth/*`, `/ingest`, and `/diagnostics/*` via a bounded-memory sliding window (-> 429 + `Retry-After`).
- **DB SSL & CORS (`database.py`, `main.py`):** `sslmode=verify-ca` and `verify-full` now build `ssl.SSLContext` with `CERT_REQUIRED` and proper `check_hostname`, and CORS disables credentials by default (Bearer auth), rejects `*` with credentials, and narrows allowed methods/headers.


---

## Audit Hardening — Batches 2, 3 & 4 Summary

### Batch 2: Ingestion Reliability, DB Indexes & Embeddings
- **Deadlock-free atomic upserts (`clustering.py`, `ingest.py`):** Failing events in each batch are pre-aggregated in Python by fingerprint (`occurrence_count`, `min/max` timestamps, representative stack trace) and sorted lexicographically before executing an atomic `INSERT ... ON CONFLICT (project_id, fingerprint) DO UPDATE RETURNING`, eliminating concurrent duplicate-insert 500s, lost counter updates, and out-of-order row-lock deadlocks.
- **Off-hot-path embedding worker (`embeddings.py`, `main.py`):** `POST /api/v1/ingest` returns `202 Accepted` immediately after committing telemetry and enqueues touched incident IDs onto a bounded, deduplicated `EmbeddingQueueWorker` (`asyncio.Queue(maxsize=500)`). The single consumer snapshots incidents in a short read session, computes FastEmbed ONNX vectors in a thread with zero DB connections held, and writes embeddings in a short transaction.
- **Defense-in-depth truncation, `chunk_text`, `demo_seeder`, & pgvector recall:** `IngestBatchRequest` truncates oversized telemetry strings via `BeforeValidator` so a single malformed event cannot 422-drop an entire batch; `chunk_text` pre-splits oversized tokens (`>max_chars`) and caps overlap at `min(overlap_words, len(window_words) // 2)`; `demo_seeder` uses ordered `.scalars().first()` + `IntegrityError` recovery backed by a partial unique index `uq_projects_owner_demo`; Alembic migration `0002_indexes_and_demo_unique` adds 4 missing indexes; `search_knowledge` enables savepoint-guarded `SET LOCAL hnsw.iterative_scan = relaxed_order` on PostgreSQL (`pgvector/pgvector:0.8.0-pg16`).

### Batch 3: Metrics Scalability, GitHub Poller & Resilience
- **Dialect-agnostic SQL & scalar-projection metrics (`metrics_service.py`, `schemas/metrics.py`):** Eliminated full ORM loads of 16KB `stack_trace` / 4KB `error_message` columns by switching to SQL `GROUP BY` / `JOIN` rollups and lightweight scalar projections shared identically by SQLite tests and PostgreSQL. Scoped `get_llm_metrics` `HttpEvent.request_id.in_(...)` strictly to the top 50 recent spans (eliminating the `>32,767` bind-parameter crash) and added `timeseries` directly to `LlmMetricsResponse`.
- **Poller, error handling, & retention (`github_poller.py`, `projects.py`, `auth.py`, `rag_engine.py`, `retention.py`):** Excluded `is_demo=True` from background polling, caught `httpx.HTTPError` (-> 502) and used `ON CONFLICT DO NOTHING`, purged stale ETags/commits/commit-embeddings on `github_repo`/`github_branch` edits, caught `InvalidToken` (-> 400) and `IntegrityError` (-> 409), added pagination/limits and unchanged route-anomaly embedding skips, and added a configurable bounded-batch retention cleanup loop (`RETENTION_DAYS=30`).

### Batch 4: Python/TS SDKs & Frontend State Fixes
- **SDK parity & accuracy:** Both SDKs now clamp `batch_size <= 500` and truncate all string fields to backend limits. Python `AppHealthMiddleware` leaves `status_code = None` until a response starts or `Exception` is raised (so `asyncio.CancelledError` propagates without creating fake 500s), `LlmTraceSpan.record_response` swallows malformed usage errors, and `shutdown()` joins for `timeout_s + 0.5`. TypeScript `expressMiddleware` prepends `req.baseUrl` to `req.route.path`, `traceLlmCall` isolates `extractUsage` errors and clamps invalid tokens, and `TelemetryClient.shutdown()` awaits any in-flight `flushPromise` and drains trailing items.
- **Frontend state & API client:** `api.ts` formats FastAPI 422 validation arrays cleanly and clears/redirects on `401 && auth` (excluding `/login`/`/signup`); `/dashboard/llm` consumes `LlmMetricsResponse.timeseries` without fetching Overview; Settings separates project-switch resets from form sync; Incidents guards against races and stale detail overwrites; Diagnostics resets state cleanly across projects; Layout renders `createError` visibly outside `showCreateForm`.
