# Performance Analysis & Stress Test Report (`REPORT.md`)

**Application:** AppHealthTele — AI-Native App & LLM Observability Hub (FastAPI + SQLAlchemy Async + Next.js)  
**Test Date:** 2026-11-28  
**Pre-Test Predictions:** [PREDICTIONS.md](PREDICTIONS.md) (locked prior to any test execution)  
**Test Scripts:** `loadtest/seed_db.py`, `loadtest/locustfile.py`, `loadtest/locust_shapes.py`, `loadtest/run_suite.py`, `loadtest/profile_under_load.py`, `loadtest/summarize_results.py`  
**Raw Results & Profiles:** `loadtest/results/` (Locust CSVs, `summary.json`, `resource_timeline.json`, `profile_report.json`, `cprofile_top.txt`, `uvicorn_uncapped.log`)

---

## 1. Executive Summary

Stress testing and under-load profiling uncovered a **catastrophic compound failure** that collapses mixed dashboard + ingestion traffic to **1.1–1.6 req/s with 11.9%–52.6% HTTP 500 error rates at as few as 3 concurrent users**, even on a modest 10,000-row dataset:

1. **Primary Root Cause (`#1`, 100× worse than predicted):** `GET /api/v1/projects/{id}/metrics/routes` executes a `SELECT DISTINCT` subquery over `http_events` joined to `llm_spans` whose query plan performs an **$O(N \times M)$ nested-loop scan** (~25M index comparisons for 10k HTTP × 2.5k LLM rows). A single request takes **7.8–12.0 seconds** (~**0.1–0.4 req/s**) and scales linearly to **20.4 seconds** at 25k rows.
2. **Compound Trigger (`#2`):** `GET /api/v1/projects/{id}/metrics/overview` executes a **hidden `UPDATE projects SET last_viewed_at = ?` + `COMMIT`** on every `GET` read (`backend/app/api/v1/metrics.py:25-26`). While `GET /metrics/routes` holds an ~8–10s read scan, `overview` and `POST /ingest` block trying to acquire a write lock, exceed SQLite's 5s busy timeout, and crash with **`sqlite3.OperationalError: database is locked` (HTTP 500)** — starving even read-only `SELECT users` auth queries (`p95 = 6,601 ms`).
3. **Secondary Ceilings (`#3`–`#6`):** Even with `routes` isolated out, `GET /metrics/overview` flatlines at **12.2–13.6 req/s** due to unbounded raw row fetching + pure-Python bucketing/sorting on the single asyncio event loop (`82,560` calls to `_bucket_timestamp()` in the profile), `POST /ingest` flatlines at **~36 batch req/s** due to write-lock serialization + hot-row `UPDATE api_keys.last_used_at`, default in-process rate limits hard-wall `/ingest` at **5 req/s** and `/auth/login` at **0.33 req/s** (`HTTP 429`), and 4 missing indexes cause full table scans in background retention/polling jobs.

---

## 2. Test Environment & Safety Controls

- **Safety Isolation:** `backend/.env` points to a remote Supabase pooler (`aws-0-ap-northeast-1.pooler.supabase.com`). Every test script explicitly overrode `DATABASE_URL` before importing app modules to target an isolated local SQLite file (`loadtest/perf_test.db` / per-run copies). **Zero requests touched Supabase or any external API.**
- **Host Hardware:** Windows 11, AMD Ryzen 5000-series (6 physical cores / 12 logical CPUs), 7.36 GB RAM (co-located Uvicorn + Locust).
- **App Runtime:** Single `uvicorn app.main:app` worker (`Python 3.13.13`), `ENABLE_GITHUB_POLLER=false`, `ENABLE_RETENTION_CLEANUP=false`, `ENABLE_AUTO_EMBEDDING=false`. Tested with both `ENABLE_RATE_LIMITING=true` (default 429 check) and `ENABLE_RATE_LIMITING=false` (true backend capacity).
- **Seeded Dataset (`loadtest/seed_db.py`):** 10,000 primary `http_events` (+500 secondary-tenant rows, 10% errors with stack traces), 2,500 `llm_spans`, 25 `incidents`, 15 `git_commits` (~6.68 MB DB).
- **Tooling:** **Locust 2.47.0** (`FastHttpUser` + custom `LoadTestShape` for ramp-up and spike), **psutil** (tracking Uvicorn root + child `python.exe` tree every 0.5s), Python **`cProfile`**, and **SQLAlchemy cursor event listeners + `EXPLAIN QUERY PLAN`**.

---

## 3. Predicted vs. Actual Comparison

