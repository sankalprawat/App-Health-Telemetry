# Architecture & Implementation Plan — AppHealthTele

> **AI-Native App & LLM Observability Hub**
> Multi-tenant, self-hostable observability platform for HTTP APIs, LLM token/cost telemetry (OpenTelemetry GenAI semantic conventions), GitHub commit deploy correlation, and optional BYOK Incident-First RAG diagnostics.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph HostApps["Host Applications (User Workloads)"]
        TSApp["Next.js / Express App + sdk/typescript"]
        PyApp["FastAPI App + sdk/python"]
    end

    subgraph Backend["FastAPI Backend (Python 3.12+ Async)"]
        Ingest["POST /api/v1/ingest (API Key Auth)"]
        Cluster["Deterministic SQL + Incident Clustering"]
        Poller["GitHub ETag Poller (5m / Sync Now)"]
        Embedder["FastEmbed ONNX CPU (all-MiniLM-L6-v2, 384-dim)"]
        RAG["Optional BYOK RAG Engine (LiteLLM)"]
        DemoChaos["Seeded Demo & Chaos Mode Generator"]
    end

    subgraph Data["PostgreSQL 16 + pgvector"]
        CoreDB["Multi-Tenant Tables (project_id isolated)"]
        VecDB["knowledge_embeddings vector(384) HNSW"]
    end

    subgraph External["External APIs (Optional)"]
        GitHub["GitHub REST API (If-None-Match ETag)"]
        LLMProviders["BYOK LLM (OpenAI / Anthropic / Gemini / Custom)"]
    end

    Frontend["Next.js 16 Dashboard (App Router, Tailwind, Recharts)"]

    TSApp -->|"Batched RAM Flush (Non-blocking)"| Ingest
    PyApp -->|"Batched RAM Flush (Non-blocking)"| Ingest
    Ingest --> Cluster
    Cluster --> CoreDB
    Cluster -->|"Incident & Anomaly Summaries"| Embedder
    Poller -->|"Conditional GET"| GitHub
    Poller -->|"New commit_sha Diffs"| CoreDB
    Poller -->|"Commit Diff Summaries"| Embedder
    Embedder -->|"<= 256-token chunks"| VecDB
    Frontend -->|"REST + JWT"| Backend
    DemoChaos --> Ingest
    RAG -->|"Live SQL Rollups + Top-K pgvector"| Data
    RAG -->|"Compact Grounded Context"| LLMProviders
