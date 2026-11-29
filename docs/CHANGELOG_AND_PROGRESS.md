# Changelog & Progress Tracker — AppHealthTele

> **Mandatory Rule:** Update this file every single time a task, file edit, bug fix, or phase milestone is completed.

---

## Phase Checklist

- [x] **Step 0:** Governance (`AGENTS.md`), Architecture Blueprint, Explanations, and Progress Tracker
- [x] **Phase 1:** Foundation, Infrastructure & Multi-Tenant Core
- [x] **Phase 2:** Telemetry Ingestion & Incident Clustering
- [x] **Phase 3:** Non-Blocking Push Reporter SDKs (`sdk/typescript` & `sdk/python`)
- [x] **Phase 4:** Core Observability Dashboard UI (100% AI-Free)
- [x] **Phase 5:** GitHub Commit Polling & Deploy Markers
- [x] **Phase 6:** Local Embeddings (`FastEmbed` + `pgvector`) & Optional BYOK RAG Diagnostics
- [x] **Phase 7:** Live Demo, Chaos Mode & Production Hardening

---

## Granular Change Log

### 2026-11-28 — Step 0: Project Governance & Architecture Initialization
- **Status:** Completed (awaiting user approval for Phase 1).
- **Files Added:**
  - `AGENTS.md` — Persisted the three strict operating rules (Approval Gate, Explain Before Implementing, Living `docs/` Maintenance).
  - `docs/ARCHITECTURE_AND_PLAN.md` — Defined Mermaid architecture diagram, proposed folder tree, PostgreSQL 16 + `pgvector` schema (9 tables), REST v1 API contract, and Phase 1–7 roadmap.
  - `docs/EXPLANATIONS.md` — Documented plain-English and interview-ready design rationales and trade-offs for all core subsystems.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Initialized phase checklist and change log.
- **Files Modified:** None.
- **Files Deleted:** None.
- **Verification:** Verified all 4 Step 0 markdown files were created in the workspace with zero application code written.

### 2026-11-28 — Phase 1: Foundation, Infrastructure & Multi-Tenant Core
- **Status:** Completed and verified.
- **Files Added:**
  - `.env.example`, `docker-compose.yml` — Postgres 16 + `pgvector`, FastAPI, and Next.js 16 compose stack.
  - `backend/pyproject.toml`, `backend/Dockerfile`, `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/versions/0001_initial_schema.py` — Backend packaging, container build, and initial 9-table + `pgvector` HNSW migration.
  - `backend/app/main.py`, `backend/app/core/{config,database,security,deps}.py` — FastAPI app factory, Pydantic v2 settings, async SQLAlchemy session, bcrypt/JWT/SHA-256/Fernet security, tenant-scoped dependencies.
  - `backend/app/models/{__init__,user,project,telemetry,git_commit,embedding,ai_config}.py` — Full multi-tenant ORM schema.
  - `backend/app/schemas/{__init__,auth,project}.py` and `backend/app/api/v1/{__init__,router,auth,projects}.py` — Auth (`/signup`, `/login`, `/me`), Project CRUD, API Key lifecycle, and `/health` endpoints.
  - `backend/tests/test_phase1_auth_projects.py` — Async integration & security tests.
  - `frontend/{package.json,tsconfig.json,next.config.ts,postcss.config.mjs,Dockerfile}` and `frontend/src/{app/globals.css,app/layout.tsx,app/page.tsx,app/(auth)/login/page.tsx,app/(auth)/signup/page.tsx,app/dashboard/page.tsx,lib/api.ts}` — Next.js 16 + Tailwind v4 UI shell with auth pages, project switcher/creation, theme toggle, and one-time API key management.
- **Files Modified:**
  - `docs/EXPLANATIONS.md` — Added Phase 1 explanation, data flow, and trade-offs.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Marked Phase 1 done and logged artifacts.
- **Verification:**
  - `backend`: `.\.venv\Scripts\python.exe -m pytest -v` (Python 3.13.13, `sqlite+aiosqlite` in-memory) — **5/5 passed** (`test_health_endpoint`, `test_signup_login_and_me_flow`, `test_project_crud_and_multi_tenant_isolation`, `test_api_key_lifecycle_hashed_storage_and_revocation`, `test_fernet_encryption_round_trip`).
  - `frontend`: `npx tsc --noEmit` passed; `npm run build` (Next.js 16.4.6 Turbopack) compiled and generated static pages for `/`, `/dashboard`, `/login`, `/signup` with **0 errors**.
  - Note: `docker` CLI is not installed in this local environment, so `docker-compose.yml` and Dockerfiles were created and reviewed statically without running `docker compose up`.

### 2026-11-28 — Phase 2: Telemetry Ingestion & Incident Clustering
- **Status:** Completed and verified.
- **Files Added:**
  - `backend/app/schemas/{ingest,metrics,incident}.py` — Pydantic v2 batch ingestion (OTel GenAI aliases), metrics rollups, and incident detail/status schemas.
  - `backend/app/services/{__init__,clustering,metrics_service}.py` — Stack-trace normalization, SHA-256 incident fingerprinting/deduplication, server-side LLM cost table, and window/percentile/route metrics service.
  - `backend/app/api/v1/{ingest,metrics,incidents}.py` — `POST /api/v1/ingest`, `/metrics/{overview,routes,llm}`, and `/incidents` list/detail/status routes.
  - `backend/tests/test_phase2_ingest_metrics.py` — Integration tests for API key auth/revocation, incident clustering & lifecycle, OTel GenAI cost rollups, route correlation, and tenant isolation.
- **Files Modified:**
  - `backend/app/core/deps.py` — Added `get_project_by_api_key` (`X-API-Key` / `Bearer`, SHA-256 lookup, `last_used_at` tracking).
  - `backend/app/api/v1/router.py` — Registered `ingest`, `metrics`, and `incidents` routers.
  - `docs/EXPLANATIONS.md` — Added Phase 2 explanation, data flow, and trade-offs.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Marked Phase 2 done and logged artifacts.
- **Verification:**
  - `backend`: `.\.venv\Scripts\python.exe -m pytest -v` (Python 3.13.13, `sqlite+aiosqlite` in-memory) — **8/8 passed** (5 Phase 1 tests + 3 Phase 2 tests: `test_ingest_auth_headers_revocation_and_last_used`, `test_incident_clustering_deduplication_and_status_lifecycle`, `test_metrics_rollups_otel_cost_and_tenant_isolation`).

### 2026-11-28 — Phase 3: Non-Blocking Push Reporter SDKs (`sdk/typescript` & `sdk/python`)
- **Status:** Completed and verified.
- **Files Added:**
  - `sdk/typescript/{package.json,tsconfig.json}` and `sdk/typescript/src/{index,types,context,client,middleware,llm}.ts` — Zero-dependency TS SDK (`TelemetryClient`, `AsyncLocalStorage`, `expressMiddleware`, `withTelemetry`, `traceLlmCall`).
  - `sdk/typescript/src/tests/sdk.test.ts` — Node test runner suite for batching, `maxQueueSize` drop-oldest cap, silent failure isolation, Express & Next.js wrappers, and `request_id` LLM correlation.
  - `sdk/python/pyproject.toml` and `sdk/python/apphealthtele_sdk/{__init__,context,client,middleware,llm}.py` — Zero-dependency Python SDK (`TelemetryClient`, `ContextVar`, pure-ASGI `AppHealthMiddleware`, `trace_llm_call`).
  - `sdk/python/tests/test_python_sdk.py` — Pytest suite validating bounded queue cap, silent failures, FastAPI route template resolution, 500 traceback capture, and schema compatibility with backend `IngestBatchRequest`.
- **Files Modified:**
  - `docs/EXPLANATIONS.md` — Added Phase 3 explanation, data flow, and trade-offs.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Marked Phase 3 done and logged artifacts.
- **Verification:**
  - `sdk/typescript`: `tsc` + `node --test dist/tests/sdk.test.js` — **5/5 passed**.
  - `sdk/python` + `backend`: `pytest -v sdk\python\tests\test_python_sdk.py backend\tests` — **10/10 passed** (2 Python SDK tests + 8 backend Phase 1 & 2 tests).

