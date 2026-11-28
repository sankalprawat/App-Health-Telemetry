"""Tests for the zero-dependency Python push telemetry SDK."""

import asyncio
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.schemas.ingest import IngestBatchRequest
from apphealthtele_sdk import AppHealthMiddleware, TelemetryClient, trace_llm_call


def test_python_sdk_queue_cap_and_silent_failure() -> None:
    sent: list[dict[str, Any]] = []

    def failing_transport(_payload: dict[str, Any]) -> None:
        raise ConnectionError("collector unreachable")

    failing_client = TelemetryClient(
        api_key="aht_live_py",
        batch_size=10,
        max_queue_size=3,
        flush_interval_s=0,
        auto_start=False,
        transport=failing_transport,
    )

    for i in range(5):
        failing_client.record_http_event(
            request_id=f"req-{i}",
            method="GET",
            route="/items",
            status_code=200,
            latency_ms=float(i),
        )

    assert failing_client.queue_length == 3
    assert failing_client.dropped_count == 2
    # Flush must never raise even when transport fails
    failing_client.flush()
    failing_client.shutdown()

    ok_client = TelemetryClient(
        api_key="aht_live_py",
        batch_size=2,
        flush_interval_s=0,
        auto_start=False,
        transport=lambda payload: sent.append(payload),
    )
    ok_client.record_http_event(
        request_id="r1", method="POST", route="/chat", status_code=200, latency_ms=10.5
    )
    ok_client.record_llm_span(
        span_id="s1",
        provider="anthropic",
        model="claude-3-5-sonnet",
        input_tokens=100,
        output_tokens=50,
        duration_s=0.42,
        request_id="r1",
    )
    ok_client.flush()
    assert len(sent) == 1
    parsed = IngestBatchRequest.model_validate(sent[0])
    assert len(parsed.http_events) == 1
    assert len(parsed.llm_spans) == 1
    assert parsed.llm_spans[0].request_id == "r1"


@pytest.mark.asyncio
async def test_fastapi_middleware_correlates_llm_and_captures_tracebacks() -> None:
    sent: list[dict[str, Any]] = []
    client = TelemetryClient(
        api_key="aht_live_fastapi",
        batch_size=50,
        flush_interval_s=0,
        auto_start=False,
        transport=lambda payload: sent.append(payload),
    )

    host_app = FastAPI()
    host_app.add_middleware(AppHealthMiddleware, client=client)

    @host_app.get("/items/{item_id}")
    async def read_item(item_id: int) -> dict[str, int]:
        with trace_llm_call(client, provider="openai", model="gpt-4o-mini") as span:
            span.record_response({"usage": {"prompt_tokens": 80, "completion_tokens": 20}})
        return {"item_id": item_id}

    @host_app.get("/boom")
    async def boom() -> None:
        raise RuntimeError("Downstream vector store failed")

    transport = ASGITransport(app=host_app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://hostapp") as http:
        ok_resp = await http.get("/items/42", headers={"X-Request-ID": "trace-42"})
        assert ok_resp.status_code == 200

        err_resp = await http.get("/boom", headers={"X-Request-ID": "trace-boom"})
        assert err_resp.status_code == 500

    client.flush()
    assert len(sent) == 1
    batch = IngestBatchRequest.model_validate(sent[0])
    assert len(batch.http_events) == 2
    assert len(batch.llm_spans) == 1

    ok_event = next(e for e in batch.http_events if e.request_id == "trace-42")
    assert ok_event.route == "/items/{item_id}"
    assert ok_event.status_code == 200

    span = batch.llm_spans[0]
    assert span.request_id == "trace-42"
    assert span.gen_ai_provider_name == "openai"
    assert span.gen_ai_usage_input_tokens == 80
    assert span.gen_ai_usage_output_tokens == 20

    boom_event = next(e for e in batch.http_events if e.request_id == "trace-boom")
    assert boom_event.status_code == 500
    assert "RuntimeError: Downstream vector store failed" in (boom_event.error_message or "")
    assert "Traceback" in (boom_event.stack_trace or "")


@pytest.mark.asyncio
async def test_python_sdk_truncation_batch_clamp_cancelled_error_and_malformed_usage() -> None:
    sent: list[dict[str, Any]] = []
    client = TelemetryClient(
        api_key="aht_live_limits",
        batch_size=9999,
        flush_interval_s=0,
        auto_start=False,
        transport=lambda payload: sent.append(payload),
    )
    assert client.batch_size == 500

    # Oversized strings must be truncated to match backend IngestBatchRequest limits
    client.record_http_event(
        request_id="r" * 120,
        method="POST",
        route="/" + ("x" * 400),
        status_code=500,
        latency_ms=10.0,
        error_message="e" * 5000,
        stack_trace="s" * 20000,
    )
    # Malformed usage passed to record_response must not raise or mark span as error
    with trace_llm_call(client, provider="p" * 120, model="m" * 200, request_id="r" * 120) as span:
        span.record_response({"usage": {"prompt_tokens": "not-an-int", "completion_tokens": -5}})

    client.flush()
    assert len(sent) == 1
    parsed = IngestBatchRequest.model_validate(sent[0])
    assert len(parsed.http_events[0].request_id) == 64
    assert len(parsed.http_events[0].route) == 255
    assert len(parsed.http_events[0].error_message or "") == 4000
    assert len(parsed.http_events[0].stack_trace or "") == 16000
    assert parsed.llm_spans[0].status == "ok"
    assert parsed.llm_spans[0].gen_ai_usage_input_tokens == 0
    assert parsed.llm_spans[0].gen_ai_usage_output_tokens == 0

    # CancelledError (client disconnect) must propagate WITHOUT logging a synthetic 500
    sent.clear()

    async def cancelling_asgi(_scope: Any, _receive: Any, _send: Any) -> None:
        raise asyncio.CancelledError()

    mw = AppHealthMiddleware(cancelling_asgi, client=client)
    with pytest.raises(asyncio.CancelledError):
        await mw({"type": "http", "method": "GET", "path": "/abort", "headers": []}, None, None)

    client.flush()
    assert sent == []