| Endpoint / Flow | Predicted Max Sustainable RPS (Local) | Actual Max Sustainable RPS (p95 < 500ms, err < 1%) | Actual Peak RPS (Any Latency) | Predicted Breaking Point | Actual Breaking Point & Failure Mode | Gap Analysis |
|---|---:|---:|---:|---|---|---|
| `GET /api/v1/health` | 400 – 650 req/s (25–40 VUs) | **949.5 req/s** (30 VUs, p95=85ms) | **949.5 req/s** | 700–900 req/s | >30 VUs (1 core at 106% CPU) | **Actual 1.5–2× higher.** Loopback + `httptools` + SQLite in-memory page cache served `SELECT 1` in ~1.0ms instead of 1.5–2.5ms. |
| `GET /incidents` | 100 – 180 req/s (20–40 VUs) | **226.9 req/s** (10 VUs, p95=64ms); **152.2 req/s** (30 VUs, p95=420ms) | **226.9 req/s** | 50–80 VUs | **>10 VUs retrograde scaling** (227 -> 152 req/s at 30 VUs) | **Close match (25% higher peak, earlier peak VU).** `aiosqlite` worker-thread + GIL contention caused throughput to drop above ~10 VUs. |
| `GET /metrics/llm` | 28 – 50 req/s (12–20 VUs) | **35.9 req/s** (5 VUs, p95=190ms) | **35.9 req/s** | 35–50 VUs | **>5 VUs** (15 VUs -> 21.9 req/s, p95=800ms; 30 VUs -> 14.3 req/s, p95=3,300ms) | **RPS dead-on (35.9 vs 28–50), concurrency limit 2× lower.** Retrograde scaling under concurrency hit earlier due to SQLAlchemy tuple hydration + GIL contention across 3 queries/req. |
| `GET /metrics/overview` | 10 – 18 req/s (4–8 VUs) | **13.6 req/s** (2 VUs, p95=180ms) | **13.6 req/s** | 15–25 VUs (p95 > 1s, lock errors) | **6 VUs** crosses p95=620ms (12.6 req/s); 15 VUs p95=3,900ms; 25 VUs p95=4,500ms | **RPS dead-on (13.6 vs 10–18).** Single-core event loop + `UPDATE projects` commit capped throughput rigidly at ~12.4–13.6 req/s. Isolated overview did not throw 500s because SQLite serialized commits within the 5s busy timeout; under mixed load with `routes`, it threw 23%–73% 500s. |
| `GET /metrics/routes` | 10 – 18 req/s (5–10 VUs) | **0 req/s** (even 1 VU = 12,000ms!) | **0.4 req/s** (6 VUs, p50=10,000ms) | 20–30 VUs | **1 VU** (100× slower than SLO!) | **MASSIVE GAP (~50×–100× worse than predicted).** Predicted 20–45ms for the `DISTINCT` subquery join; actual SQL time was **7,815ms avg** (8,305ms at 10k rows; 20,356ms at 25k rows) because SQLite's planner ran an **$O(N \times M)$ nested-loop** (`SCAN anon` 10k × `SEARCH llm_spans` 2.5k = 25M rows/req) instead of hash-joining or probing `ix_llm_spans_project_request_id`! |
| `POST /ingest` *(Rate-Limited)* | 5.0 req/s (300/min) | **5.0 req/s** (300/min) | 300 ok / 9,572 HTTP 429 | >5 req/s -> HTTP 429 | **Exact match:** 300 succeeded, 96.96% HTTP 429 | **Exact match.** |
| `POST /ingest` *(Uncapped, 50+10)* | 25 – 45 req/s (4–8 VUs) | **36.5 req/s** (2 VUs, p95=140ms) | **36.5 req/s** | 15–25 VUs (`database is locked` 500s) | **6 VUs** crosses p95=590ms; **15 VUs** breaks with **2.30% HTTP 500s** (p95=2,200ms, p99=6,200ms) | **Dead-on match** on both RPS (36.5 vs 25–45) and exact breaking point (15 VUs, `database is locked`, 63–69% CPU confirming pure writer lock serialization). |
| `POST /auth/login` *(Rate-Limited)* | 0.33 req/s (20/min) | **0.33 req/s** (20/min) | 20 ok / 33,479 HTTP 429 | >20/min -> HTTP 429 | **Exact match:** 20 succeeded, 99.94% HTTP 429 | **Exact match.** |
| `POST /auth/login` *(Uncapped)* | 22 – 34 req/s (8–12 VUs) | **48.9 req/s** (18 VUs, p95=450ms) | **49.1 req/s** (25 VUs, p95=600ms) | 15–20 VUs (100% CPU) | **18–25 VUs** (986% avg / 1,219% peak CPU across 12 threads) | **Actual ~1.5× higher.** Zen 3 SMT (12 logical threads) scaled GIL-free C `bcrypt` better than the 6-physical-core estimate, reaching ~49 req/s at 100% CPU saturation. |
| **Mixed Workload** *(Uncapped)* | 15 – 25 req/s (6–12 VUs) | **0 req/s** (fails SLO even at 3 VUs!) | **1.6 req/s** (3 VUs, 11.9% err) | 20–35 VUs | **≤3 VUs** (p95=7,900ms, 11.9% 500s; 52.6% 500s on ramp) | **MASSIVE GAP (~10×–15× worse than predicted).** Direct cascade from the unexpected 8s `GET /metrics/routes` scan colliding with `GET /metrics/overview` (`UPDATE projects`) and `POST /ingest` write locks, triggering SQLite busy-timeout storms at just 3 concurrent users. |

---

## 4. Phase 2 Stress Test Results (Detailed Per-Run Metrics)