### 2026-11-28 — Phase 4: Core Observability Dashboard UI (100% AI-Free)
- **Status:** Completed and verified.
- **Dependencies Added:** `recharts` in `frontend/package.json`.
- **Files Added:**
  - `frontend/src/lib/formatters.ts` — Number, latency, USD, percentage, and timestamp formatters.
  - `frontend/src/components/dashboard/DashboardContext.tsx` — Shared workspace state (`user`, `projects`, `selectedProjectId`, `window`, `refreshTick`).
  - `frontend/src/components/charts/TelemetryCharts.tsx` — Recharts `LatencyChart`, `TrafficErrorsChart`, and `LlmSpendChart` with `deployMarkers` support.
  - `frontend/src/app/dashboard/layout.tsx` — Persistent sidebar, project switcher/creator, time window selector, and theme toggle.
  - `frontend/src/app/dashboard/{llm,incidents,settings}/page.tsx` — Dedicated LLM Usage, Clustered Incidents master-detail, and Project Settings / API Key / SDK snippet views.
- **Files Modified:**
  - `frontend/package.json` & `frontend/package-lock.json` — Added `recharts`.
  - `frontend/src/lib/api.ts` — Added Phase 2 metrics, incidents, and project-update types & REST helpers.
  - `frontend/src/app/dashboard/page.tsx` — Upgraded to full Overview dashboard (KPIs, charts, route breakdown table).
  - `docs/EXPLANATIONS.md` — Added Phase 4 explanation, data flow, and trade-offs.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Marked Phase 4 done and logged artifacts.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` and `npm run build` (Next.js 16.4.6 Turbopack) passed with **0 errors**; generated static pages for `/`, `/dashboard`, `/dashboard/incidents`, `/dashboard/llm`, `/dashboard/settings`, `/login`, `/signup`.

### 2026-11-28 — Phase 5: GitHub Commit Polling & Deploy Markers
- **Status:** Completed and verified.
- **Dependencies Moved:** Moved `httpx>=0.27.0` to runtime `dependencies` in `backend/pyproject.toml`.
- **Files Added:**
  - `backend/app/schemas/git.py` — `GitCommitRead` and `GitSyncResponse` schemas.
  - `backend/app/services/github_poller.py` — Conditional `If-None-Match` ETag poller, decrypted PAT auth, lazy per-SHA diff fetcher, active-project filter, and async background loop.
  - `backend/app/api/v1/git.py` — `GET /git/commits` and `POST /git/sync` ("Sync Now") routes.
  - `backend/tests/test_phase5_github_poller.py` — Mocked GitHub transport tests for `200`/`304` ETag flow, lazy diffs, active-project filtering, and tenant isolation.
- **Files Modified:**
  - `backend/pyproject.toml`, `backend/app/core/config.py`, `backend/app/api/v1/router.py`, `backend/app/main.py` — Added `ENABLE_GITHUB_POLLER` / `GITHUB_POLL_INTERVAL_SECONDS` settings, registered `git` router, and wired FastAPI `lifespan` poller.
  - `frontend/src/lib/api.ts`, `frontend/src/app/dashboard/page.tsx` — Added Git API client calls, bucket-snapped vertical deploy markers on `LatencyChart` and `TrafficErrorsChart`, **Sync Now** button, and Recent Commits feed.
  - `docs/EXPLANATIONS.md`, `docs/CHANGELOG_AND_PROGRESS.md` — Logged Phase 5 architecture and verification.
- **Verification:**
  - `backend + sdk/python`: `pytest -v sdk\python\tests\test_python_sdk.py backend\tests` — **12/12 passed** (including `test_conditional_etag_polling_and_lazy_diff_fetching` and `test_active_poller_skips_idle_projects_and_api_routes`).
  - `frontend`: `npx tsc --noEmit` and `npm run build` passed with **0 errors**.

### 2026-11-28 — Phase 6: Local Embeddings (`FastEmbed` + `pgvector`) & Optional BYOK RAG Diagnostics
- **Status:** Completed and verified.
- **Dependencies Added:** `fastembed>=0.5.0`, `litellm>=1.55.0` in `backend/pyproject.toml` (installed `fastembed-0.9.1`, `onnxruntime-1.32.0`, `litellm-1.111.0`).
- **Files Added:**
  - `backend/app/schemas/ai.py` — BYOK config, session-only credentials, and diagnostic response schemas.
  - `backend/app/services/embeddings.py` — `<=256`-token safe chunker, `FastEmbed` ONNX wrapper, incident/commit/route-anomaly builders, and `pgvector` / SQLite cosine search.
  - `backend/app/services/rag_engine.py` — Stage 3 hybrid SQL + vector + LiteLLM diagnostic engine.
  - `backend/app/api/v1/{ai_settings,diagnostics}.py` — `/ai/config` (`GET`/`PUT`/`DELETE`) and `/diagnostics/{pinpoint,ask}` endpoints.
  - `backend/tests/test_phase6_rag_byok.py` — Chunking, tenant-isolated retrieval, Fernet BYOK config, session-only mode, and mocked LiteLLM tests.
  - `frontend/src/app/dashboard/diagnostics/page.tsx` — RAG Diagnostics page with "Pinpoint Weak Points", Q&A, session-only key toggle, and evidence citations.
- **Files Modified:**
  - `backend/pyproject.toml`, `backend/Dockerfile`, `backend/app/core/config.py` — Added AI deps, pre-downloaded `all-MiniLM-L6-v2` weights in Docker build, and embedding config flags.
  - `backend/app/api/v1/{router,ingest}.py`, `backend/app/services/github_poller.py` — Registered AI/diagnostic routes and best-effort auto-embedding hooks.
  - `frontend/src/lib/api.ts`, `frontend/src/app/dashboard/{layout,settings/page}.tsx` — Added Diagnostics nav link, BYOK Settings UI (OpenAI/Anthropic/Gemini/Custom), and diagnostics API client.
  - `docs/EXPLANATIONS.md`, `docs/CHANGELOG_AND_PROGRESS.md` — Logged Phase 6 design and verification.
- **Verification:**
  - `backend + sdk/python`: `pytest -v sdk\python\tests\test_python_sdk.py backend\tests` — **15/15 passed**.
  - `frontend`: `npx tsc --noEmit` and `npm run build` passed with **0 errors** across all 10 App Router routes including `/dashboard/diagnostics`.

### 2026-11-28 — Phase 7: Live Demo, Chaos Mode & Production Hardening
- **Status:** Completed and verified (all Phases 0–7 complete).
- **Files Added:**
  - `README.md` — Complete project overview, Docker Compose quickstart, local dev setup, TS/Python SDK examples, and Vercel + Render/Railway + Supabase deployment guide.
  - `backend/app/schemas/demo.py` — `ChaosScenario`, `DemoSeedResponse`, `ChaosInjectRequest`, `ChaosInjectResponse`.
  - `backend/app/services/demo_seeder.py` — Idempotent 6-hour Demo Project seeder + `503_spike`, `latency_regression`, and `token_leak` Chaos injectors.
  - `backend/app/api/v1/demo.py` — `POST /api/v1/demo/seed` and `POST /api/v1/projects/{project_id}/chaos`.
  - `backend/tests/test_phase7_demo_chaos.py` — End-to-end tests for demo seeding/reset, all 3 chaos scenarios, metric/commit impact, and tenant isolation.
  - `frontend/src/components/chaos/ChaosControls.tsx` — Interactive Chaos Mode buttons and live injection feedback banner.
- **Files Modified:**
  - `backend/app/api/v1/router.py` — Registered `demo.router`.
  - `frontend/src/lib/api.ts`, `frontend/src/app/page.tsx`, `frontend/src/app/dashboard/{layout,page,diagnostics/page}.tsx` — Added one-click **Seed Demo Project** buttons and mounted `<ChaosControls />` on Overview & Diagnostics.
  - `docs/EXPLANATIONS.md`, `docs/CHANGELOG_AND_PROGRESS.md` — Logged Phase 7 architecture and final end-to-end verification.
- **Final End-to-End Verification:**
  - `backend + sdk/python`: `pytest -v sdk\python\tests\test_python_sdk.py backend\tests` — **16/16 passed**.
  - `sdk/typescript`: `tsc` + `node --test dist/tests/sdk.test.js` — **5/5 passed**.
  - `frontend`: `npx tsc --noEmit` and `npm run build` (Next.js 16.4.6 Turbopack) — **0 errors** across all 10 routes.

### 2026-11-28 — Post-Phase 7: Git Hygiene & Supabase Deployment Safeguards
- **Status:** Completed and verified.
- **Files Added:**
  - `.gitignore` — Excludes `.env` secrets, `.venv`, `node_modules`, `.next`, `sdk/typescript/dist`, and cache/DB artifacts from Git.
- **Files Modified:**
  - `backend/app/core/database.py` — Added `build_async_engine_args()` to normalize `postgres://`/`postgresql://` URLs to `postgresql+asyncpg://`, map `sslmode` and cloud hosts (`supabase`, `neon`, `render`) to `connect_args["ssl"] = "require"`, enable `pool_pre_ping=True`, and disable `statement_cache_size` / `prepared_statement_cache_size` for Supabase PgBouncer compatibility.
  - `backend/alembic/env.py` — Wired `build_async_engine_args()` into `run_async_migrations()` so `alembic upgrade head` works seamlessly with Supabase pooler & SSL URLs.
  - `backend/tests/test_phase1_auth_projects.py` — Added `test_build_async_engine_args_for_supabase_and_sqlite`.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged deployment safeguard changes.
