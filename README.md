# AppHealthTele — AI-Native App & LLM Observability Hub

A multi-tenant, self-hostable observability platform where developers monitor HTTP APIs, latency percentiles, clustered error incidents, **OpenTelemetry GenAI** LLM token usage & costs, and GitHub commit deploy markers from a single dashboard—with an **optional Bring-Your-Own-Key (BYOK) Incident-First RAG Diagnostic Engine**.

> **100% Usable Without AI:** Traffic, p50/p95 latencies, 4xx/5xx error rates, deduplicated stack-trace incidents, LLM spend charts, and Git deploy markers all run deterministically in SQL without connecting any AI provider.

---

## Core Capabilities

1. **Multi-Tenant Accounts & Hashed API Keys:** Strict `project_id` isolation across all telemetry, commits, and vector embeddings. Project secret keys (`aht_live_...`) are stored as SHA-256 digests.
2. **Zero-Dependency Push Reporter SDKs (`sdk/`):**
   - **TypeScript (`sdk/typescript`):** Next.js App Router (`withTelemetry`) & Express (`expressMiddleware`) + `traceLlmCall` using `AsyncLocalStorage` for `request_id` correlation.
   - **Python (`sdk/python`):** Pure-ASGI FastAPI/Starlette `AppHealthMiddleware` + `trace_llm_call` using `contextvars`.
   - **Zero-Overhead Guarantee:** Bounded in-memory queues with drop-oldest cap, periodic background flushing, and silent failure isolation.
3. **Conditional ETag GitHub Polling:** Polls active projects every 5 minutes using `If-None-Match` (`304 Not Modified` preserves rate limits), lazily fetches diffs only for new `commit_sha`s, supports manual **Sync Now**, and overlays vertical deploy markers on Recharts graphs.
4. **Incident-First RAG ("Pinpoint Weak Points"):**
   - **Stage 1:** Deterministic SQL rollups & normalized stack-trace clustering (`Incident` records).
   - **Stage 2:** Local CPU ONNX embeddings via **FastEmbed** (`sentence-transformers/all-MiniLM-L6-v2`, 384 dims, `<=256`-token safe chunking) stored in PostgreSQL `pgvector` (HNSW cosine index). Never embeds raw log lines.
   - **Stage 3:** Compact grounded context sent via **LiteLLM** to your optional BYOK provider (`OpenAI`, `Anthropic`, `Google Gemini`, or any OpenAI-compatible `Custom` endpoint), with Fernet encryption at rest or a zero-persistence **session-only** mode.
5. **Built-In Live Demo & Chaos Mode:** One-click **Seed Demo Project** + interactive **Chaos Controls** (`Inject 503 Spike`, `Simulate Latency Regression`, `Simulate Token Leak`) for instant evaluation.

---

## Quickstart (Docker Compose)

```bash
cp .env.example .env
# Edit JWT_SECRET_KEY in .env for production use
docker compose up --build
```

- **Dashboard:** http://localhost:3100
- **FastAPI Docs:** http://localhost:8100/docs
- **PostgreSQL + pgvector:** `localhost:5432`

Inside the dashboard sidebar, click **Seed Demo Project** to explore 6 hours of baseline HTTP/LLM/Git telemetry immediately, then use the **Chaos Mode Controls** to inject live anomalies.

---

## Local Development

### Backend (Python 3.12+)
```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
pytest -v
uvicorn app.main:app --reload --port 8100
```

### Frontend (Next.js 16 + Tailwind CSS v4)
```bash
cd frontend
npm install
npm run dev
```

### SDKs
- **TypeScript SDK (`sdk/typescript`):**
  ```ts
  import { TelemetryClient, withTelemetry, traceLlmCall } from "@apphealthtele/sdk";

  const telemetry = new TelemetryClient({
    apiKey: process.env.APPHEALTHTELE_API_KEY!,
    endpoint: "http://localhost:8100",
  });

  export const POST = withTelemetry(telemetry, "/api/chat", async (req) => {
    const reply = await traceLlmCall(
      telemetry,
      { provider: "openai", model: "gpt-4o-mini" },
      () => callOpenAI(req)
    );
    return Response.json(reply);
  });
  ```
- **Python SDK (`sdk/python`):**
  ```python
  from fastapi import FastAPI
  from apphealthtele_sdk import AppHealthMiddleware, TelemetryClient, trace_llm_call

  telemetry = TelemetryClient(api_key="aht_live_...", endpoint="http://localhost:8100")
  app = FastAPI()
  app.add_middleware(AppHealthMiddleware, client=telemetry)

  @app.post("/chat")
  async def chat():
      with trace_llm_call(telemetry, provider="openai", model="gpt-4o-mini") as span:
          resp = await call_llm()
          span.record_response(resp)
      return {"ok": True}
  ```

---

## Low-Cost / Free-Tier Deployment Guide

1. **Database (Supabase / Neon):** Provision PostgreSQL 16 with the `vector` (`pgvector`) extension enabled and copy the `postgresql+asyncpg://...` connection string.
2. **Backend (Render / Railway / Fly.io):** Deploy `./backend/Dockerfile` (which pre-downloads `all-MiniLM-L6-v2` weights at build time and runs `alembic upgrade head && uvicorn app.main:app`). Set `DATABASE_URL`, `JWT_SECRET_KEY`, `ENCRYPTION_KEY`, and `CORS_ORIGINS`.
3. **Frontend (Vercel):** Deploy `./frontend` with `NEXT_PUBLIC_API_URL` pointing to your deployed FastAPI URL.

---

## Project Documentation
- [Architecture & Implementation Plan](docs/ARCHITECTURE_AND_PLAN.md)
- [Design Explanations & Trade-offs](docs/EXPLANATIONS.md)
- [Changelog & Progress Tracker](docs/CHANGELOG_AND_PROGRESS.md)