```

---

## 2. Proposed Folder Structure

```text
AppHealthTele/
├── AGENTS.md                           # Strict operating & governance rules
├── README.md                           # Quickstart, deployment, & demo guide
├── .env.example                        # Shared environment variable template
├── docker-compose.yml                  # Single-command stack (Postgres+pgvector, FastAPI, Next.js)
├── docs/
│   ├── ARCHITECTURE_AND_PLAN.md        # Blueprint, folder tree, DB schema, API contract, roadmap
│   ├── EXPLANATIONS.md                 # Plain-English + interview-ready subsystem explanations
│   └── CHANGELOG_AND_PROGRESS.md       # Live phase checklist and granular change log
├── backend/
│   ├── Dockerfile                      # Python 3.12-slim + pre-downloaded quantized FastEmbed model
│   ├── pyproject.toml                  # FastAPI, SQLAlchemy[asyncio], asyncpg, alembic, pydantic v2, litellm, fastembed, cryptography
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/                   # Database migrations
│   ├── app/
│   │   ├── main.py                     # FastAPI app factory, lifespan (poller + embedder warmup), CORS
│   │   ├── core/
│   │   │   ├── config.py               # Pydantic Settings
│   │   │   ├── database.py             # Async SQLAlchemy engine & session dependency
│   │   │   ├── security.py             # Password hashing, JWT tokens, SHA-256 API key hashing, Fernet BYOK encryption
│   │   │   └── deps.py                 # Auth & tenant-scoped project dependencies
│   │   ├── models/
│   │   │   ├── user.py                 # User model
│   │   │   ├── project.py              # Project & ApiKey models
│   │   │   ├── telemetry.py            # HttpEvent, LlmSpan, Incident models
│   │   │   ├── git_commit.py           # GitCommit model
│   │   │   ├── embedding.py            # KnowledgeEmbedding (pgvector 384) model
│   │   │   └── ai_config.py            # AiProviderConfig model
│   │   ├── schemas/
│   │   │   ├── auth.py
│   │   │   ├── project.py
│   │   │   ├── ingest.py               # OTel GenAI + HTTP batch payload schemas
│   │   │   ├── metrics.py
│   │   │   ├── incident.py
│   │   │   ├── git.py
│   │   │   └── ai.py
│   │   ├── services/
│   │   │   ├── clustering.py           # Stack-trace normalization & incident fingerprinting
│   │   │   ├── metrics_service.py      # SQL p50/p95, error rates, token burn & cost rollups
│   │   │   ├── github_poller.py        # 5-min active ETag poller + lazy diff fetcher
│   │   │   ├── embeddings.py           # FastEmbed ONNX CPU wrapper + <=256 token chunker
│   │   │   ├── rag_engine.py           # Stage 3 Hybrid SQL + pgvector + LiteLLM diagnosis
│   │   │   └── demo_seeder.py          # Seeded demo data & Chaos Mode synthetic injectors
│   │   └── api/
│   │       └── v1/
│   │           ├── router.py
│   │           ├── auth.py             # Signup, login, me
│   │           ├── projects.py         # Project CRUD & API key lifecycle
│   │           ├── ingest.py           # High-throughput /ingest endpoint
│   │           ├── metrics.py          # HTTP & LLM analytics + deploy markers
│   │           ├── incidents.py        # Clustered incidents list & detail
│   │           ├── git.py              # Repo config, Sync Now, commit timeline
│   │           ├── ai_settings.py      # BYOK presets & custom OpenAI-compatible provider config
│   │           ├── diagnostics.py      # Pinpoint Weak Points & Q&A endpoints
│   │           └── demo.py             # One-click Demo seed & Chaos Mode triggers
│   └── tests/                          # Pytest async unit & integration tests
├── frontend/
│   ├── Dockerfile
│   ├── package.json                    # Next.js 16, React 19, TypeScript, Tailwind CSS, Recharts, Lucide
│   ├── next.config.ts                  # Same-origin /api/v1/* proxy, devIndicators: false, turbopack.root
│   └── src/
│       ├── app/
│       │   ├── globals.css             # Semantic CSS theme tokens (--surface-*, --border-*), @theme inline, dot-grid backdrop
│       │   ├── layout.tsx              # Inter + JetBrains Mono fonts, dark/light theme root
│       │   ├── page.tsx                # Dark-first landing hero + live-styled telemetry preview
│       │   ├── (auth)/
│       │   │   ├── login/page.tsx
│       │   │   └── signup/page.tsx
│       │   └── dashboard/              # Thin route entrypoints (~17-155 lines) wiring hooks -> feature components
│       │       ├── layout.tsx          # Server metadata wrapper around DashboardProvider + DashboardShell
│       │       ├── page.tsx            # Overview route
│       │       ├── llm/page.tsx        # LLM Usage route
│       │       ├── incidents/page.tsx  # Clustered Incidents route
│       │       ├── diagnostics/page.tsx# Optional BYOK RAG Diagnostics route
│       │       └── settings/page.tsx   # Tabbed Project Settings route
│       ├── config/
│       │   ├── constants.ts            # Storage keys, window options, nav items, AI presets, quick prompts, SDK snippets
│       │   └── queryKeys.ts            # Typed SWR cache key builders & invalidation prefixes
│       ├── services/
│       │   ├── types.ts                # Domain & REST API TypeScript interfaces
│       │   ├── http.ts                 # Same-origin fetch transport, token storage, 401 redirect, FastAPI error formatting
│       │   ├── api.ts                  # Typed REST v1 endpoints
│       │   └── swrCache.ts             # In-memory SWR cache, request deduplication, & hover prefetching
│       ├── context/
│       │   └── DashboardContext.tsx    # Auth bootstrap, active project & window state, cache refresh/logout teardown
│       ├── hooks/                      # Headless business-logic hooks (zero JSX / zero styling)
│       │   ├── useTheme.ts
│       │   ├── useOverviewData.ts
│       │   ├── useLlmData.ts
│       │   ├── useIncidentsData.ts
│       │   ├── useDiagnostics.ts
│       │   ├── useProjectSettings.ts
│       │   └── useChaosStudio.ts
│       ├── components/
│       │   ├── ui/                     # 1-per-file atomic primitives (Badge, Button, CodeBlock, EmptyState, Field, Panel, SegmentedControl, SlideDrawer)
│       │   ├── layout/                 # DashboardShell, Sidebar, ProjectSwitcher, TopCommandBar, OnboardingCard, CreateProjectForm
│       │   ├── charts/                 # ChartTooltip, LatencyChart, TrafficErrorsChart, LlmSpendChart
│       │   └── features/               # Pure presentational domain sections (chaos/, overview/, llm/, incidents/, diagnostics/, settings/)
│       └── lib/
│           └── formatters.ts           # Singleton Intl formatters for numbers, latency, USD, timestamps
└── sdk/
    ├── typescript/                     # Zero-dependency TS SDK (Next.js App Router / Express)
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── src/
    │       ├── index.ts
    │       ├── client.ts               # RAM ring/batch buffer, timer flush, max queue cap, silent errors
    │       ├── middleware.ts           # Express & Next.js HTTP wrappers
    │       └── llm.ts                  # OTel GenAI wrapper linking to parent request_id
    └── python/                         # Minimal Python SDK (FastAPI)
        ├── pyproject.toml
        └── apphealthtele_sdk/
            ├── __init__.py
            ├── client.py               # Async/background queue buffer, max cap, silent error handling
            ├── middleware.py           # FastAPI/Starlette ASGI middleware
            └── llm.py                  # OTel GenAI wrapper linking to parent request_id