- **Verification:**
  - `backend + sdk/python`: `pytest -v sdk\python\tests\test_python_sdk.py backend\tests` — **17/17 passed**.

### 2026-11-28 — Live Supabase PostgreSQL + `pgvector` Migration & `.env` Fix
- **Status:** Completed and verified against live Supabase.
- **Files Modified:**
  - `backend/app/core/config.py` — Marked `CORS_ORIGINS` with `pydantic_settings.NoDecode` so comma-separated `.env` strings parse cleanly before validation.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged live Supabase migration and verification (secrets excluded).
- **Local Config Created (Gitignored):** `backend/.env` configured with Supabase Session Pooler connection + generated `JWT_SECRET_KEY`.
- **Verification:**
  - `alembic upgrade head`: Applied `0001_initial_schema` cleanly to live Supabase PostgreSQL 16.
  - Live schema check: Verified `pgvector_extension = vector`, `ix_knowledge_embeddings_hnsw` HNSW index, and all 9 application tables (`ai_provider_configs`, `api_keys`, `git_commits`, `http_events`, `incidents`, `knowledge_embeddings`, `llm_spans`, `projects`, `users`) + `alembic_version` exist in `public`.
  - `backend + sdk/python`: Re-ran `pytest -v sdk\python\tests\test_python_sdk.py backend\tests` — **17/17 passed**.


### 2026-11-28 — Audit Hardening Batch 1: Security, Secrets & DoS Hardening
- **Status:** Completed and verified (Verification Gate 1 passed; awaiting approval for Batch 2).
- **Files Added:**
  - `backend/app/core/ssrf.py` — URL validation (`validate_ai_base_url`), `is_blocked_ip` (covering IPv4/IPv6 loopback, RFC1918, ULA, CGNAT, link-local/metadata, and IPv4-mapped IPv6), and socket-layer `SSRFGuardedNetworkBackend` / `SSRFGuardedAsyncTransport` with IP pinning (preserving native TLS SNI) and `follow_redirects=False`.
  - `backend/app/core/middleware.py` — Pure-ASGI `MaxBodySizeMiddleware` (counts actual streamed body bytes to prevent `Transfer-Encoding: chunked` bypasses; 2 MiB on `/api/v1/ingest`, 64 KiB elsewhere) and bounded-memory `SlidingWindowRateLimiter` / `RateLimitMiddleware` for `/auth/*`, `/ingest`, and `/diagnostics/*`.
  - `backend/tests/conftest.py` — Explicit test-mode env setup (`APP_ENV=test`, independent test `ENCRYPTION_KEY`, rate-limiter isolation between tests).
  - `backend/tests/test_batch1_security.py` — 10 unit/integration tests covering production secret fail-fast, Fernet decoupling, CORS wildcard rejection, Postgres `verify-ca`/`verify-full` SSL contexts, SSRF URL & DNS-rebinding socket blocks, `ALLOW_PRIVATE_AI_BASE_URLS` opt-in, non-custom preset `base_url` rejection, sanitized 502s, prompt-injection delimiters, >72-byte UTF-8 passwords (422), chunked/oversized 413s, rate-limiting 429s, and per-request LiteLLM client isolation.
- **Files Modified:**
  - `backend/app/core/config.py` — Added `APP_ENV`, fail-fast production checks for `JWT_SECRET_KEY` and independent `ENCRYPTION_KEY`, removed `sha256(JWT_SECRET_KEY)` Fernet derivation, added `ALLOW_PRIVATE_AI_BASE_URLS`, `ALLOWED_AI_BASE_HOSTS`, body-size/rate-limit settings, and CORS wildcard+credentials validation.
  - `backend/app/core/database.py` — Preserved `sslmode=verify-ca` and `sslmode=verify-full` via `ssl.SSLContext` (`CERT_REQUIRED`, `check_hostname`).
  - `backend/app/core/security.py`, `backend/app/schemas/auth.py`, `backend/app/api/v1/auth.py` — Enforced `<= 72` UTF-8 byte password validation (returning 422 instead of bcrypt 500) and offloaded bcrypt hashing/verification via `asyncio.to_thread`.
  - `backend/app/api/v1/ai_settings.py`, `backend/app/services/rag_engine.py` — Rejected `base_url` for non-custom presets (`openai`, `anthropic`, `gemini`), wired per-request SSRF-guarded `AsyncOpenAI` client for `custom` endpoints (without mutating global `litellm.aclient_session`), sanitized HTTP 502 error details, and isolated untrusted telemetry inside `<telemetry_context>` delimiters with untrusted-data prompt rules.
  - `backend/app/main.py` — Registered `RateLimitMiddleware`, `MaxBodySizeMiddleware`, and narrowed `CORSMiddleware` methods/headers/credentials.
  - `docker-compose.yml`, `.env.example` — Added `APP_ENV=development` default for local compose, removed hardcoded JWT default, and documented `ENCRYPTION_KEY` and `ALLOW_PRIVATE_AI_BASE_URLS`.
  - `docs/EXPLANATIONS.md`, `docs/CHANGELOG_AND_PROGRESS.md` — Logged Batch 1 security design decisions and verification results.
- **Verification:**
  - `backend`: `.\.venv\Scripts\python.exe -m pytest -v` — **25/25 passed** (10 new Batch 1 security tests + all 15 existing Phase 1–7 tests).


### 2026-11-28 — Audit Hardening Batch 2: Ingestion Reliability, DB Indexes & Embeddings
- **Status:** Completed and verified (Verification Gate 2 passed).
- **Files Added:**
  - `backend/alembic/versions/0002_indexes_and_demo_unique.py` — Migration adding `ix_http_events_project_incident_ts`, `ix_knowledge_embeddings_project_source_id`, `ix_git_commits_project_committed_at`, and partial unique index `uq_projects_owner_demo` (`WHERE is_demo = true`).
  - `backend/tests/test_batch2_ingest_embeddings.py` — 5 tests covering oversized ingest field truncation, deterministic sorted batch incident aggregation/upsert, `chunk_text` long-token splitting & overlap-cliff prevention, `EmbeddingQueueWorker` deduplication/off-hot-path indexing, and `demo_seeder` multi-key/IntegrityError safety.
