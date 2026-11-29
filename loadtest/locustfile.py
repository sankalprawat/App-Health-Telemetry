"""Locust load-test suite for AppHealthTele backend endpoints and realistic user flows.

Select a specific user class on the CLI, e.g.:
  locust -f loadtest/locustfile.py --headless -u 10 -r 5 -t 20s HealthUser
  locust -f loadtest/locustfile.py --headless -u 10 -r 5 -t 30s MixedWorkloadUser
"""

from __future__ import annotations

import json
import random
import uuid
from datetime import UTC, datetime
from pathlib import Path

from locust import FastHttpUser, LoadTestShape, between, constant, task

CTX_PATH = Path(__file__).resolve().parent / "test_context.json"


def _load_ctx() -> dict:
    return json.loads(CTX_PATH.read_text(encoding="utf-8"))


def _make_ingest_batch(http_n: int = 50, llm_n: int = 10) -> dict:
    """Build a realistic SDK batch (50 HTTP events [10% errors with stack traces] + 10 LLM spans)."""
    now_iso = datetime.now(UTC).isoformat()
    routes = [
        ("GET", "/api/products", 40.0),
        ("POST", "/api/checkout", 120.0),
        ("POST", "/api/chat", 340.0),
        ("GET", "/api/orders", 70.0),
    ]
    http_events = []
    llm_req_ids = []
    for i in range(http_n):
        method, route, base_lat = routes[i % len(routes)]
        req_id = f"lt-{uuid.uuid4().hex[:16]}"
        ev: dict = {
            "request_id": req_id,
            "method": method,
            "route": route,
            "status_code": 200,
            "latency_ms": round(base_lat + random.uniform(1.0, 80.0), 2),
            "timestamp": now_iso,
        }
        if i % 10 == 0:  # 10% errors -> exercises double regex fingerprinting & ON CONFLICT upsert
            ev["status_code"] = 503
            ev["error_message"] = "ServiceUnavailableError: Postgres connection pool exhausted"
            ev["stack_trace"] = (
                "Traceback (most recent call last):\n"
                f'  File "app/routes/checkout.py", line {40 + (i % 7)}, in create_order\n'
                f"    conn = await pool.acquire(addr=0x7f{i:06x}, req={uuid.uuid4()})\n"
                '  File "app/core/db.py", line 88, in acquire\n'
                '    raise ServiceUnavailableError("Postgres connection pool exhausted")\n'
                "ServiceUnavailableError: Postgres connection pool exhausted"
            )
        http_events.append(ev)
        if route == "/api/chat":
            llm_req_ids.append(req_id)

    llm_spans = []
    for j in range(llm_n):
        llm_spans.append(
            {
                "request_id": llm_req_ids[j % len(llm_req_ids)] if llm_req_ids else None,
                "span_id": uuid.uuid4().hex[:24],
                "gen_ai.provider.name": "openai",
                "gen_ai.request.model": "gpt-4o-mini",
                "gen_ai.usage.input_tokens": random.randint(250, 900),
                "gen_ai.usage.output_tokens": random.randint(80, 320),
                "gen_ai.client.operation.duration": round(random.uniform(0.18, 0.75), 3),
                "status": "ok",
                "timestamp": now_iso,
            }
        )

    return {"http_events": http_events, "llm_spans": llm_spans}


class _BasePerfUser(FastHttpUser):
    abstract = True
    connection_timeout = 10.0
    network_timeout = 30.0

    def on_start(self) -> None:
        self.ctx = _load_ctx()
        self.project_id = self.ctx["project_id"]
        self.jwt_headers = {"Authorization": f"Bearer {self.ctx['jwt_token']}"}
        self.ingest_headers = {
            "X-API-Key": self.ctx["api_key"],
            "Content-Type": "application/json",
        }


class HealthUser(_BasePerfUser):
    wait_time = constant(0)

    @task
    def health(self) -> None:
        self.client.get("/api/v1/health", name="GET /health")


class OverviewUser(_BasePerfUser):
    wait_time = constant(0)

    @task
    def overview(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/metrics/overview?window=24h",
            headers=self.jwt_headers,
            name="GET /metrics/overview",
        )


class RoutesUser(_BasePerfUser):
    wait_time = constant(0)

    @task
    def routes(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/metrics/routes?window=24h",
            headers=self.jwt_headers,
            name="GET /metrics/routes",
        )


class LlmMetricsUser(_BasePerfUser):
    wait_time = constant(0)

    @task
    def llm_metrics(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/metrics/llm?window=24h",
            headers=self.jwt_headers,
            name="GET /metrics/llm",
        )


class IncidentsUser(_BasePerfUser):
    wait_time = constant(0)

    @task(3)
    def list_incidents(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/incidents",
            headers=self.jwt_headers,
            name="GET /incidents",
        )

    @task(1)
    def incident_detail(self) -> None:
        inc_id = self.ctx["sample_incident_id"]
        self.client.get(
            f"/api/v1/projects/{self.project_id}/incidents/{inc_id}",
            headers=self.jwt_headers,
            name="GET /incidents/:id",
        )


class IngestUser(_BasePerfUser):
    wait_time = constant(0)

    @task
    def ingest_batch(self) -> None:
        payload = _make_ingest_batch(http_n=50, llm_n=10)
        self.client.post(
            "/api/v1/ingest",
            json=payload,
            headers=self.ingest_headers,
            name="POST /ingest (50+10)",
        )


class AuthLoginUser(_BasePerfUser):
    wait_time = constant(0)

    @task
    def login(self) -> None:
        self.client.post(
            "/api/v1/auth/login",
            json={"email": self.ctx["email"], "password": self.ctx["password"]},
            name="POST /auth/login",
        )


class MixedWorkloadUser(_BasePerfUser):
    """Realistic mix: 40% overview, 20% routes, 15% llm, 15% incidents, 10% ingest."""

    wait_time = between(0.05, 0.2)

    @task(40)
    def overview(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/metrics/overview?window=24h",
            headers=self.jwt_headers,
            name="GET /metrics/overview",
        )

    @task(20)
    def routes(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/metrics/routes?window=24h",
            headers=self.jwt_headers,
            name="GET /metrics/routes",
        )

    @task(15)
    def llm_metrics(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/metrics/llm?window=24h",
            headers=self.jwt_headers,
            name="GET /metrics/llm",
        )

    @task(15)
    def incidents(self) -> None:
        self.client.get(
            f"/api/v1/projects/{self.project_id}/incidents",
            headers=self.jwt_headers,
            name="GET /incidents",
        )

    @task(10)
    def ingest(self) -> None:
        payload = _make_ingest_batch(http_n=50, llm_n=10)
        self.client.post(
            "/api/v1/ingest",
            json=payload,
            headers=self.ingest_headers,
            name="POST /ingest (50+10)",
        )
