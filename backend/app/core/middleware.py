"""Pure-ASGI request body size limiting and sliding-window rate limiting middlewares."""

import hashlib
import json
import time
from collections import deque
from typing import Any

from app.core.config import get_settings


async def _send_json_error(
    send: Any,
    *,
    status_code: int,
    detail: str,
    extra_headers: list[tuple[bytes, bytes]] | None = None,
) -> None:
    body = json.dumps({"detail": detail}).encode("utf-8")
    headers: list[tuple[bytes, bytes]] = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body)).encode("ascii")),
    ]
    if extra_headers:
        headers.extend(extra_headers)
    await send(
        {
            "type": "http.response.start",
            "status": status_code,
            "headers": headers,
        }
    )
    await send({"type": "http.response.body", "body": body, "more_body": False})


class MaxBodySizeMiddleware:
    """Enforce hard byte limits on both Content-Length and chunked streamed request bodies."""

    def __init__(self, app: Any) -> None:
        self.app = app

    def _limit_for_path(self, path: str) -> int:
        settings = get_settings()
        ingest_path = f"{settings.API_V1_PREFIX.rstrip('/')}/ingest"
        if path == ingest_path or path.startswith(f"{ingest_path}/"):
            return settings.MAX_INGEST_BODY_BYTES
        return settings.MAX_DEFAULT_BODY_BYTES

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        method = str(scope.get("method", "GET")).upper()
        if method in ("GET", "HEAD", "OPTIONS"):
            await self.app(scope, receive, send)
            return

        limit = self._limit_for_path(str(scope.get("path", "")))

        # Fast-path Content-Length check
        for raw_name, raw_val in scope.get("headers", []):
            if raw_name.lower() == b"content-length":
                try:
                    declared = int(raw_val.decode("ascii").strip())
                except ValueError:
                    declared = -1
                if declared > limit:
                    await _send_json_error(
                        send,
                        status_code=413,
                        detail=f"Request payload exceeds maximum allowed size ({limit} bytes).",
                    )
                    return

        # Stream-count actual bytes so Transfer-Encoding: chunked cannot bypass Content-Length
        chunks: list[bytes] = []
        total_bytes = 0
        disconnected = False

        while True:
            message = await receive()
            msg_type = message.get("type")
            if msg_type == "http.disconnect":
                disconnected = True
                break
            if msg_type != "http.request":
                continue

            chunk = message.get("body", b"") or b""
            total_bytes += len(chunk)
            if total_bytes > limit:
                await _send_json_error(
                    send,
                    status_code=413,
                    detail=f"Request payload exceeds maximum allowed size ({limit} bytes).",
                )
                return

            if chunk:
                chunks.append(chunk)
            if not message.get("more_body", False):
                break

        buffered = b"".join(chunks)
        body_sent = False

        async def replay_receive() -> dict[str, Any]:
            nonlocal body_sent
            if not body_sent:
                body_sent = True
                if disconnected and not buffered:
                    return {"type": "http.disconnect"}
                return {
                    "type": "http.request",
                    "body": buffered,
                    "more_body": False,
                }
            return await receive()

        await self.app(scope, replay_receive, send)


class SlidingWindowRateLimiter:
    """Bounded-memory in-process sliding-window rate limiter."""

    def __init__(self, *, max_keys: int = 10_000) -> None:
        self._max_keys = max_keys
        self._buckets: dict[str, deque[float]] = {}

    def reset(self) -> None:
        """Clear all tracked rate-limit buckets (used by tests)."""
        self._buckets.clear()

    def allow(self, key: str, *, limit: int, window_seconds: float = 60.0) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds) for key within the sliding window."""
        now = time.monotonic()
        cutoff = now - window_seconds

        if key not in self._buckets and len(self._buckets) >= self._max_keys:
            # Evict stale keys first; if still full, drop oldest key.
            stale = [k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff]
            for k in stale:
                self._buckets.pop(k, None)
            if len(self._buckets) >= self._max_keys:
                self._buckets.pop(next(iter(self._buckets)), None)

        bucket = self._buckets.setdefault(key, deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
            return False, retry_after

        bucket.append(now)
        return True, 0


rate_limiter = SlidingWindowRateLimiter()


def _extract_client_ip(scope: dict[str, Any]) -> str:
    for raw_name, raw_val in scope.get("headers", []):
        if raw_name.lower() == b"x-forwarded-for":
            first = raw_val.decode("utf-8", errors="ignore").split(",")[0].strip()
            if first:
                return first
    client = scope.get("client")
    if client and len(client) >= 1 and client[0]:
        return str(client[0])
    return "unknown"


def _extract_ingest_identity(scope: dict[str, Any]) -> str:
    for raw_name, raw_val in scope.get("headers", []):
        lower = raw_name.lower()
        if lower == b"x-api-key":
            val = raw_val.decode("utf-8", errors="ignore").strip()
            if val:
                return hashlib.sha256(val.encode("utf-8")).hexdigest()[:16]
        if lower == b"authorization":
            val = raw_val.decode("utf-8", errors="ignore").strip()
            if val.lower().startswith("bearer ") and len(val) > 7:
                return hashlib.sha256(val[7:].strip().encode("utf-8")).hexdigest()[:16]
    return _extract_client_ip(scope)


class RateLimitMiddleware:
    """Rate-limit /auth/*, /ingest, and /diagnostics/* endpoints."""

    def __init__(self, app: Any, *, limiter: SlidingWindowRateLimiter | None = None) -> None:
        self.app = app
        self.limiter = limiter or rate_limiter

    def _rule_for_request(self, scope: dict[str, Any]) -> tuple[str, int] | None:
        settings = get_settings()
        if not settings.ENABLE_RATE_LIMITING:
            return None

        method = str(scope.get("method", "GET")).upper()
        if method == "OPTIONS":
            return None

        path = str(scope.get("path", ""))
        prefix = settings.API_V1_PREFIX.rstrip("/")

        if path.startswith(f"{prefix}/auth/"):
            return (
                f"auth:{_extract_client_ip(scope)}",
                settings.RATE_LIMIT_AUTH_PER_MINUTE,
            )

        if path == f"{prefix}/ingest" or path.startswith(f"{prefix}/ingest/"):
            return (
                f"ingest:{_extract_ingest_identity(scope)}",
                settings.RATE_LIMIT_INGEST_PER_MINUTE,
            )

        if "/diagnostics/" in path and path.startswith(f"{prefix}/projects/"):
            return (
                f"diag:{_extract_client_ip(scope)}",
                settings.RATE_LIMIT_DIAGNOSTICS_PER_MINUTE,
            )

        return None

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        rule = self._rule_for_request(scope)
        if rule is not None:
            bucket_key, limit = rule
            allowed, retry_after = self.limiter.allow(bucket_key, limit=limit)
            if not allowed:
                await _send_json_error(
                    send,
                    status_code=429,
                    detail="Too many requests. Please slow down and try again shortly.",
                    extra_headers=[(b"retry-after", str(retry_after).encode("ascii"))],
                )
                return

        await self.app(scope, receive, send)