- **Files Modified:**
  - `backend/app/schemas/ingest.py` — Added `BeforeValidator` string truncation on telemetry fields so single oversized values never 422-drop a batch.
  - `backend/app/services/clustering.py`, `backend/app/api/v1/ingest.py` — Pre-aggregated failing events per batch by fingerprint, sorted deterministically, and replaced per-event check-then-insert with atomic `INSERT ... ON CONFLICT DO UPDATE RETURNING` (Postgres + SQLite); removed inline embedding from `/ingest` and enqueued touched incident IDs onto `embedding_worker`.
  - `backend/app/services/embeddings.py`, `backend/app/main.py` — Fixed `chunk_text` (oversized token pre-splitting + `min(overlap_words, len(window_words) // 2)` overlap cap), added bounded deduplicated `EmbeddingQueueWorker` (computes ONNX vectors off-session before short DB writes) managed in FastAPI `lifespan`, and enabled savepoint-guarded `SET LOCAL hnsw.iterative_scan = relaxed_order` on PostgreSQL.
  - `backend/app/services/demo_seeder.py` — Replaced `.scalar_one_or_none()` with ordered `.scalars().first()` and handled `IntegrityError` race on demo creation.
  - `backend/app/models/{project,telemetry,embedding,git_commit}.py`, `docker-compose.yml` — Declared new indexes on ORM metadata and pinned `pgvector/pgvector:0.8.0-pg16`.
- **Verification:**
  - `backend`: `.\.venv\Scripts\python.exe -m pytest -v` — **30/30 passed**.
  - `alembic upgrade 0001_initial_schema:head --sql` — Verified clean DDL for all 4 indexes in revision `0002_indexes_and_demo_unique`.


### 2026-11-28 — Audit Hardening Batch 3: Metrics Scalability, GitHub Poller & Resilience
- **Status:** Completed and verified (Verification Gate 3 passed).
- **Files Added:**
  - `backend/app/services/retention.py` — Bounded-batch telemetry retention cleanup loop (`purge_expired_telemetry_once`, `retention_cleanup_loop`) pruning expired `http_events` and `llm_spans` older than `RETENTION_DAYS`.
  - `backend/tests/test_batch3_metrics_resilience.py` — 5 tests covering SQL/scalar LLM metrics & timeseries + 50-span route lookup cap, repo-switch purge of ETag/commits/commit-embeddings, demo exclusion & timeout 502 in GitHub poller, `InvalidToken` -> 400 and `IntegrityError` -> 409, unchanged route-anomaly embedding skip, and retention cleanup.
- **Files Modified:**
  - `backend/app/schemas/metrics.py`, `backend/app/services/metrics_service.py` — Replaced full ORM loads (which pulled 16KB `stack_trace` / 4KB `error_message` columns) with dialect-agnostic SQL `GROUP BY` / SQL `JOIN` rollups and minimal scalar projections; scoped `get_llm_metrics` `HttpEvent.request_id.in_(...)` strictly to the top 50 spans (eliminating the >32,767 bind-parameter crash); added `timeseries` to `LlmMetricsResponse`.
  - `backend/app/services/github_poller.py` — Excluded `is_demo=True` projects from active polling, caught `httpx.HTTPError` to raise HTTP 502, and used `ON CONFLICT DO NOTHING` on commit inserts.
  - `backend/app/api/v1/projects.py`, `backend/app/api/v1/auth.py`, `backend/app/services/rag_engine.py` — Purged stale `github_etag`, `last_synced_at`, `GitCommit` rows, and `commit`-typed `KnowledgeEmbedding` rows when `github_repo` or `github_branch` changes; caught `InvalidToken` -> HTTP 400 in `rag_engine.py`; caught `IntegrityError` -> HTTP 409 in `signup` and `create_project`.
  - `backend/app/api/v1/{incidents,git}.py`, `backend/app/services/embeddings.py`, `backend/app/core/config.py`, `backend/app/main.py` — Added pagination/limits to `list_incidents`, `list_git_commits`, and `linked_llm_spans`; skipped unchanged route-anomaly re-embeddings and batched changed texts into one `embed_texts` call; added `RETENTION_DAYS` / `ENABLE_RETENTION_CLEANUP` settings and wired `retention_cleanup_loop` into FastAPI `lifespan`.
- **Verification:**
  - `backend`: `.\.venv\Scripts\python.exe -m pytest -v` — **35/35 passed**.


### 2026-11-28 — Audit Hardening Batch 4: Python/TS SDKs & Frontend State Fixes
- **Status:** Completed and verified (All 4 audit-hardening batches complete).
- **Files Modified:**
  - `sdk/python/apphealthtele_sdk/{client,middleware,llm}.py` — Truncated all telemetry string fields to match `IngestBatchRequest` limits, clamped `batch_size <= 500`, aligned `shutdown()` worker join timeout to `timeout_s + 0.5`, switched `AppHealthMiddleware` to `status_code: int | None = None` + `except Exception` (letting `asyncio.CancelledError` propagate without recording synthetic 500s), and wrapped `LlmTraceSpan.record_response` in `try/except Exception` with non-negative int clamping.
  - `sdk/python/tests/test_python_sdk.py` — Added `test_python_sdk_truncation_batch_clamp_cancelled_error_and_malformed_usage`.
  - `sdk/typescript/src/{client,middleware,llm}.ts` — Truncated all telemetry string fields to backend limits, clamped `batchSize <= 500`, tracked `flushPromise` so `shutdown()` awaits in-flight flushes and drains trailing items, concatenated `(req.baseUrl ?? "") + req.route.path` in Express middleware, and isolated `extractUsage` in `traceLlmCall` with non-negative int clamping.
  - `sdk/typescript/src/tests/sdk.test.ts` — Added 3 tests covering Express `baseUrl` preservation, `extractUsage` isolation & token clamping, and `shutdown()` in-flight flush + field truncation.
  - `frontend/src/lib/api.ts` — Formatted FastAPI 422 array `body.detail` into readable error strings, added `401 && auth` auto-logout/redirect (excluding `/login` and `/signup`), and added `timeseries` to `LlmMetricsResponse`.
  - `frontend/src/components/charts/TelemetryCharts.tsx`, `frontend/src/app/dashboard/llm/page.tsx` — Switched `LlmSpendChart` and `/dashboard/llm` to consume `LlmMetricsResponse.timeseries` directly, removing the redundant `getOverviewMetrics` call.
  - `frontend/src/app/dashboard/settings/page.tsx` — Keyed project-switch resets and API key/AI config fetches on `selectedProjectId` (with cancellation and error handling) so saving project settings preserves `saveMessage`/`newlyCreatedKey` without redundant fetches; disabled `Base URL` for non-custom presets.
  - `frontend/src/app/dashboard/incidents/page.tsx` — Added cancellation guard to incidents loading and replaced stale `getIncidentDetail` call in `handleStatusChange` with `triggerRefresh()`.
  - `frontend/src/app/dashboard/diagnostics/page.tsx` — Reset `result`, `error`, and `useSessionOnly` on `selectedProjectId` change; disabled `Base URL` for non-custom presets.
  - `frontend/src/app/dashboard/layout.tsx` — Rendered `createError` visibly outside `showCreateForm` (both under Seed Demo in the sidebar and inside the empty-state onboarding form).
  - `docs/{ARCHITECTURE_AND_PLAN,EXPLANATIONS,CHANGELOG_AND_PROGRESS}.md` — Synced all living docs across Batches 1–4.
- **Final End-to-End Verification (All 4 Batches):**
  - `backend + sdk/python`: `pytest -v backend\tests sdk\python\tests\test_python_sdk.py` — **38/38 passed**.
  - `sdk/typescript`: `tsc && node --test dist/tests/sdk.test.js` — **8/8 passed**.
  - `frontend`: `npx tsc --noEmit` + `npm run build` (Next.js 16.4.6 Turbopack) — **0 errors** across all 10 routes.
  - `alembic`: `alembic upgrade 0001_initial_schema:head --sql` — Verified clean migration DDL for revision `0002_indexes_and_demo_unique`.