```

---

## 3. Database Schema (PostgreSQL 16 + `pgvector`)

Every tenant-owned table enforces strict `project_id` foreign-key isolation and composite `(project_id, timestamp)` or `(project_id, ...)` indexing.

### 3.1 `users`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK, default `gen_random_uuid()` |
| `email` | `VARCHAR(255)` | UNIQUE, NOT NULL, indexed |
| `password_hash` | `VARCHAR(255)` | NOT NULL (bcrypt/argon2) |
| `full_name` | `VARCHAR(120)` | Nullable |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |

### 3.2 `projects`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `owner_id` | `UUID` | FK -> `users.id` ON DELETE CASCADE, indexed |
| `name` | `VARCHAR(120)` | NOT NULL |
| `slug` | `VARCHAR(140)` | NOT NULL |
| `is_demo` | `BOOLEAN` | NOT NULL, default `false` |
| `github_repo` | `VARCHAR(255)` | Nullable (`owner/repo`) |
| `github_branch` | `VARCHAR(120)` | Default `'main'` |
| `github_pat_encrypted` | `TEXT` | Nullable, Fernet-encrypted PAT |
| `github_etag` | `VARCHAR(255)` | Nullable, conditional polling ETag |
| `last_synced_at` | `TIMESTAMPTZ` | Nullable |
| `last_viewed_at` | `TIMESTAMPTZ` | Nullable (tracks active polling eligibility) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |

### 3.3 `api_keys`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE, indexed |
| `name` | `VARCHAR(100)` | NOT NULL |
| `key_prefix` | `VARCHAR(16)` | NOT NULL (e.g., `aht_live_ab12`) for display |
| `key_hash` | `VARCHAR(64)` | UNIQUE, NOT NULL (SHA-256 hex digest of raw secret) |
| `last_used_at` | `TIMESTAMPTZ` | Nullable |
| `revoked_at` | `TIMESTAMPTZ` | Nullable |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |

### 3.4 `incidents`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE, indexed |
| `fingerprint` | `VARCHAR(64)` | NOT NULL (SHA-256 of normalized stack/error + route) |
| `title` | `VARCHAR(255)` | NOT NULL |
| `error_type` | `VARCHAR(120)` | NOT NULL |
| `route` | `VARCHAR(255)` | NOT NULL |
| `sample_stack_trace` | `TEXT` | Nullable |
| `status` | `VARCHAR(20)` | `'open' \| 'resolved' \| 'ignored'`, default `'open'` |
| `occurrence_count` | `INTEGER` | NOT NULL, default `1` |
| `first_seen_at` | `TIMESTAMPTZ` | NOT NULL |
| `last_seen_at` | `TIMESTAMPTZ` | NOT NULL |
| Unique Constraint | | `UNIQUE(project_id, fingerprint)` |

### 3.5 `http_events`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE |
| `request_id` | `VARCHAR(64)` | NOT NULL (correlates with `llm_spans.request_id`) |
| `incident_id` | `UUID` | FK -> `incidents.id` ON DELETE SET NULL, nullable |
| `method` | `VARCHAR(10)` | NOT NULL |
| `route` | `VARCHAR(255)` | NOT NULL |
| `status_code` | `INTEGER` | NOT NULL |
| `latency_ms` | `DOUBLE PRECISION` | NOT NULL |
| `error_message` | `TEXT` | Nullable |
| `stack_trace` | `TEXT` | Nullable |
| `timestamp` | `TIMESTAMPTZ` | NOT NULL |
| Indexes | | `(project_id, timestamp DESC)`, `(project_id, route, timestamp DESC)`, `(project_id, request_id)` |

### 3.6 `llm_spans` (OpenTelemetry GenAI Semantic Conventions)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE |
| `request_id` | `VARCHAR(64)` | Nullable (links LLM span to parent HTTP request) |
| `span_id` | `VARCHAR(64)` | NOT NULL |
| `gen_ai_provider_name` | `VARCHAR(80)` | Maps `gen_ai.provider.name` |
| `gen_ai_request_model` | `VARCHAR(120)` | Maps `gen_ai.request.model` |
| `gen_ai_usage_input_tokens` | `INTEGER` | Maps `gen_ai.usage.input_tokens`, default `0` |
| `gen_ai_usage_output_tokens` | `INTEGER` | Maps `gen_ai.usage.output_tokens`, default `0` |
| `gen_ai_client_operation_duration` | `DOUBLE PRECISION` | Maps `gen_ai.client.operation.duration` (seconds or ms standardized to seconds + derived ms) |
| `estimated_cost_usd` | `NUMERIC(12, 6)` | Calculated server-side from model pricing table |
| `status` | `VARCHAR(20)` | `'ok' \| 'error'` |
| `error_message` | `TEXT` | Nullable |
| `timestamp` | `TIMESTAMPTZ` | NOT NULL |
| Indexes | | `(project_id, timestamp DESC)`, `(project_id, request_id)` |

### 3.7 `git_commits`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE |
| `commit_sha` | `VARCHAR(40)` | NOT NULL |
| `branch` | `VARCHAR(120)` | NOT NULL |
| `author_name` | `VARCHAR(120)` | NOT NULL |
| `message` | `TEXT` | NOT NULL |
| `diff_summary` | `TEXT` | Nullable (lazily fetched only for newly discovered SHAs) |
| `files_changed` | `JSONB` | Nullable |
| `committed_at` | `TIMESTAMPTZ` | NOT NULL |
| Unique Constraint | | `UNIQUE(project_id, commit_sha)` |

### 3.8 `knowledge_embeddings` (`pgvector`)
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE, indexed |
| `source_type` | `VARCHAR(30)` | `'incident' \| 'commit' \| 'route_anomaly'` |
| `source_id` | `UUID` | References incident/commit UUID or deterministic anomaly ID |
| `chunk_index` | `INTEGER` | NOT NULL, default `0` |
| `content_text` | `TEXT` | Chunked <= 256 tokens for `all-MiniLM-L6-v2` |
| `embedding` | `VECTOR(384)` | FastEmbed `sentence-transformers/all-MiniLM-L6-v2` |
| `metadata_json` | `JSONB` | Route, timestamp, commit_sha, etc. |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |
| Indexes | | HNSW cosine index `USING hnsw (embedding vector_cosine_ops)`, `(project_id, source_type)` |

### 3.9 `ai_provider_configs`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | PK |
| `project_id` | `UUID` | FK -> `projects.id` ON DELETE CASCADE, UNIQUE |
| `provider_preset` | `VARCHAR(30)` | `'openai' \| 'anthropic' \| 'gemini' \| 'custom'` |
| `base_url` | `VARCHAR(500)` | Nullable (used for custom OpenAI-compatible endpoints) |
| `model_name` | `VARCHAR(150)` | NOT NULL |
| `api_key_encrypted` | `TEXT` | NOT NULL (Fernet/AES-256 encrypted, never returned raw) |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, default `now()` |

---

## 4. API Contract (REST v1)

Base prefix: `/api/v1`

### Health
- `GET /api/v1/health` — DB + pgvector + embedder readiness check.

### Authentication (JWT)
- `POST /api/v1/auth/signup` — Create account, return JWT + user profile.
- `POST /api/v1/auth/login` — Verify credentials, return JWT + user profile.
- `GET /api/v1/auth/me` — Return current authenticated user.

### Projects & API Keys (JWT Protected, Tenant Isolated)
- `GET /api/v1/projects` — List user's projects.
- `POST /api/v1/projects` — Create a project.
- `GET /api/v1/projects/{project_id}` — Fetch project metadata (masked GitHub PAT status).
- `PATCH /api/v1/projects/{project_id}` — Update project name or GitHub repo/branch/PAT.
- `DELETE /api/v1/projects/{project_id}` — Delete project and cascade telemetry.
- `GET /api/v1/projects/{project_id}/keys` — List API keys (prefix, last used, revoked status; never raw key).
- `POST /api/v1/projects/{project_id}/keys` — Generate new Project API key (returns plaintext **once**).
- `DELETE /api/v1/projects/{project_id}/keys/{key_id}` — Revoke API key.

### Telemetry Ingestion (Project API Key Protected: `X-API-Key` or `Authorization: Bearer <project_key>`)
- `POST /api/v1/ingest` — Batch ingestion endpoint accepting `http_events[]` and `llm_spans[]` (with OTel GenAI attributes), validating payload bounds, clustering errors into `incidents`, and queueing summary embeddings.

### Observability Metrics & Incidents (JWT Protected — Works 100% Without AI)
- `GET /api/v1/projects/{project_id}/metrics/overview?window=24h` — Total requests, error rate (4xx/5xx), p50/p95 latency, LLM total tokens & cost, time-series buckets.
- `GET /api/v1/projects/{project_id}/metrics/routes?window=24h` — Per-route breakdown (count, error %, p50, p95, linked LLM cost).
- `GET /api/v1/projects/{project_id}/metrics/llm?window=24h` — Token burn, cost by model/provider, slow/failing LLM spans linked to `request_id`.
- `GET /api/v1/projects/{project_id}/incidents` — Deduplicated incident clusters sorted by severity/recency.
- `GET /api/v1/projects/{project_id}/incidents/{incident_id}` — Incident detail + recent sample HTTP/LLM events.
- `PATCH /api/v1/projects/{project_id}/incidents/{incident_id}` — Update status (`open` / `resolved` / `ignored`).

### GitHub Commit Polling & Deploy Markers (JWT Protected)
- `GET /api/v1/projects/{project_id}/git/commits?window=24h` — List commits in time window for chart deploy markers + commit feed.
- `POST /api/v1/projects/{project_id}/git/sync` — Manual **"Sync Now"** trigger (uses stored `If-None-Match` ETag + lazy diff fetch).

### Optional BYOK AI Settings & RAG Diagnostics (JWT Protected)
- `GET /api/v1/projects/{project_id}/ai/config` — Return configured provider preset, model, base URL, and `has_saved_key: bool` (never raw key).
- `PUT /api/v1/projects/{project_id}/ai/config` — Save encrypted BYOK config (`openai`, `anthropic`, `gemini`, `custom`).
- `DELETE /api/v1/projects/{project_id}/ai/config` — Delete saved BYOK config.
- `POST /api/v1/projects/{project_id}/diagnostics/pinpoint` — Stage 3 Hybrid RAG diagnosis ("Pinpoint Weak Points"); accepts optional transient session-only BYOK credentials in request body/headers if not stored in DB.
- `POST /api/v1/projects/{project_id}/diagnostics/ask` — Free-form diagnostic question grounded in SQL metrics + `pgvector` incidents/commits.

### Live Demo & Chaos Mode (JWT Protected)
- `POST /api/v1/demo/seed` — One-click creation/reset of the Seeded Demo Project with realistic baseline HTTP traffic, LLM spans, incidents, and commits.
- `POST /api/v1/projects/{project_id}/chaos` — Trigger `"503_spike"`, `"latency_regression"`, or `"token_leak"`, injecting synthetic telemetry + a suspect Git commit.

---

## 5. Phased Build Roadmap

| Phase | Title | Scope & Deliverables |
| --- | --- | --- |
| **Phase 1** | Foundation, Infrastructure & Multi-Tenant Core | `docker-compose.yml` (Postgres 16 + `pgvector`, FastAPI, Next.js 16), Alembic initial schema migration, JWT auth, Project CRUD, SHA-256 Project API Keys, base Next.js Tailwind UI shell. |
| **Phase 2** | Telemetry Ingestion & Incident Clustering | `POST /api/v1/ingest` batch endpoint, `http_events` & `llm_spans` (OTel GenAI) persistence, server-side LLM cost calculator, deterministic stack-trace normalization & `incidents` clustering, SQL metrics endpoints (`overview`, `routes`, `llm`). |
| **Phase 3** | Non-Blocking Push Reporter SDKs | Zero-dependency TypeScript SDK (`sdk/typescript` for Next.js & Express) and Python SDK (`sdk/python` for FastAPI) with RAM batch buffering, max queue cap, async flushing, silent failure isolation, and `request_id` HTTP-to-LLM correlation. |
| **Phase 4** | Core Observability Dashboard UI (100% AI-Free) | Minimalist Inter-font dark/light UI with Recharts visualizations (traffic, p50/p95 latency, 4xx/5xx rates, LLM token & cost charts, route table, clustered incident explorer, API key manager). |
| **Phase 5** | GitHub Commit Polling & Deploy Markers | Background 5-min active poller using `If-None-Match` (ETag) conditional requests, lazy diff fetching on new SHAs, encrypted optional PAT, manual **"Sync Now"** button, vertical deploy markers overlaid on Recharts graphs. |
| **Phase 6** | Local Embeddings & Optional BYOK RAG Diagnostics | `FastEmbed` ONNX CPU (`all-MiniLM-L6-v2` quantized) pre-baked into Docker, `<=256`-token chunker, `pgvector` HNSW indexing of incidents/commits/anomalies only, Fernet-encrypted BYOK settings (presets + custom OpenAI-compatible + session-only mode), LiteLLM hybrid diagnosis UI. |
| **Phase 7** | Live Demo, Chaos Mode & Production Hardening | One-click Seeded Demo Project, interactive Chaos Controls (`503 Spike`, `Latency Regression`, `Token Leak`), end-to-end tests, deployment guides for Vercel + Render/Railway/Supabase, final README polish. |


---

## Audit Hardening Architecture Delta (Batches 1–4)

- **Security & Middleware Stack (`backend/app/main.py`, `core/{config,ssrf,middleware,database}.py`):**
  - Startup fail-fast validation in `APP_ENV=production` requiring independent `JWT_SECRET_KEY` (≥32 chars) and Fernet `ENCRYPTION_KEY`.
  - Pure-ASGI `MaxBodySizeMiddleware` (2 MiB on `/api/v1/ingest`, 64 KiB elsewhere; streams/counts bytes against chunked transfer) and bounded-memory `RateLimitMiddleware` (`/auth/*`, `/ingest`, `/diagnostics/*`).
  - Per-request socket-pinning `SSRFGuardedNetworkBackend` + `follow_redirects=False` for `custom` BYOK endpoints (preserving TLS SNI; `ALLOW_PRIVATE_AI_BASE_URLS` / `ALLOWED_AI_BASE_HOSTS` opt-ins for local Ollama/vLLM); non-custom presets reject `base_url`.
  - Postgres `verify-ca` / `verify-full` preserved via `ssl.SSLContext`.
- **Database Schema & Background Workers (`0002_indexes_and_demo_unique.py`, `embeddings.py`, `retention.py`):**
  - Added composite indexes `ix_http_events_project_incident_ts`, `ix_knowledge_embeddings_project_source_id`, `ix_git_commits_project_committed_at`, and partial unique index `uq_projects_owner_demo` (`WHERE is_demo = true`).
  - Added lifespan-managed `EmbeddingQueueWorker` (bounded deduplicated queue computing FastEmbed vectors off-session) and `retention_cleanup_loop` (`RETENTION_DAYS=30`).
  - Pinned Compose Postgres image to `pgvector/pgvector:0.8.0-pg16` and enabled savepoint-guarded `hnsw.iterative_scan = relaxed_order`.
- **API Contract Additions:**
  - `LlmMetricsResponse` now includes `timeseries: list[LlmTimeSeriesPoint]`.
  - `GET /projects/{id}/incidents` and `GET /projects/{id}/git/commits` accept optional `limit` (1–500, default 100) and `offset` (>=0) query parameters.
