"""OpenTelemetry GenAI LLM span instrumentation linked to parent HTTP request_id."""

import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from apphealthtele_sdk.client import TelemetryClient
from apphealthtele_sdk.context import get_current_request_id


def _safe_non_negative_int(value: Any) -> int:
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


class LlmTraceSpan:
    """Mutable handle passed out by trace_llm_call to record token usage."""

    def __init__(self) -> None:
        self.input_tokens = 0
        self.output_tokens = 0

    def set_usage(self, *, input_tokens: int = 0, output_tokens: int = 0) -> None:
        """Explicitly set input and output token counts."""
        self.input_tokens = _safe_non_negative_int(input_tokens)
        self.output_tokens = _safe_non_negative_int(output_tokens)

    def record_response(self, response: Any) -> None:
        """Best-effort extraction of token counts from OpenAI/Anthropic/Gemini/dict responses."""
        if response is None:
            return
        try:
            if isinstance(response, dict):
                usage = response.get("usage")
                if isinstance(usage, dict):
                    self.set_usage(
                        input_tokens=usage.get("prompt_tokens")
                        or usage.get("input_tokens")
                        or 0,
                        output_tokens=usage.get("completion_tokens")
                        or usage.get("output_tokens")
                        or 0,
                    )
                    return
                gem_usage = response.get("usage_metadata") or response.get("usageMetadata")
                if isinstance(gem_usage, dict):
                    self.set_usage(
                        input_tokens=gem_usage.get("prompt_token_count")
                        or gem_usage.get("promptTokenCount")
                        or 0,
                        output_tokens=gem_usage.get("candidates_token_count")
                        or gem_usage.get("candidatesTokenCount")
                        or 0,
                    )
                return

            usage_obj = getattr(response, "usage", None)
            if usage_obj is not None:
                self.set_usage(
                    input_tokens=getattr(usage_obj, "prompt_tokens", None)
                    or getattr(usage_obj, "input_tokens", 0)
                    or 0,
                    output_tokens=getattr(usage_obj, "completion_tokens", None)
                    or getattr(usage_obj, "output_tokens", 0)
                    or 0,
                )
                return

            gem_obj = getattr(response, "usage_metadata", None)
            if gem_obj is not None:
                self.set_usage(
                    input_tokens=getattr(gem_obj, "prompt_token_count", 0) or 0,
                    output_tokens=getattr(gem_obj, "candidates_token_count", 0) or 0,
                )
        except Exception:
            # Telemetry extraction must never disrupt the host application.
            pass


@contextmanager
def trace_llm_call(
    client: TelemetryClient,
    *,
    provider: str,
    model: str,
    request_id: str | None = None,
) -> Iterator[LlmTraceSpan]:
    """Context manager recording an OTel GenAI span linked to the active request_id."""
    span = LlmTraceSpan()
    span_id = uuid.uuid4().hex
    resolved_request_id = request_id if request_id is not None else get_current_request_id()
    start = time.perf_counter()
    status = "ok"
    error_message: str | None = None

    try:
        yield span
    except Exception as exc:
        status = "error"
        error_message = f"{type(exc).__name__}: {exc}"
        raise
    finally:
        duration_s = round(time.perf_counter() - start, 4)
        client.record_llm_span(
            span_id=span_id,
            provider=provider,
            model=model,
            input_tokens=span.input_tokens,
            output_tokens=span.output_tokens,
            duration_s=duration_s,
            request_id=resolved_request_id,
            status=status,
            error_message=error_message,
        )