### 2026-11-28 — Local `.env` Hardening & Live Supabase Migration `0002`
- **Status:** Completed and verified against live Supabase PostgreSQL.
- **Local Config Created/Updated (Gitignored):** `backend/.env` updated with `APP_ENV=development` and an independent generated Fernet `ENCRYPTION_KEY`.
- **Verification:**
  - `alembic upgrade head`: Applied `0001_initial_schema -> 0002_indexes_and_demo_unique` cleanly to live Supabase PostgreSQL.


### 2026-11-28 — Frontend Read-Only Audit & Step-by-Step Fix Plan
- **Status:** Audit completed; remediation plan documented (0/6 steps executed — awaiting approval to begin Step F1).
- **Files Added:**
  - `docs/FRONTEND_AUDIT_AND_FIX_PLAN.md` — Cataloged 21 verified frontend issues (`FE-01`–`FE-21`) across rendering performance, network/bundle, Recharts visualizations, UI/layout consistency, and UX/accessibility, plus a self-contained 6-step incremental remediation plan (`Step F1`–`Step F6`) with cross-chat handoff instructions and per-step verification gates.
- **Files Modified:**
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged creation of the frontend audit and remediation tracker.
- **Verification:** Strictly read-only audit of `frontend/` (zero application code modified).


### 2026-11-28 — Frontend Remediation Steps F1–F6 (All 21 Audit Findings)
- **Status:** Completed and verified (6/6 steps executed; `api.deleteProject` retained in `api.ts` pending user choice on Danger Zone UI vs removal).
- **Files Added:**
  - `frontend/src/components/charts/{ChartTooltip,LatencyChart,TrafficErrorsChart,LlmSpendChart}.tsx` — Modular, `React.memo`-wrapped Recharts components with `useId()` SVG gradients, `minWidth={0}`, single-point dots, window-aware date formatting (`7d`/`30d`), compact/integer Y-axes, marker label collision filtering + extra margins, hoisted formatters/tooltip callbacks, and disabled repeat animations.
  - `frontend/src/components/dashboard/{CreateProjectForm,DashboardShell}.tsx` — Isolated sidebar/onboarding project forms with Escape/Cancel support, sticky desktop sidebar, collapsible mobile nav drawer, `localStorage`-persisted theme toggle, `min-w-0` flex column wrapper, and ARIA navigation/toggle attributes.
- **Files Modified:**
  - `frontend/src/lib/{api,formatters}.ts` — Added `API_BASE_URL`, `RequestOptions` (`signal?: AbortSignal`) across GET/diagnostic methods, `isAbortError`, module-level `Intl.NumberFormat` / `Intl.DateTimeFormat` singletons, `formatCompactNumber`, `formatBucketTime`, and `formatDateTime`.
  - `frontend/src/components/dashboard/DashboardContext.tsx` — Wired `AbortController` cleanup into `bootstrap()` `useEffect` (preventing StrictMode duplicate calls and aborted-request redirects).
  - `frontend/src/components/charts/TelemetryCharts.tsx` — Converted to a thin re-export barrel preserving backwards compatibility.
  - `frontend/src/app/dashboard/layout.tsx` — Converted back to a Server Component exporting segment `metadata` (`Dashboard — AppHealthTele`).
  - `frontend/src/components/chaos/ChaosControls.tsx` — Cleared `lastResult`/`error` on project change, guarded in-flight responses by active project ID, and added `role="alert"` + text-wrap safety.
  - `frontend/src/app/dashboard/page.tsx` — Lazy-loaded charts via `next/dynamic`, added `AbortController`, height-matched skeletons, `snapCommitsToMarkers` time-range guard, legend badges, smart Git sync refresh (skipping `304` full reload), `xl:grid-cols-5` KPI breakpoints, `tabular-nums`, and right-aligned numeric columns.
  - `frontend/src/app/dashboard/llm/page.tsx` — Lazy-loaded `LlmSpendChart` via `next/dynamic`, added `AbortController`, loading skeletons, legend badges, `formatDateTime` span timestamps, `tabular-nums`, right-aligned numerics, row hover states, and cell truncation.
  - `frontend/src/app/dashboard/incidents/page.tsx` — Added `AbortController`, list/detail skeletons, surfaced `detailError` (`role="alert"`), disabled status buttons while updating, patched state directly from `PATCH` response, added stack-trace Copy button (cleaned-up timeout), empty `recent_events` state, and overflow/ARIA fixes.
  - `frontend/src/app/dashboard/diagnostics/page.tsx` — Added `AbortController` + project-switch cancellation for in-flight RAG requests, full session-only BYOK validation (`sessionModel`, custom `sessionBaseUrl`, `sessionKey`), responsive `lg:grid-cols-4` BYOK grid, paired labels, `max-w-6xl` alignment, and overflow/ARIA fixes.
  - `frontend/src/app/dashboard/settings/page.tsx` — Fixed SSR hydration mismatch in TS snippet & hardcoded URL in Python snippet using `API_BASE_URL`, added `AbortController` + resource loading skeletons, double-submit guard on `Generate Key`, inline two-step confirmations on `Revoke Key` and `Remove Key` (BYOK), clipboard `try/catch` + cleaned-up timeouts + SDK snippet Copy buttons, `min-w-0` grid wrappers, and paired form labels.
  - `frontend/src/app/(auth)/{login,signup}/page.tsx` & `frontend/src/app/globals.css` — Paired `<label htmlFor>`/`id`, added `autoComplete`, `role="alert"`, and global `:focus-visible` ring styling.
  - `docs/{FRONTEND_AUDIT_AND_FIX_PLAN,CHANGELOG_AND_PROGRESS}.md` — Marked Steps F1–F6 and `FE-01`–`FE-21` complete with verification output.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors**.
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly and generated all 10 static App Router pages (`/`, `/_not-found`, `/dashboard`, `/dashboard/diagnostics`, `/dashboard/incidents`, `/dashboard/llm`, `/dashboard/settings`, `/login`, `/signup`) with **0 errors**.


### 2026-11-28 — Performance Analysis, Locust Stress Testing & Under-Load Profiling
- **Status:** Completed (read-only analysis on application source; zero production code, schema, or dependency changes made).
- **Files Added:**
  - `PREDICTIONS.md` — Phase 1 architecture map, 10-item static bottleneck inventory, environment assumptions, and locked-in pre-test throughput/concurrency estimates.
  - `loadtest/{seed_db,locustfile,locust_shapes,run_suite,profile_under_load,summarize_results}.py` — Isolated local SQLite benchmark seeder (10k `http_events`, 2.5k `llm_spans`, 25 `incidents`, 15 `git_commits`), Locust user classes & ramp/spike shapes, `psutil` resource monitor, and `cProfile` + SQLAlchemy query/EXPLAIN profiler.
  - `loadtest/results/` — Raw Locust CSVs (`_stats.csv`, `_stats_history.csv`, `_failures.csv`), per-run `summary.json` & `resource_timeline.json`, `cprofile_top.txt`, `profile_report.json`, and `uvicorn_uncapped.log` across 29 isolated endpoint, rate-limit, baseline, ramp-up, soak, and spike runs.
  - `REPORT.md` — Phase 3 predicted-vs-actual reconciliation, full stress-test metrics, profiler & `EXPLAIN QUERY PLAN` evidence, 8 ranked bottlenecks, and prioritized remediation roadmap.
- **Files Modified:**
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged performance analysis, load-test artifacts, and findings.
- **Verification:**
  - Confirmed zero application files (`backend/app/`, `frontend/`, `sdk/`) or `backend/.env` / Supabase were touched; all stress tests executed strictly against local `127.0.0.1:8009` + ephemeral local SQLite DBs.
  - Confirmed all deliverables exist (`PREDICTIONS.md`, `REPORT.md`, `loadtest/*.py`, `loadtest/results/*`).