### 4.1 Core Mixed-Workload Scenarios (40% `overview`, 20% `routes`, 15% `llm`, 15% `incidents`, 10% `ingest`)

| Scenario | VUs & Duration | Throughput (RPS) | p50 (ms) | p95 (ms) | p99 (ms) | Error Rate (500s) | Uvicorn CPU Avg / Peak | Uvicorn RSS Start → Peak | DB Metrics (Before → After) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| **01 Baseline** (`01_baseline_3vu_30s`) | 3 VUs, 30s | **1.62** | 110 | 7,900 | 8,000 | **11.90%** (5/42) | 91.5% / 107.9% | 94.1 → 114.2 MB | 6.68 → 6.82 MB; journal active 83.9%; `db_after` locked |
| **02 Ramp-Up** (`02_ramp_up_2_to_40vu_90s`) | 2→5→10→15→25→40 VUs, 90s | **1.27** | 8,300 | 20,000 | 21,000 | **52.63%** (60/114) | 136.2% / 411.1% | 94.0 → 139.2 MB | 6.68 → 6.82 MB; journal active 100%; `db_after` locked |
| **03 Soak** (`03_soak_6vu_90s`) | 6 VUs, 90s | **1.37** | 4,900 | 8,800 | 10,000 | **35.83%** (43/120) | 117.2% / 210.5% | 94.0 → 122.8 MB (end 121.5 MB) | 6.68 → 6.96 MB (+450 HTTP, +90 LLM, +2 inc); journal active 100% |
| **04 Spike** (`04_spike_3_to_35_to_3vu_60s`) | 3→35→3 VUs, 60s | **1.13** | 8,900 | 18,000 | 19,000 | **51.56%** (33/64) | 164.7% / 341.5% | 93.6 → 153.0 MB | 6.68 → 6.81 MB; journal active 100%; `db_after` locked |

#### Key Observations Across the 4 Core Scenarios
- **Ramp-Up Breaking Point (`02_ramp_up_2_to_40vu_90s`):**
  - `t=9s` (2 VUs): already `p50=2,000ms`, `p95=7,700ms`, 1st 500 error occurs.
  - `t=36s` (10 VUs): `p50=7,500ms`, error count climbs rapidly (`5 -> 15 -> 21` at 15 VUs).
  - `t=63–91s` (25–40 VUs): `p50` hits `12,000–15,000ms`, `p95` hits `20,000–22,000ms`, `fail/s = 1.4` out of `1.8 req/s` (~78% instantaneous failure rate). Endpoint error breakdown: `overview` **72.9%** (35/48), `ingest` **60.0%** (6/10), `llm` **52.9%** (9/17), `routes` **30.4%** (7/23), `incidents` **18.8%** (3/16).
- **Soak Test Stability (`03_soak_6vu_90s`):**
  - **No memory leak detected:** Uvicorn RSS rose during initial allocation from `94.0 MB` to `122.7 MB` (quarter 1), then stayed flat across the remaining 68s (`122.0 MB` mid -> `119.6 MB` q3 -> `121.5 MB` end).
  - However, lock contention persisted continuously (`journal_active = 100%`), causing a steady **35.8% error rate** (43/120 failed, led by `overview` 24/55 = 43.6%).
- **Spike & Recovery Failure (`04_spike_3_to_35_to_3vu_60s`):**
  - Pre-spike (`t=0–15s`, 3 VUs): `p50=60–200ms`, `p95=5,600–7,900ms`, 2 errors.
  - Spike (`t=15–40s`, 35 VUs): `p50` jumped to `16,000ms`, `p95=18,000ms`, errors surged from 3 to 29.
  - Post-spike cooldown (`t=40–60s`, back to 3 VUs): **Failed to recover within 20s** — `p50` remained stuck at `15,000–19,000ms` and throughput fell to `0.2 req/s` as queued 10s `routes` scans and locked transactions continued draining.

### 4.2 Isolated Per-Endpoint Capacity & Rate-Limit Verification

