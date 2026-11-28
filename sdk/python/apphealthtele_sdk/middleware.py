"""Pure ASGI middleware for FastAPI / Starlette HTTP telemetry & request_id correlation."""

import time
import traceback
import uuid
from typing import Any

from apphealthtele_sdk.client import TelemetryClient
from apphealthtele_sdk.context import reset_current_request_id, set_current_request_id


def _extract_request_id(scope: dict[str, Any]) -> str:
    for raw_name, raw_val in scope.get("headers", []):
        if raw_name.lower() == b"x-request-id":
            decoded = raw_val.decode("utf-8", errors="ignore").strip()[:64]
            if decoded:
                return decoded
    return uuid.uuid4().hex


class AppHealthMiddleware:
    """Non-blocking ASGI middleware recording HTTP events and setting request_id."""

    def __init__(self, app: Any, *, client: TelemetryClient) -> None:
        self.app = app
        self.client = client

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        request_id = _extract_request_id(scope)
        token = set_current_request_id(request_id)
        start = time.perf_counter()
        status_code: int | None = None
        error_message: str | None = None
        stack_trace: str | None = None

        async def send_wrapper(message: dict[str, Any]) -> None:
            nonlocal status_code
            if message.get("type") == "http.response.start":
                status_code = int(message.get("status", 200))
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception as exc:
            status_code = 500
            error_message = f"{type(exc).__name__}: {exc}"
            stack_trace = traceback.format_exc()
            raise
        finally:
            try:
                if status_code is not None:
                    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
                    route_obj = scope.get("route")
                    route_path = getattr(route_obj, "path", None) or scope.get("path", "/")
                    method = str(scope.get("method", "GET")).upper()
                    self.client.record_http_event(
                        request_id=request_id,
                        method=method,
                        route=str(route_path),
                        status_code=status_code,
                        latency_ms=elapsed_ms,
                        error_message=error_message,
                        stack_trace=stack_trace,
                    )
            finally:
                reset_current_request_id(token)