### 2026-11-28 — Settings Danger Zone: Wire `api.deleteProject`
- **Status:** Completed and verified.
- **Files Modified:**
  - `frontend/src/components/dashboard/DashboardContext.tsx` — Added `deleteProject(projectId)` to context (`api.deleteProject`, cleans up `aht_active_project_id` in `localStorage` if matching, and calls `refreshProjects()` to select the next available project or reset to onboarding).
  - `frontend/src/app/dashboard/settings/page.tsx` — Added a **Danger Zone** section requiring the user to type the exact `selectedProject.name` before enabling **Confirm Delete** (`deletingProject` in-flight guard + error surfacing).
  - `docs/{FRONTEND_AUDIT_AND_FIX_PLAN,CHANGELOG_AND_PROGRESS}.md` — Marked `FE-21` fully resolved and logged verification.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors**.
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly and generated all 10 static App Router pages with **0 errors**.


### 2026-11-28 — Relocate Frontend (`3100`) & Backend (`8100`) Default Ports
- **Status:** Completed and verified.
- **Files Modified:**
  - `frontend/package.json` — Updated `dev` (`next dev -p 3100`) and `start` (`next start -p 3100`).
  - `frontend/src/lib/api.ts` — Updated fallback `API_BASE` from `http://localhost:8000` to `http://localhost:8100`.
  - `frontend/Dockerfile` — Updated `NEXT_PUBLIC_API_URL` build arg to `http://localhost:8100` and `EXPOSE 3100`.
  - `backend/.env` & `backend/app/core/config.py` — Updated `CORS_ORIGINS` from `http://localhost:3000` to `http://localhost:3100`.
  - `backend/Dockerfile` — Updated `EXPOSE 8100` and Uvicorn `--port 8100`.
  - `.env.example`, `docker-compose.yml`, & `README.md` — Updated port mappings, `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`, and SDK/CLI examples to `3100` / `8100`.
  - `sdk/python/apphealthtele_sdk/client.py`, `sdk/typescript/src/client.ts`, & `sdk/typescript/src/types.ts` — Updated default `endpoint` from `http://localhost:8000` to `http://localhost:8100`.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged port relocation changes and verification results.
- **Verification:**
  - `backend` + `sdk/python`: `$env:PYTHONPATH="sdk\python;backend"; backend\.venv\Scripts\python.exe -m pytest -v backend\tests sdk\python\tests\test_python_sdk.py` — **38/38 passed**.
  - `sdk/typescript`: `npm run build` + `node --test dist/tests/sdk.test.js` — **8/8 passed**.
  - `frontend`: `npx tsc --noEmit` and `npm run build` (Next.js 16.4.6 Turbopack) — **0 errors**, all 10 static App Router pages generated cleanly.


### 2026-11-29 — Frontend UI Overhaul & Performance Optimization (`feat/frontend-overhaul`)
- **Branch:** `feat/frontend-overhaul` (branched from `master`).
- **Status:** Completed and verified.
- **Files Added:**
  - `frontend/src/lib/swrCache.ts` — Zero-dependency in-memory SWR cache (`useCachedQuery`, `prefetchQuery`, `invalidateCache`, `clearAllCache`) with in-flight request deduplication and instant cached tab/window switching.
  - `frontend/src/components/ui/primitives.tsx` — Shared UI primitives (`Panel`, `PanelHeader`, `Badge`, `Button`, `SegmentedControl`, `CodeBlock`, `EmptyState`, `SlideDrawer`, `inputClassName`, `selectClassName`).
- **Files Modified:**
  - `frontend/next.config.ts` & `frontend/src/lib/api.ts` — Added same-origin `/api/v1/:path*` Next.js `rewrites()` proxy and switched browser `fetch` calls to same-origin paths (eliminating CORS `OPTIONS` preflight round-trips while keeping `API_BASE_URL` intact for SDK snippets).
  - `frontend/src/components/dashboard/DashboardContext.tsx` — Wired `invalidateCache()` into `triggerRefresh()` and `clearAllCache()` into `logout()`.
  - `frontend/src/app/layout.tsx` & `frontend/src/app/globals.css` — Added `JetBrains_Mono` alongside `Inter`, `@theme inline` font mappings, `.bg-telemetry-grid` backdrop utility, and refined scrollbars.
  - `frontend/src/components/chaos/ChaosControls.tsx` & `frontend/src/components/dashboard/{CreateProjectForm,DashboardShell}.tsx` — Slim left rail with workspace/project dropdown switcher and nav hover prefetching, sticky top command bar (`1h–30d` window selector, Chaos Studio slide-over drawer trigger, manual refresh), and onboarding panel.
  - `frontend/src/components/charts/{ChartTooltip,LatencyChart,TrafficErrorsChart,LlmSpendChart}.tsx` — Horizontal-only gridlines, monospace axis ticks, elevated glass tooltip, and interactive `hiddenSeries` toggle support.
  - `frontend/src/app/page.tsx` & `frontend/src/app/(auth)/{login,signup}/page.tsx` — Dark-first landing hero with inline SVG telemetry preview card and redesigned auth cards.
  - `frontend/src/app/dashboard/{page,llm/page,incidents/page,diagnostics/page,settings/page}.tsx` — Upgraded all 5 dashboard views with `useCachedQuery`, direct chart imports (zero `next/dynamic` chunk flicker), interactive chart legend toggles, searchable/sortable Route Breakdown with latency bars, spend-share bars on LLM models, hover-prefetched master-detail Incidents, Quick Prompt chips + similarity bars on Diagnostics, and 4-tab Settings preserving all forms and Danger Zone confirmation.
  - `docs/{ARCHITECTURE_AND_PLAN,EXPLANATIONS,CHANGELOG_AND_PROGRESS}.md` — Updated architecture tree, performance/UI design explanations, and change log.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors**.
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly and generated all 10 static App Router pages (`/`, `/_not-found`, `/dashboard`, `/dashboard/diagnostics`, `/dashboard/incidents`, `/dashboard/llm`, `/dashboard/settings`, `/login`, `/signup`) with **0 errors**.


### 2026-11-29 — Disable Next.js DevTools Overlay & Polish Route Table Headers (`feat/frontend-overhaul`)
- **Status:** Completed and verified.
- **Files Modified:**
  - `frontend/next.config.ts` — Added `devIndicators: false` to disable Next.js's built-in floating `N` dev tools badge/overlay in `next dev`.
  - `frontend/src/app/dashboard/page.tsx` — Added `uppercase` to sortable Route Breakdown `<button>` column headers (`Requests`, `Error %`, `p95`, `LLM Cost`) for consistent header casing.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged this update.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors**.
  - Next.js dev server verified running cleanly on `http://localhost:3100`.


### 2026-11-29 — Frontend Audit Cleanup & 4-Layer Modular Restructure (`feat/frontend-overhaul`)
- **Status:** Completed and verified.
- **Files Added:**
  - `frontend/src/config/{constants,queryKeys}.ts` — Centralized storage keys, time windows, nav metadata, AI preset models, quick prompts, SDK snippets, and typed SWR query key/prefix builders.
  - `frontend/src/services/{types,http,api,swrCache}.ts` — Separated TypeScript domain interfaces, same-origin HTTP client, REST v1 API surface, and SWR cache/prefetching.
  - `frontend/src/context/DashboardContext.tsx` — Relocated workspace/auth context wired to centralized storage keys and `services/`.
  - `frontend/src/hooks/{useTheme,useOverviewData,useLlmData,useIncidentsData,useDiagnostics,useProjectSettings,useChaosStudio}.ts` — Headless business-logic hooks (zero JSX / zero styling).
  - `frontend/src/components/ui/{Field,Panel,Badge,Button,SegmentedControl,CodeBlock,EmptyState,SlideDrawer,index}.tsx` (`index.ts`) — Split atomic UI primitives 1-per-file using semantic CSS theme tokens.
  - `frontend/src/components/layout/{CreateProjectForm,ProjectSwitcher,Sidebar,TopCommandBar,OnboardingCard,DashboardShell}.tsx` — Decomposed app shell components.
  - `frontend/src/components/features/chaos/ChaosControls.tsx`, `overview/{OverviewKpiStrip,RouteBreakdownTable,RecentCommitsPanel}.tsx`, `llm/{LlmKpiStrip,ModelBreakdownTable,RecentSpansTable}.tsx`, `incidents/{IncidentList,IncidentDetailPanel}.tsx`, `diagnostics/{ByokConfigBar,DiagnosticPromptBar,DiagnosticReport}.tsx`, `settings/{GeneralGitTab,ApiKeysTab,AiByokTab,SdkQuickstartTab}.tsx` — Pure presentational domain sections.