| Run | VUs | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Error % | Uvicorn CPU Avg / Peak | RSS Peak (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `ep_health_10vu` | 10 | 782.4 | 11 | 22 | 40 | 0.00% | 102.6% / 148.2% | 98.9 |
| `ep_health_30vu` | 30 | 949.5 | 25 | 85 | 140 | 0.00% | 106.2% / 163.5% | 102.2 |
| `ep_incidents_10vu` | 10 | 226.9 | 42 | 64 | 80 | 0.00% | 162.7% / 251.2% | 117.2 |
| `ep_incidents_30vu` | 30 | 152.2 | 170 | 420 | 610 | 0.00% | 132.2% / 225.2% | 122.4 |
| `ep_llm_5vu` | 5 | 35.9 | 130 | 190 | 230 | 0.00% | 175.5% / 251.4% | 122.2 |
| `ep_llm_15vu` | 15 | 21.9 | 680 | 800 | 1,100 | 0.00% | 310.7% / 470.2% | 136.3 |
| `ep_llm_30vu` | 30 | 14.3 | 1,700 | 3,300 | 4,500 | 0.00% | 172.0% / 419.5% | 138.7 |
| `ep_overview_2vu_clean` | 2 | 13.6 | 140 | 180 | 210 | 0.00% | 85.9% / 118.3% | 110.3 |
| `ep_overview_6vu` | 6 | 12.6 | 470 | 620 | 800 | 0.00% | 91.4% / 136.4% | 129.6 |
| `ep_overview_15vu` | 15 | 12.2 | 580 | 3,900 | 5,800 | 0.00% | 95.8% / 160.8% | 132.2 |
| `ep_overview_25vu` | 25 | 12.4 | 1,300 | 4,500 | 6,500 | 0.00% | 101.6% / 157.4% | 132.9 |
| `ep_routes_1vu` | 1 | 0.1 | 12,000 | 12,000 | 12,000 | 0.00% | 90.5% / 224.4% | 133.6 |
| `ep_routes_3vu` | 3 | 0.1 | 20,000 | 20,000 | 20,000 | 0.00% | 331.7% / 407.9% | 126.5 |
| `ep_routes_6vu` | 6 | 0.4 | 10,000 | 10,000 | 10,000 | 0.00% | 782.9% / 904.4% | 149.8 |
| `ep_ingest_2vu` | 2 | 36.5 | 27 | 140 | 220 | 0.00% | 62.5% / 99.6% | 100.8 |
| `ep_ingest_6vu` | 6 | 36.3 | 28 | 590 | 2,200 | 0.00% | 66.5% / 136.0% | 104.3 |
| `ep_ingest_15vu` | 15 | 35.4 | 30 | 2,200 | 6,200 | **2.30%** (9/391) | 69.0% / 148.2% | 116.4 |
| `ep_ingest_25vu` | 25 | 36.1 | 310 | 2,400 | 6,300 | **2.26%** (9/398) | 63.7% / 106.0% | 118.6 |
| `ep_login_4vu` | 4 | 17.8 | 220 | 230 | 240 | 0.00% | 340.7% / 410.4% | 132.0 |
| `ep_login_10vu` | 10 | 41.8 | 230 | 250 | 260 | 0.00% | 830.9% / 1,022.4% | 127.8 |
| `ep_login_18vu` | 18 | 48.9 | 360 | 450 | 500 | 0.00% | 986.2% / 1,215.1% | 129.5 |
| `ep_login_25vu` | 25 | 49.1 | 500 | 600 | 750 | 0.00% | 982.5% / 1,218.9% | 112.3 |
| `ratelimit_ingest_10vu` *(RL on)* | 10 | 702.0 | 4 | 7 | 77 | **96.96%** (9,572/9,872 429s) | 57.2% / 160.1% | 107.1 |
| `ratelimit_login_5vu` *(RL on)* | 5 | 3,042.4 | 1 | 2 | 2 | **99.94%** (33,479/33,499 429s) | 79.5% / 445.4% | 106.3 |

---

## 5. Phase 3 Under-Load Profiling & Query-Plan Evidence

Executed via `loadtest/profile_under_load.py` (live Uvicorn wrapped in `cProfile` + SQLAlchemy cursor timers + `EXPLAIN QUERY PLAN` + 10k→25k row scaling probe).

### 5.1 Top SQL Queries Under Concurrent Mixed Load (`loadtest/results/profile_report.json`)

| Rank | SQL Query Template | Calls | Total (ms) | Avg (ms) | p95 (ms) | Share of SQL Time |
|---:|---|---:|---:|---:|---:|---:|
| 1 | `SELECT anon_1.method, anon_1.route, count(llm_spans.id), sum(cost) FROM (SELECT DISTINCT method, route, request_id FROM http_events ...) JOIN llm_spans ...` | 6 | **46,891.4** | **7,815.2** | **9,349.2** | **69.7%** |
| 2 | `SELECT users.* FROM users WHERE users.id = ?` *(blocked waiting on DB lock)* | 26 | **18,731.3** | **720.4** | **6,600.9** | **27.8%** |
| 3 | `SELECT method, route, status_code, latency_ms FROM http_events WHERE project_id=? AND timestamp>=?` | 6 | 491.7 | 82.0 | 150.6 | 0.7% |
| 4 | `SELECT timestamp, status_code, latency_ms FROM http_events WHERE project_id=? AND timestamp>=? ORDER BY timestamp` | 7 | 461.4 | 65.9 | 132.7 | 0.7% |
| 5 | `SELECT timestamp, input_tokens, output_tokens, cost FROM llm_spans WHERE project_id=? AND timestamp>=?` | 14 | 433.4 | 31.0 | 69.6 | 0.6% |
| 6 | `UPDATE projects SET last_viewed_at=? WHERE projects.id = ?` | 9 | 304.5 | 33.8 | 157.1 | 0.5% |
| 7 | `SELECT projects.* FROM projects WHERE id=? AND owner_id=?` | 26 | 135.3 | 5.2 | 20.9 | 0.2% |
| 8 | `SELECT count(incidents.id) FROM incidents WHERE project_id=? AND status=?` | 5 | 134.6 | 26.9 | 53.5 | 0.2% |

### 5.2 `EXPLAIN QUERY PLAN` Smoking Guns (`loadtest/results/profile_report.json`)

```text
routes_distinct_llm_join:
  CO-ROUTINE anon
  SEARCH http_events USING INDEX ix_http_events_project_ts (project_id=? AND timestamp>?)
  USE TEMP B-TREE FOR DISTINCT
  SCAN anon
  SEARCH llm_spans USING INDEX ix_llm_spans_project_ts (project_id=? AND timestamp>?)   <-- FULL WINDOW SCAN PER ROW OF anon! (10k x 2.5k = 25M ops!)
  USE TEMP B-TREE FOR GROUP BY

incidents_list_by_status_order:
  SEARCH incidents USING INDEX ix_incidents_project_id (project_id=?)
  USE TEMP B-TREE FOR ORDER BY                                                          <-- Missing composite (project_id, status, last_seen_at DESC)

retention_expired_http_scan:  SCAN http_events                                          <-- FULL TABLE SCAN (missing standalone timestamp index)
retention_expired_llm_scan:   SCAN llm_spans                                            <-- FULL TABLE SCAN (missing standalone timestamp index)
github_poller_active_projects: SCAN projects                                            <-- FULL TABLE SCAN (missing index on last_viewed_at)
```

### 5.3 Python Event-Loop `cProfile` Hotspots (`loadtest/results/cprofile_top.txt`)

- **Lock-Blocked Commits:** `sqlalchemy.orm.session.SessionTransaction.commit` spent **11.16 s** cumulative across just **11 commits** (`1.014 s/commit` average) due to SQLite lock waits & `OperationalError` throws.
- **Top Non-Idle Python CPU Functions (Event Loop Blocking):**
  1. `sqlalchemy/orm/loading.py:216 (chunks)` + `result.py:970 (all)`: **0.225 s** pure Python tuple hydration over tens of thousands of raw rows.
  2. `app/services/metrics_service.py:63 (_bucket_timestamp)`: **0.205 s cumtime** across **82,560 calls** (`fromtimestamp`: 82,591 calls; `datetime.timestamp`: 82,589 calls; `clustering.as_utc`: 83,090 calls; `datetime.replace`: 82,960 calls).
  3. `app/services/metrics_service.py:71 (get_overview_metrics)`: **0.188 s cumtime** + `get_llm_metrics`: **0.105 s** + `builtins.sorted`: **1,104 calls** (`0.026 s`).
  4. `re.Pattern.sub`: **2,494 calls** across just 2 ingest requests due to duplicate stack-trace normalization (`ingest.py:51-59` + `clustering.py:202-208`).

### 5.4 Empirical Data-Volume Scaling Proof (`10k` → `25k` `http_events`)

| Dataset Size (`http_events`) | `GET /metrics/overview` Avg Latency | `GET /metrics/routes` Avg Latency | Growth Factor |
|---|---:|---:|---|
| ~10,000 rows | **94.0 ms** | **8,305.5 ms** | 1.00× baseline |
| ~25,000 rows (2.5×) | **147.5 ms** | **20,356.0 ms** | `overview`: **1.57×** / `routes`: **2.45×** (linear in $N$ × 2,500 LLM spans) |

---

## 6. Bottlenecks Ranked by Impact & Recommended Fixes

### Rank 1 (CRITICAL) — $O(N \times M)$ Nested-Loop `DISTINCT` Subquery Join in `GET /metrics/routes`
- **Evidence:** Single query averaged **7,815 ms** (p95 **9,349 ms**, **69.7%** of all SQL time); 1 VU = **0.1 req/s** (`12,000 ms`), 6 VUs = **783% CPU**; grew from **8.3s → 20.4s** at 25k rows. `EXPLAIN QUERY PLAN` shows `SCAN anon` (10k rows) × `SEARCH llm_spans USING INDEX ix_llm_spans_project_ts` (2.5k rows per outer row).
- **Root Cause (`backend/app/services/metrics_service.py:206-230`):** Putting `SELECT DISTINCT method, route, request_id FROM http_events` as the driving outer subquery forces the planner to iterate all 10k `http_events` rows while probing `llm_spans` by `(project_id, timestamp)` instead of driving from the much smaller `llm_spans` set and probing `http_events` via `ix_http_events_project_request_id` (or pre-aggregating `llm_spans` by `request_id` first).
- **Recommended Fix:**
  1. **Flip the join & pre-aggregate `llm_spans` by `request_id` first** (only spans with `request_id IS NOT NULL`), then join against `http_events` on `(project_id, request_id)` using `ix_http_events_project_request_id` (or store `route` + `method` directly on `llm_spans` at ingest time to eliminate the cross-table join altogether!).
  2. Example SQL rewrite (zero schema change):
     ```sql
     WITH llm_by_req AS (
       SELECT request_id, COUNT(id) AS span_cnt, COALESCE(SUM(estimated_cost_usd), 0) AS total_cost
       FROM llm_spans
       WHERE project_id = :pid AND timestamp >= :since AND request_id IS NOT NULL
       GROUP BY request_id
     ),
     req_route AS (
       SELECT request_id, MIN(method) AS method, MIN(route) AS route
       FROM http_events
       WHERE project_id = :pid AND request_id IN (SELECT request_id FROM llm_by_req)
       GROUP BY request_id
     )
     SELECT r.method, r.route, SUM(l.span_cnt), SUM(l.total_cost)
     FROM llm_by_req l JOIN req_route r ON r.request_id = l.request_id
     GROUP BY r.method, r.route;
     ```
- **Expected Improvement:** Drops `/metrics/routes` SQL join time from **~7,800 ms → <15 ms (~500× faster)**, raises `/metrics/routes` throughput from **0.1–0.4 req/s → 20–40 req/s** (and >150 req/s once Rank 3 is also fixed), and immediately eliminates the 8s read-lock hold that starves mixed traffic.

### Rank 2 (CRITICAL) — Hidden `UPDATE projects.last_viewed_at` Write on `GET /metrics/overview` (+ SQLite Rollback-Journal Mode)
- **Evidence:** `backend/app/api/v1/metrics.py:25-26` ran `UPDATE projects` + `COMMIT` on every `GET /metrics/overview`. Under mixed load, this triggered **22.7%–72.9% HTTP 500 `sqlite3.OperationalError: database is locked`** errors (`uvicorn_uncapped.log`), `1.014 s/commit` in `cProfile`, and `p95 = 6,601 ms` lock stalls on `SELECT users`. `journal_active_pct = 100%` on SQLite.
- **Root Cause:** Mutating a shared `projects` row synchronously inside a high-frequency read endpoint creates database-wide write-lock serialization on SQLite (default `DELETE` journal mode) and hot-row lock contention / MVCC dead tuples on PostgreSQL.
- **Recommended Fix:**
  1. **Throttle & decouple `last_viewed_at` updates:** Track `project_id -> last_flushed_monotonic` in an in-memory dict (or Redis) and only write `UPDATE projects SET last_viewed_at = now` at most **once every 5 minutes** per project (the GitHub poller only checks a 30-minute window anyway!), executed in a FastAPI `BackgroundTask` after returning the HTTP response.
  2. **For SQLite dev/test/staging (`core/database.py`):** Enable `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=15000;` on connect so readers never block writers and writers never block readers.
- **Expected Improvement:** Eliminates **100% of `GET /metrics/overview` lock errors** (500 rate drops from **11.9%–72.9% → 0%**), removes a DB write + `COMMIT` RTT on 99.9% of dashboard reads, and improves `overview` latency by ~20–35%.

### Rank 3 (HIGH) — Unbounded Raw Row Fetching + Pure-Python Bucketing & 4× Redundant Sorting in `metrics_service.py`
- **Evidence:** `GET /metrics/overview` flatlined at **12.2–13.6 req/s** (`86–102%` single-core CPU) and slowed from `94 ms -> 147.5 ms` as rows grew 10k → 25k. `cProfile` logged **82,560 calls** to `_bucket_timestamp()` (`0.205 s`), **0.225 s** in SQLAlchemy row hydration, and **1,104 calls** to `sorted()`. `GET /metrics/llm` degraded from `35.9 -> 14.3 req/s` under concurrency because it scans `llm_spans` twice.
- **Root Cause (`backend/app/services/metrics_service.py:46-60, 78-168, 194-267, 381-408`):** Pulling every raw row in the window into Python RAM and sorting each latency list twice (`p50`, then `p95`) blocks the single asyncio event loop with $O(N \log N)$ CPU work per request. Zero result caching exists.
- **Recommended Fix:**
  1. **Push aggregation into SQL:** On PostgreSQL, compute counts, 4xx/5xx totals, `date_trunc` / `date_bin` time buckets, and exact `percentile_cont(ARRAY[0.5, 0.95]) WITHIN GROUP (ORDER BY latency_ms)` directly in 1 SQL query per table (returning ≤48 bucket rows instead of 10,000–200,000 raw rows!). On SQLite fallback, sort each list **once** (`compute_percentiles(vals, (50, 95))`) and use integer epoch math without `datetime.fromtimestamp()` per row.
  2. **Add short-TTL response caching (10–15s)** keyed by `(project_id, endpoint, window)` (in-memory LRU/TTL or Redis) so concurrent dashboard viewers and 3-way page loads don't recompute identical rollups.
  3. **Eliminate the 2nd scan in `get_llm_metrics`** by computing timeseries buckets in SQL `GROUP BY` bucket timestamp.
- **Expected Improvement:** Cuts `overview` & `llm` latency from **94–140 ms → 8–20 ms** (cold) and **<2 ms** (cached), increasing sustainable throughput from **13 req/s → 150–400+ req/s** and keeping latency $O(\text{buckets})$ rather than $O(N \log N)$ as data scales past 100k+ rows.

### Rank 4 (HIGH) — `POST /ingest` Write Serialization: Hot-Row `UPDATE api_keys`, ORM Row-by-Row Inserts & Duplicate Regex Fingerprinting
- **Evidence:** Isolated `POST /ingest` (50+10 batch) flatlined at **35.4–36.5 req/s** from 2 → 25 VUs at only **63–69% CPU**, hitting **2.3% HTTP 500s (`database is locked`)** and **p95 = 2,200–2,400 ms** at 15–25 VUs. `profile_report.json` confirms `UPDATE api_keys SET last_used_at=?` fires on every ingest; `cProfile` recorded **2,494 `re.Pattern.sub` calls** across just 2 ingest requests.
- **Root Cause (`core/deps.py:102`, `api/v1/ingest.py:43-119`, `services/clustering.py:202-208`):**
  1. `api_key.last_used_at = datetime.now(UTC)` acquires a row lock on the single active `api_keys` row and holds it through the entire batch `COMMIT` (serializing concurrent SDK pushes for the same project in PostgreSQL too!).
  2. `db.add(HttpEvent(...))` × 500 + `db.add(LlmSpan(...))` × 500 pays full SQLAlchemy ORM unit-of-work overhead instead of Core bulk `insert()`.
  3. `ingest.py:51-59` computes `extract_error_type` + `compute_incident_fingerprint`, then passes raw tuples to `aggregate_incident_deltas` (`clustering.py:202-208`) which **re-runs all 6 regexes + SHA-256 a second time**.
- **Recommended Fix:**
  1. **Cache validated API key hashes in memory (30–60s TTL, invalidated on revoke)** and debounce `api_keys.last_used_at` updates to once every 60s in a background task (removing the hot-row lock from the ingest transaction!).
  2. **Switch `HttpEvent` and `LlmSpan` inserts to SQLAlchemy Core bulk `await db.execute(insert(HttpEvent), http_dicts)`** (matching what `seed_db.py` already does!).
  3. **Pass pre-computed `(error_type, fingerprint)` into `aggregate_incident_deltas`** to cut stack-trace regex/hash CPU in half.
- **Expected Improvement:** **2×–4× higher ingest throughput** (from ~36 batch req/s → **80–150+ batch req/s**, i.e., **4,000–7,500+ events/s**) and eliminates same-key row-lock serialization on PostgreSQL.

### Rank 5 (MEDIUM-HIGH) — Single Uvicorn Worker + Default DB Pool (`5+10`) + 2 Uncached Auth DB Queries Per Request
- **Evidence:** Even lightweight `GET /incidents` dropped from **226.9 req/s (10 VUs) → 152.2 req/s (30 VUs, p95 420 ms)**; `profile_report.json` showed **52 sequential auth DB queries (`26 × SELECT users` + `26 × SELECT projects`)** across 26 authenticated requests. `Dockerfile:19` and `docker-compose.yml:39` launch 1 Uvicorn worker with SQLAlchemy's default `pool_size=5, max_overflow=10` (15 connections max) + `pool_pre_ping=True`.
- **Root Cause (`backend/Dockerfile:19`, `core/database.py:70,79`, `core/deps.py:42,59`):** 1 Python worker cannot utilize multi-core CPUs for Python code, and 2 sequential auth queries double DB connection hold time on every request.
- **Recommended Fix:**
  1. Combine `get_current_user` + `get_owned_project` into a single `JOIN` query (or cache `(user_id, project_id)` ownership for 30s TTL).
  2. Configure `uvicorn --workers 2`–`4` in production (moving rate limiting to Redis so limits are shared across workers) and explicitly tune `pool_size=15, max_overflow=25, pool_recycle=1800` for PostgreSQL (sized to stay within Supabase/PgBouncer limits).
- **Expected Improvement:** **2×–3× horizontal CPU throughput** across cores and **~50% reduction** in auth DB round-trips.

### Rank 6 (MEDIUM) — Missing Database Indexes on Retention Cleanup, Incident Listing & GitHub Poller
- **Evidence (`EXPLAIN QUERY PLAN` in `profile_report.json:210-222`):**
  - `retention.py` (`WHERE timestamp < cutoff LIMIT 5000`): **`SCAN http_events`** and **`SCAN llm_spans`** (full table scans across all tenants!).
  - `github_poller.py` (`WHERE is_demo = false AND last_viewed_at >= cutoff`): **`SCAN projects`** (full table scan).
  - `incidents.py` (`WHERE project_id = ? AND status = ? ORDER BY last_seen_at DESC`): `USE TEMP B-TREE FOR ORDER BY`.
- **Root Cause (`backend/app/models/telemetry.py`, `models/project.py`):** Existing indexes lead with `project_id` (`(project_id, timestamp)`), which cannot serve cross-project retention queries; `incidents` lacks a composite `(project_id, status, last_seen_at DESC)` index.
- **Recommended Fix (1 Alembic migration):**
  - `CREATE INDEX ix_http_events_timestamp ON http_events (timestamp);`
  - `CREATE INDEX ix_llm_spans_timestamp ON llm_spans (timestamp);`
  - `CREATE INDEX ix_incidents_project_status_last_seen ON incidents (project_id, status, last_seen_at DESC);`
  - `CREATE INDEX ix_projects_active_poll ON projects (is_demo, last_viewed_at) WHERE is_demo = false AND github_repo IS NOT NULL;`
- **Expected Improvement:** Turns hourly retention cleanup from $O(N_{\text{table}})$ full scans (which lock/bloat I/O at millions of rows) into **$O(\log N + 5000)$ index scans (>100× faster at scale)**, and eliminates temp sorts on incident lists.

### Rank 7 (MEDIUM) — Restrictive In-Process Rate Limits (`HTTP 429`) & Bcrypt CPU Saturation
- **Evidence:** Under default `ENABLE_RATE_LIMITING=true`, `POST /ingest` rejected **96.96% (9,572/9,872)** of requests after hitting **300/min (5 req/s)** per API key, and `POST /auth/login` rejected **99.94% (33,479/33,499)** after **20/min (0.33 req/s)** per IP. Uncapped `POST /auth/login` saturated **100% of all 12 logical CPUs (1,219% peak CPU)** at **49.1 req/s** (`bcrypt` cost=12).
- **Root Cause (`core/config.py:70-74`, `core/middleware.py:124-246`):** Rate limiter uses in-process RAM (`dict`), doesn't scale across multi-worker Uvicorn, trusts spoofable `X-Forwarded-For`, and its 5 req/s `/ingest` cap is too tight for multi-replica instrumented services sharing one project API key.
- **Recommended Fix:** Move sliding-window/token-bucket rate limiting to Redis (for multi-worker consistency), raise default `RATE_LIMIT_INGEST_PER_MINUTE` to `1,800–3,000` (30–50 req/s) or rate-limit by **event volume** rather than request count, and only trust `X-Forwarded-For` from configured reverse-proxy CIDRs.
- **Expected Improvement:** Prevents legitimate high-traffic SDK services from silently dropping telemetry to `429`s while keeping brute-force protection intact across multiple workers.

### Rank 8 (MEDIUM — Production Pool Hazard) — Long-Held DB Sessions & N+1 Deletes in `/diagnostics/*`, `demo_seeder.py`, and `github_poller.py`
- **Evidence (Static Audit — `rag_engine.py:169-376`, `embeddings.py:212-319`, `github_poller.py:200-274`):**
  - `run_rag_diagnosis()` runs `overview` + `routes` + loads **all** `knowledge_embeddings` + executes N+1 `DELETE`s + runs ONNX CPU inference + awaits `litellm.acompletion(..., timeout=60.0)` — all inside a single `Depends(get_db)` session scope. On PostgreSQL's default `5+10=15` pool, **15 slow concurrent LLM diagnostic calls can exhaust every DB connection**.
  - `github_poller.py` fetches up to 10 commit diffs **sequentially** and calls `index_commit()` one-by-one inside a transaction.
- **Root Cause:** Holding a request-scoped `AsyncSession` open across external HTTP calls and CPU-bound ONNX inference.
- **Recommended Fix:** Close/commit the DB session *before* calling `litellm.acompletion()` (use explicit short-lived `async with AsyncSessionLocal()` blocks for Stage 1 & Stage 2), replace N+1 embedding deletes with a single `DELETE WHERE (source_type, source_id) IN (...)`, and parallelize GitHub diff fetches with `asyncio.gather()` + a bounded semaphore (e.g., 5).
- **Expected Improvement:** Eliminates DB pool exhaustion during slow LLM responses and cuts GitHub sync wall time by ~4×–6×.

---

## 7. Prioritized Fix Order ("What to Fix First")

| Priority | Action | Effort | Impact |
|---:|---|---|---|
| **P0 (Do Today)** | **Rewrite `get_route_metrics` LLM join** (pre-aggregate `llm_spans` by `request_id` or denormalize `route` onto `llm_spans`) | Small (1 function) | **500× speedup** on `/metrics/routes` (8,000ms → <15ms); stops the 8s lock cascade immediately |
| **P0 (Do Today)** | **Throttle/background `last_viewed_at` writes** on `GET /metrics/overview` + enable SQLite WAL mode for local/test | Small (~15 lines) | **Drops mixed-load 500 error rate from 12–73% → 0%**; removes hot-row write contention on Postgres |
| **P1 (This Sprint)** | **Push metrics rollups & percentiles to SQL + add 10–15s TTL cache** in `metrics_service.py` | Medium | **10×–30× throughput** on `/metrics/overview` & `/metrics/llm` (13 → 150–400+ req/s); fixes $O(N \log N)$ growth |
| **P1 (This Sprint)** | **Optimize `POST /ingest`** (Core bulk `insert()`, cache API keys & debounce `last_used_at`, remove duplicate regex fingerprinting) | Small–Medium | **2×–4× ingest throughput** (36 → 80–150+ batch req/s); removes `api_keys` hot-row lock |
| **P2 (Before Scale)** | **Add missing Alembic indexes** (`timestamp` on telemetry tables, `(project_id, status, last_seen_at)` on incidents, `last_viewed_at` on projects) + release DB session before LiteLLM calls + multi-worker Uvicorn with Redis rate limiter | Medium | Protects retention job at >1M rows, prevents DB pool exhaustion on `/diagnostics/*`, unlocks multi-core scaling |
