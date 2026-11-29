"""Thread-safe, bounded-memory, non-blocking push telemetry client."""

import json
import threading
import urllib.request
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any


def _resolve_ingest_url(endpoint: str) -> str:
    base = endpoint.rstrip("/")
    if base.endswith("/api/v1/ingest"):
        return base
    return f"{base}/api/v1/ingest"


def _utc_iso() -> str:
    return datetime.now(UTC).isoformat()


class TelemetryClient:
    """Buffers HTTP and OTel GenAI LLM telemetry in RAM and flushes in the background."""

    def __init__(
        self,
        api_key: str,
        endpoint: str = "http://localhost:8100",
        *,
        batch_size: int = 50,
        flush_interval_s: float = 5.0,
        max_queue_size: int = 1000,
        timeout_s: float = 2.5,
        auto_start: bool = True,
        transport: Callable[[dict[str, Any]], None] | None = None,
    ) -> None:
        self.api_key = api_key
        self.ingest_url = _resolve_ingest_url(endpoint)
        self.batch_size = min(500, max(1, batch_size))
        self.flush_interval_s = flush_interval_s
        self.max_queue_size = max(1, max_queue_size)
        self.timeout_s = max(0.1, timeout_s)
        self._transport = transport

        self._lock = threading.Lock()
        self._http_queue: deque[dict[str, Any]] = deque()
        self._llm_queue: deque[dict[str, Any]] = deque()
        self._dropped_count = 0

        self._stop_event = threading.Event()
        self._flush_signal = threading.Event()
        self._worker: threading.Thread | None = None

        if auto_start and flush_interval_s > 0:
            self._worker = threading.Thread(
                target=self._run_loop, name="apphealthtele-flusher", daemon=True
            )
            self._worker.start()

    @property
    def queue_length(self) -> int:
        """Current total number of buffered HTTP events and LLM spans."""
        with self._lock:
            return len(self._http_queue) + len(self._llm_queue)

    @property
    def dropped_count(self) -> int:
        """Number of oldest items dropped due to hitting max_queue_size."""
        with self._lock:
            return self._dropped_count

    def _enforce_cap_locked(self) -> None:
        while (len(self._http_queue) + len(self._llm_queue)) >= self.max_queue_size:
            if len(self._http_queue) >= len(self._llm_queue) and self._http_queue:
                self._http_queue.popleft()
            elif self._llm_queue:
                self._llm_queue.popleft()
            else:
                break
            self._dropped_count += 1

    def record_http_event(
        self,
        *,
        request_id: str,
        method: str,
        route: str,
        status_code: int,
        latency_ms: float,
        error_message: str | None = None,
        stack_trace: str | None = None,
        timestamp: str | None = None,
    ) -> None:
        """Enqueue an HTTP event in RAM without blocking the caller."""
        try:
            event: dict[str, Any] = {
                "request_id": str(request_id).strip()[:64],
                "method": str(method).strip().upper()[:10] or "GET",
                "route": str(route).strip()[:255] or "/",
                "status_code": int(status_code),
                "latency_ms": max(0.0, float(latency_ms)),
                "timestamp": timestamp or _utc_iso(),
            }
            if error_message is not None:
                event["error_message"] = str(error_message)[:4000]
            if stack_trace is not None:
                event["stack_trace"] = str(stack_trace)[:16000]

            should_signal = False
            with self._lock:
                self._enforce_cap_locked()
                self._http_queue.append(event)
                if (len(self._http_queue) + len(self._llm_queue)) >= self.batch_size:
                    should_signal = True
            if should_signal:
                self._flush_signal.set()
        except Exception:
            pass

    def record_llm_span(
        self,
        *,
        span_id: str,
        provider: str,
        model: str,
        input_tokens: int,
        output_tokens: int,
        duration_s: float,
        request_id: str | None = None,
        status: str = "ok",
        error_message: str | None = None,
        timestamp: str | None = None,
    ) -> None:
        """Enqueue an OTel GenAI LLM span in RAM without blocking the caller."""
        try:
            span: dict[str, Any] = {
                "span_id": str(span_id).strip()[:64],
                "gen_ai.provider.name": str(provider).strip()[:80],
                "gen_ai.request.model": str(model).strip()[:120],
                "gen_ai.usage.input_tokens": max(0, int(input_tokens)),
                "gen_ai.usage.output_tokens": max(0, int(output_tokens)),
                "gen_ai.client.operation.duration": max(0.0, float(duration_s)),
                "status": "error" if status == "error" else "ok",
                "timestamp": timestamp or _utc_iso(),
            }
            if request_id is not None:
                span["request_id"] = str(request_id).strip()[:64]
            if error_message is not None:
                span["error_message"] = str(error_message)[:4000]

            should_signal = False
            with self._lock:
                self._enforce_cap_locked()
                self._llm_queue.append(span)
                if (len(self._http_queue) + len(self._llm_queue)) >= self.batch_size:
                    should_signal = True
            if should_signal:
                self._flush_signal.set()
        except Exception:
            pass

    def _drain_batch(self) -> dict[str, list[dict[str, Any]]] | None:
        with self._lock:
            if not self._http_queue and not self._llm_queue:
                return None

            http_batch: list[dict[str, Any]] = []
            llm_batch: list[dict[str, Any]] = []

            while self._http_queue and len(http_batch) < self.batch_size:
                http_batch.append(self._http_queue.popleft())
            remaining = self.batch_size - len(http_batch)
            while self._llm_queue and remaining > 0:
                llm_batch.append(self._llm_queue.popleft())
                remaining -= 1

            return {"http_events": http_batch, "llm_spans": llm_batch}

    def _send_batch(self, payload: dict[str, list[dict[str, Any]]]) -> None:
        if self._transport is not None:
            self._transport(payload)
            return

        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            self.ingest_url,
            data=body,
            headers={
                "Content-Type": "application/json",
                "X-API-Key": self.api_key,
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout_s) as resp:
            resp.read()

    def flush(self) -> None:
        """Drain queued telemetry batches and silently ignore any transport errors."""
        try:
            while True:
                batch = self._drain_batch()
                if batch is None:
                    break
                self._send_batch(batch)
        except Exception:
            pass

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            triggered = self._flush_signal.wait(timeout=self.flush_interval_s)
            if triggered:
                self._flush_signal.clear()
            self.flush()

    def shutdown(self) -> None:
        """Stop background flusher and perform a final best-effort flush."""
        self._stop_event.set()
        self._flush_signal.set()
        if self._worker is not None and self._worker.is_alive():
            self._worker.join(timeout=self.timeout_s + 0.5)
        self.flush()