- **Files Modified:**
  - `frontend/next.config.ts` — Added `turbopack.root` to eliminate external `package-lock.json` warning alongside `devIndicators: false` and `/api/v1/*` rewrites.
  - `frontend/src/app/globals.css` & `frontend/src/app/layout.tsx` — Added semantic CSS theme tokens (`--surface-*`, `--border-*`, `--panel-shadow`) mapped via `@theme inline` and removed `scroll-behavior: smooth` on `html` to clear Next.js 16 dev route-transition warnings.
  - `frontend/src/lib/formatters.ts` — Removed dead `formatShortTime` export and updated type import to `@/services/types`.
  - `frontend/src/components/charts/{ChartTooltip,LatencyChart,TrafficErrorsChart,LlmSpendChart}.tsx` — Updated imports to `@/services/types` and tooltip surfaces to semantic tokens.
  - `frontend/src/app/{page,(auth)/login/page,(auth)/signup/page,dashboard/layout,dashboard/page,dashboard/llm/page,dashboard/incidents/page,dashboard/diagnostics/page,dashboard/settings/page}.tsx` — Converted pages to thin composition entrypoints wired to `hooks/` and `components/features/`.
  - `docs/{ARCHITECTURE_AND_PLAN,EXPLANATIONS,CHANGELOG_AND_PROGRESS}.md` — Updated architecture tree, 4-layer explanation, and changelog.
- **Files Deleted:**
  - `frontend/src/components/charts/TelemetryCharts.tsx` (unused barrel)
  - `frontend/src/components/ui/primitives.tsx` (split into 1-per-file primitives)
  - `frontend/src/lib/{api,swrCache}.ts` (moved into `services/`)
  - `frontend/src/components/dashboard/` (moved into `context/` and `components/layout/`)
  - `frontend/src/components/chaos/` (moved into `components/features/chaos/`)
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors**.
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly with **0 errors** and **0 warnings** (`turbopack.root` resolved external lockfile warning); generated all 10 static App Router routes.
  - Dev servers confirmed live on `http://localhost:3100` (Next.js) and `http://127.0.0.1:8100` (FastAPI).



### 2026-11-29 — 3-Pass Dual-Theme UI Redesign (`UI_SPEC.md` + Sentry Web Vitals Density)
- **Status:** Completed and verified across all 3 passes (zero changes to `services/`, `context/`, business-logic `hooks/`, or `backend/`/`sdk/`).
- **Files Added:**
  - `frontend/src/components/charts/HealthDonutCard.tsx` — Compact 1/3-width segmented HTTP health donut ring card (`2xx`/`4xx`/`5xx` real telemetry shares + `Ring | Bars` toggle to view `TrafficErrorsChart`).
- **Files Modified:**
  - **Pass 1 (Tokens & App Shell):**
    - `frontend/src/app/globals.css`, `frontend/src/app/layout.tsx`, `frontend/src/hooks/useTheme.ts` — Added `UI_SPEC.md` Light Mode and Dark Plum-Obsidian CSS variables (`data-theme="light" | "dark"` + `.dark`), native `color-scheme` sync, pre-paint theme init script, `Inter` (`400`–`700`) + `JetBrains Mono` (`tabular-nums`) typography, and tokenized focus/selection/grid styles.
    - `frontend/src/components/ui/{Field,Panel,Badge,Button,SegmentedControl,SlideDrawer,EmptyState,CodeBlock}.tsx` — Eliminated Light Mode dark-input leaks, added translucent status pills, joined Sentry-style segmented filter bar dividers, and added `--bg-terminal` stack-trace highlighting (`highlightStackTrace`) to `CodeBlock`.
    - `frontend/src/components/layout/{Sidebar,ProjectSwitcher,TopCommandBar,DashboardShell,OnboardingCard,CreateProjectForm}.tsx` — Added 3px solid `var(--accent-primary)` left active-nav bar, bordered repo/branch pill, joined `1h–30d` segmented bar, `Chaos Studio` trigger, and tokenized theme/drawer styling.
  - **Pass 2 (Overview & LLM Usage):**
    - `frontend/src/components/charts/{ChartTooltip,LatencyChart,TrafficErrorsChart,LlmSpendChart}.tsx` — Updated Recharts series palette (`#6C5FC7`, `#E8458B`, `#F59E42`, `#22C55E`) and theme-aware tooltips/axes/gridlines.
    - `frontend/src/app/dashboard/page.tsx` & `frontend/src/components/features/overview/{OverviewKpiStrip,RouteBreakdownTable,RecentCommitsPanel}.tsx` — Refactored Overview to 1:2 asymmetric hero chart row + compact 2-row 5-column KPI strip with `?` tooltips and status pills + full-width search + dense Route Breakdown table + Recent Deploys list.
    - `frontend/src/app/dashboard/llm/page.tsx` & `frontend/src/components/features/llm/{LlmKpiStrip,ModelBreakdownTable,RecentSpansTable}.tsx` — Applied matching compact 4-column KPI strip, inline chart legend, and dense table styling.
  - **Pass 3 (Incidents, Diagnostics, Settings, Auth & Landing):**
    - `frontend/src/app/dashboard/incidents/page.tsx` & `frontend/src/components/features/incidents/{IncidentList,IncidentDetailPanel}.tsx` — Compact active violet incident cards, tinted status pills, and `--bg-terminal` syntax-highlighted stack trace panel.
    - `frontend/src/app/dashboard/diagnostics/page.tsx` & `frontend/src/components/features/diagnostics/{ByokConfigBar,DiagnosticPromptBar,DiagnosticReport}.tsx` — Tokenized BYOK selects/inputs/checkbox, primary `Ask` button, quick prompt chips, and evidence cards.
    - `frontend/src/app/dashboard/settings/page.tsx` & `frontend/src/components/features/settings/{GeneralGitTab,ApiKeysTab,AiByokTab,SdkQuickstartTab}.tsx`, `frontend/src/components/features/chaos/ChaosControls.tsx`, `frontend/src/app/(auth)/{login,signup}/page.tsx` — Tokenized all Light/Dark inputs, Danger Zone, API key terminal box, Chaos Studio cards, and auth forms.
    - `frontend/src/app/page.tsx` — Aligned landing surfaces, SVG preview palette, and `150ms ease-out` hover borders to Dark Plum-Obsidian tokens (`#151021` / `#1E172E` / `#33274D`).
  - `docs/{EXPLANATIONS,CHANGELOG_AND_PROGRESS}.md` — Documented dual-theme architecture and Pass 1–3 verification results.
- **Verification:**
  - Color leak audit across `frontend/src`: Only `SlideDrawer.tsx` modal overlay backdrop (`bg-black/50`) remains; zero dark input/surface leaks in Light Mode.
  - `frontend`: `npx tsc --noEmit` — **0 errors** (exit code `0`).
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly in 6.3s and generated all 10 static App Router pages (`/`, `/_not-found`, `/dashboard`, `/dashboard/diagnostics`, `/dashboard/incidents`, `/dashboard/llm`, `/dashboard/settings`, `/login`, `/signup`) with **0 errors**.



### 2026-11-29 — Light/Dark Toggle Fix & Sentry Web Vitals Structural JSX Overhaul
- **Status:** Completed and verified (zero changes to `services/`, `context/`, business-logic `hooks/`, or `backend/`/`sdk/`).
- **Files Modified:**
  - **Light/Dark Theme Fix:**
    - `frontend/src/app/globals.css` — Replaced `.dark, [data-theme="dark"]` with `html.dark` and bound Light Mode (`#F7F6FA`, `#FFFFFF`, `#E4E0EE`, `#1F192E`) strictly to `:root`, with `@custom-variant dark (&:where(.dark, .dark *));`.
    - `frontend/src/app/layout.tsx` & `frontend/src/hooks/useTheme.ts` — Removed hardcoded `data-theme="dark"` / `dark` from `<html>` in JSX; wired `THEME_INIT_SCRIPT` and `toggleTheme` solely to `document.documentElement.classList.toggle("dark", ...)` and removed stale `data-theme` attributes.
  - **Slimmer 6px Chrome, 200px Rail & Joined Top Filter Strip:**
    - `frontend/src/components/ui/{Panel,Field,Button,SegmentedControl,CodeBlock}.tsx` — Tightened border-radius to `rounded-md` (6px) and `PanelHeader` padding to `px-4 py-3`.
    - `frontend/src/components/layout/{Sidebar,ProjectSwitcher,TopCommandBar,DashboardShell}.tsx` — Narrowed sidebar to `200px` with flush `3px` left violet accent bar (`border-l-[3px]`), added two-tier `TopCommandBar` with joined `Project / Branch ▾ | 1h | 6h | 24h | 7d | 30d` segmented filter bar directly under the page header.
  - **Overview, LLM Usage & Incidents Structural Overhaul:**
    - `frontend/src/app/dashboard/page.tsx`, `frontend/src/components/charts/HealthDonutCard.tsx`, `frontend/src/components/features/overview/{OverviewKpiStrip,RouteBreakdownTable}.tsx` — Restructured Overview JSX to `4:8` asymmetric hero chart row (`HealthDonutCard` + `LatencyChart`) above the ultra-compact 2-line `p-3` 5-column KPI strip, followed by a full-width (`w-full`) standalone `Filter routes or method...` search bar directly above the dense Route Breakdown table.
    - `frontend/src/app/dashboard/llm/page.tsx`, `frontend/src/components/features/llm/LlmKpiStrip.tsx`, `frontend/src/app/dashboard/incidents/page.tsx`, `frontend/src/components/features/incidents/IncidentList.tsx` — Aligned to `max-w-[1360px]`, `gap-3`, `rounded-md`, and 2-line compact KPI density.
  - `docs/{EXPLANATIONS,CHANGELOG_AND_PROGRESS}.md` — Logged root-cause fix, structural JSX changes, and verification results.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors** (exit code `0`).
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly in 6.6s and generated all 10 static App Router pages with **0 errors**.
  - Verified compiled CSS defines Light Mode (`#f7f6fa` / `#fff`) on `:root` and Dark Mode (`#151021` / `#1e172e`) strictly on `html.dark`.



### 2026-11-29 — Active Selection Contrast & Opaque Chaos Studio Drawer Fix
- **Status:** Completed and verified (zero changes to `services/`, `context/`, `hooks/`, or `backend/`/`sdk/`).
- **Files Modified:**
  - `frontend/src/app/globals.css` — Boosted `--nav-active-bg` (`rgba(108, 95, 199, 0.16)` light / `rgba(124, 92, 255, 0.24)` dark) and added `--nav-active-text`.
  - `frontend/src/components/layout/Sidebar.tsx` — Normalized trailing slashes on `pathname`, applied high-contrast active border + tint + text (`border-[#6C5FC7] bg-[#6C5FC7]/16 text-[#4C3DB5] dark:border-[#7C5CFF] dark:bg-[#7C5CFF]/25 dark:text-white`), and added a right-aligned active indicator dot.
  - `frontend/src/components/ui/SegmentedControl.tsx` & `frontend/src/components/layout/{TopCommandBar,ProjectSwitcher}.tsx` — Switched active segmented controls (`1h–30d`, `Ring | Bars`, Incidents status tabs, Settings tabs) to solid violet (`#6C5FC7` / `#7C5CFF`) with crisp white text, highlighted active project dropdown items, and gave dropdown menus opaque `#FFFFFF` / `#1E172E` surfaces.
  - `frontend/src/components/features/incidents/IncidentList.tsx` — Applied `border-l-[3px]` + ring + high-contrast violet tint on selected incident cards.
  - `frontend/src/components/charts/HealthDonutCard.tsx`, `frontend/src/app/dashboard/{page,llm/page}.tsx`, & `frontend/src/components/features/overview/RouteBreakdownTable.tsx` — Added bordered active pills on chart series toggles and highlighted the actively sorted Route Breakdown column header with `ArrowUp` / `ArrowDown`.
  - `frontend/src/components/ui/SlideDrawer.tsx` & `frontend/src/components/features/chaos/ChaosControls.tsx` — Darkened backdrop overlay (`bg-black/65 backdrop-blur-sm`), enforced 100% opaque `#FFFFFF` / `#1E172E` drawer container + crisp header bar, and updated Chaos Studio info banner and scenario cards for crisp contrast.
  - `docs/CHANGELOG_AND_PROGRESS.md` — Logged selection-state and drawer readability fixes.
- **Verification:**
  - `frontend`: `npx tsc --noEmit` — **0 errors** (exit code `0`).
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled cleanly in 1.6s and generated all 10 static App Router routes with **0 errors**.



### 2026-11-29 — 3-Theme Switcher (`AppTele - Light`, `AppTele - Dark`, `AppTele - Default`)
- **Status:** Completed and verified (zero changes to `services/`, `context/`, business-logic `hooks/`, or `backend/`/`sdk/`).
- **Files Modified:**
  - `frontend/src/config/constants.ts` — Added `ThemeId` (`"light" | "dark" | "default"`) and `THEME_OPTIONS` metadata (`AppTele - Light`, `AppTele - Dark`, `AppTele - Default` with color swatches).
  - `frontend/src/app/globals.css` — Added 3-theme CSS token scopes: `:root` (`AppTele - Light`), `html.theme-default` (`AppTele - Default`), and `html.theme-hc-dark` (`AppTele - Dark` high-contrast `#09090B` / `#121216` / `#FAFAFA` / `#2563EB`), plus semantic `--accent-bright`, `--nav-active-text`, `--banner-warn-bg`, and terminal header/border tokens.
  - `frontend/src/app/layout.tsx` & `frontend/src/hooks/useTheme.ts` — Updated `THEME_INIT_SCRIPT` and `useTheme()` (`{ theme, setTheme }`) to apply `dark` + `theme-default` (`default`), `dark` + `theme-hc-dark` (`dark`), or clean `:root` (`light`), defaulting to `default` when unset.
  - `frontend/src/components/layout/{DashboardShell,Sidebar}.tsx` — Converted the sidebar Light/Dark toggle button into an accessible upward dropdown menu (`AppTele - Light`, `AppTele - Dark`, `AppTele - Default`) with swatches, active highlight, and Escape/outside-click handling.
  - `frontend/src/components/ui/{SegmentedControl,SlideDrawer,CodeBlock}.tsx`, `frontend/src/components/layout/{TopCommandBar,ProjectSwitcher}.tsx`, `frontend/src/components/features/{incidents/IncidentList,chaos/ChaosControls}.tsx` — Replaced hardcoded purple hex overrides with CSS theme tokens so `AppTele - Dark` renders in true high-contrast carbon without purple bleed.
  - `docs/{EXPLANATIONS,CHANGELOG_AND_PROGRESS}.md` — Documented 3-theme architecture and verification results.
- **Verification:**
  - Hardcoded purple check across `frontend/src/components` and `frontend/src/app/dashboard`: zero hardcoded UI purple overrides remain (`ChartTooltip.tsx` chart palette only).
  - `frontend`: `npx tsc --noEmit` — **0 errors** (exit code `0`).
  - `frontend`: `npm run build` (Next.js 16.4.6 Turbopack) — Compiled in 1.78s and generated all 10 static App Router routes with **0 errors**.
  - Production CSS check confirmed `:root`, `html.theme-default`, and `html.theme-hc-dark` token blocks in the built CSS chunk.
