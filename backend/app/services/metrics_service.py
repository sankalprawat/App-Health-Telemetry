"""Deterministic SQL + scalar-projection observability metrics service (100% AI-free)."""

import math
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.telemetry import HttpEvent, Incident, LlmSpan
from app.schemas.metrics import (
    LlmMetricsResponse,
    LlmModelBreakdown,
    LlmSpanRead,
    LlmTimeSeriesPoint,
    OverviewMetricsResponse,
    RouteMetricItem,
    TimeSeriesPoint,
)
from app.services.clustering import as_utc

# window -> (lookback timedelta, bucket width in minutes)
_WINDOW_CONFIG: dict[str, tuple[timedelta, int]] = {
    "1h": (timedelta(hours=1), 5),
    "6h": (timedelta(hours=6), 15),
    "24h": (timedelta(hours=24), 60),
    "7d": (timedelta(days=7), 360),
    "30d": (timedelta(days=30), 1440),
}


def parse_window(window: str) -> tuple[datetime, int]:
    """Resolve a supported window string into (start_utc, bucket_minutes)."""
    cfg = _WINDOW_CONFIG.get(window)
    if cfg is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported window '{window}'. Expected one of: {', '.join(_WINDOW_CONFIG)}.",
        )
    lookback, bucket_minutes = cfg
    return datetime.now(UTC) - lookback, bucket_minutes


def compute_percentile(values: list[float], p: float) -> float:
    """Compute linear-interpolated percentile (matching PostgreSQL percentile_cont)."""
    if not values:
        return 0.0
    ordered = sorted(values)
    if len(ordered) == 1:
        return round(float(ordered[0]), 2)
    rank = (len(ordered) - 1) * (p / 100.0)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return round(float(ordered[low]), 2)
    fraction = rank - low
    interpolated = ordered[low] + (ordered[high] - ordered[low]) * fraction
    return round(float(interpolated), 2)


def _bucket_timestamp(ts: datetime, bucket_minutes: int) -> datetime:
    utc_ts = as_utc(ts)
    bucket_seconds = bucket_minutes * 60
    epoch_seconds = int(utc_ts.timestamp())
    floored = (epoch_seconds // bucket_seconds) * bucket_seconds
    return datetime.fromtimestamp(floored, tz=UTC)


async def get_overview_metrics(
    db: AsyncSession, project_id: uuid.UUID, window: str
) -> OverviewMetricsResponse:
    """Compute project KPI rollups and time-series buckets using minimal scalar projections."""
    since, bucket_minutes = parse_window(window)

    # Fetch only lightweight scalar columns (never 16KB stack_trace / 4KB error_message)
    http_scalars = (
        await db.execute(
            select(HttpEvent.timestamp, HttpEvent.status_code, HttpEvent.latency_ms)
            .where(HttpEvent.project_id == project_id, HttpEvent.timestamp >= since)
            .order_by(HttpEvent.timestamp.asc())
        )
    ).all()

    llm_scalars = (
        await db.execute(
            select(
                LlmSpan.timestamp,
                LlmSpan.gen_ai_usage_input_tokens,
                LlmSpan.gen_ai_usage_output_tokens,
                LlmSpan.estimated_cost_usd,
            )
            .where(LlmSpan.project_id == project_id, LlmSpan.timestamp >= since)
            .order_by(LlmSpan.timestamp.asc())
        )
    ).all()

    open_incidents_count = (
        await db.execute(
            select(func.count(Incident.id)).where(
                Incident.project_id == project_id, Incident.status == "open"
            )
        )
    ).scalar_one()

    total_requests = len(http_scalars)
    error_4xx = 0
    error_5xx = 0
    latencies: list[float] = []

    bucket_req_count: dict[datetime, int] = defaultdict(int)
    bucket_4xx: dict[datetime, int] = defaultdict(int)
    bucket_5xx: dict[datetime, int] = defaultdict(int)
    bucket_latencies: dict[datetime, list[float]] = defaultdict(list)

    for ts, status_code, latency_ms in http_scalars:
        lat = float(latency_ms)
        latencies.append(lat)
        b_ts = _bucket_timestamp(ts, bucket_minutes)
        bucket_req_count[b_ts] += 1
        bucket_latencies[b_ts].append(lat)
        if 400 <= status_code < 500:
            error_4xx += 1
            bucket_4xx[b_ts] += 1
        elif status_code >= 500:
            error_5xx += 1
            bucket_5xx[b_ts] += 1

    error_rate_pct = (
        round(((error_4xx + error_5xx) / total_requests) * 100.0, 2)
        if total_requests > 0
        else 0.0
    )
    p50 = compute_percentile(latencies, 50.0)
    p95 = compute_percentile(latencies, 95.0)

    total_input = 0
    total_output = 0
    total_cost_sum = 0.0
    bucket_llm_tokens: dict[datetime, int] = defaultdict(int)
    bucket_llm_cost: dict[datetime, float] = defaultdict(float)

    for ts, in_tok, out_tok, est_cost in llm_scalars:
        in_i = int(in_tok)
        out_i = int(out_tok)
        cost_f = float(est_cost)
        total_input += in_i
        total_output += out_i
        total_cost_sum += cost_f
        b_ts = _bucket_timestamp(ts, bucket_minutes)
        bucket_llm_tokens[b_ts] += in_i + out_i
        bucket_llm_cost[b_ts] += cost_f

    all_buckets = sorted(set(bucket_req_count.keys()) | set(bucket_llm_tokens.keys()))
    timeseries = [
        TimeSeriesPoint(
            timestamp=bucket_ts,
            request_count=bucket_req_count.get(bucket_ts, 0),
            error_4xx_count=bucket_4xx.get(bucket_ts, 0),
            error_5xx_count=bucket_5xx.get(bucket_ts, 0),
            p50_latency_ms=compute_percentile(bucket_latencies.get(bucket_ts, []), 50.0),
            p95_latency_ms=compute_percentile(bucket_latencies.get(bucket_ts, []), 95.0),
            llm_tokens=bucket_llm_tokens.get(bucket_ts, 0),
            llm_cost_usd=round(bucket_llm_cost.get(bucket_ts, 0.0), 6),
        )
        for bucket_ts in all_buckets
    ]

    return OverviewMetricsResponse(
        window=window,
        total_requests=total_requests,
        error_4xx_count=error_4xx,
        error_5xx_count=error_5xx,
        error_rate_pct=error_rate_pct,
        p50_latency_ms=p50,
        p95_latency_ms=p95,
        open_incidents_count=int(open_incidents_count),
        total_llm_spans=len(llm_scalars),
        total_input_tokens=total_input,
        total_output_tokens=total_output,
        total_llm_cost_usd=round(total_cost_sum, 6),
        timeseries=timeseries,
    )


async def get_route_metrics(
    db: AsyncSession, project_id: uuid.UUID, window: str
) -> list[RouteMetricItem]:
    """Compute per-route traffic, latency, error rates, and SQL-joined LLM cost."""
    since, _ = parse_window(window)

    # Scalar projection for per-route counts & percentiles (no Text/ORM overhead)
    http_scalars = (
        await db.execute(
            select(
                HttpEvent.method,
                HttpEvent.route,
                HttpEvent.status_code,
                HttpEvent.latency_ms,
            ).where(HttpEvent.project_id == project_id, HttpEvent.timestamp >= since)
        )
    ).all()

    # Correlated LLM spans rolled up in SQL via distinct (method, route, request_id)
    distinct_req_routes = (
        select(HttpEvent.method, HttpEvent.route, HttpEvent.request_id)
        .where(HttpEvent.project_id == project_id, HttpEvent.timestamp >= since)
        .distinct()
        .subquery()
    )
    llm_by_route_rows = (
        await db.execute(
            select(
                distinct_req_routes.c.method,
                distinct_req_routes.c.route,
                func.count(LlmSpan.id),
                func.coalesce(func.sum(LlmSpan.estimated_cost_usd), 0),
            )
            .join(
                LlmSpan,
                and_(
                    LlmSpan.project_id == project_id,
                    LlmSpan.timestamp >= since,
                    LlmSpan.request_id == distinct_req_routes.c.request_id,
                ),
            )
            .group_by(distinct_req_routes.c.method, distinct_req_routes.c.route)
        )
    ).all()
    llm_by_route: dict[tuple[str, str], tuple[int, float]] = {
        (method, route): (int(cnt), round(float(cost), 6))
        for method, route, cnt, cost in llm_by_route_rows
    }

    route_counts: dict[tuple[str, str], int] = defaultdict(int)
    route_errors: dict[tuple[str, str], int] = defaultdict(int)
    route_latencies: dict[tuple[str, str], list[float]] = defaultdict(list)

    for method, route, status_code, latency_ms in http_scalars:
        key = (method, route)
        route_counts[key] += 1
        if status_code >= 400:
            route_errors[key] += 1
        route_latencies[key].append(float(latency_ms))

    items: list[RouteMetricItem] = []
    for (method, route), req_count in route_counts.items():
        err_count = route_errors.get((method, route), 0)
        latencies = route_latencies[(method, route)]
        span_count, llm_cost = llm_by_route.get((method, route), (0, 0.0))

        items.append(
            RouteMetricItem(
                route=route,
                method=method,
                request_count=req_count,
                error_count=err_count,
                error_rate_pct=round((err_count / req_count) * 100.0, 2)
                if req_count
                else 0.0,
                p50_latency_ms=compute_percentile(latencies, 50.0),
                p95_latency_ms=compute_percentile(latencies, 95.0),
                llm_span_count=span_count,
                llm_cost_usd=llm_cost,
            )
        )

    items.sort(key=lambda item: (-item.request_count, item.route))
    return items


async def get_llm_metrics(
    db: AsyncSession, project_id: uuid.UUID, window: str
) -> LlmMetricsResponse:
    """Compute LLM usage by provider/model in SQL, build LLM timeseries, and fetch top 50 spans."""
    since, bucket_minutes = parse_window(window)

    # 1. SQL GROUP BY rollup for model breakdown & global totals
    grouped_rows = (
        await db.execute(
            select(
                LlmSpan.gen_ai_provider_name,
                LlmSpan.gen_ai_request_model,
                func.count(LlmSpan.id),
                func.coalesce(
                    func.sum(case((LlmSpan.status != "ok", 1), else_=0)), 0
                ),
                func.coalesce(func.sum(LlmSpan.gen_ai_usage_input_tokens), 0),
                func.coalesce(func.sum(LlmSpan.gen_ai_usage_output_tokens), 0),
                func.coalesce(func.sum(LlmSpan.estimated_cost_usd), 0),
                func.coalesce(func.avg(LlmSpan.gen_ai_client_operation_duration), 0.0),
            )
            .where(LlmSpan.project_id == project_id, LlmSpan.timestamp >= since)
            .group_by(LlmSpan.gen_ai_provider_name, LlmSpan.gen_ai_request_model)
        )
    ).all()

    breakdowns: list[LlmModelBreakdown] = []
    total_spans = 0
    total_input = 0
    total_output = 0
    total_cost_sum = 0.0

    for (
        provider,
        model,
        span_count,
        error_count,
        in_tok,
        out_tok,
        cost,
        avg_dur,
    ) in grouped_rows:
        c_int = int(span_count)
        in_int = int(in_tok)
        out_int = int(out_tok)
        cost_f = float(cost)
        total_spans += c_int
        total_input += in_int
        total_output += out_int
        total_cost_sum += cost_f
        breakdowns.append(
            LlmModelBreakdown(
                provider=provider,
                model=model,
                span_count=c_int,
                error_count=int(error_count),
                input_tokens=in_int,
                output_tokens=out_int,
                total_cost_usd=round(cost_f, 6),
                avg_duration_s=round(float(avg_dur), 4),
            )
        )
    breakdowns.sort(key=lambda b: (-b.total_cost_usd, -b.span_count))

    # 2. Fetch ONLY top 50 recent spans and scope HttpEvent route lookup strictly to <=50 IDs
    recent_span_rows = (
        await db.execute(
            select(LlmSpan)
            .where(LlmSpan.project_id == project_id, LlmSpan.timestamp >= since)
            .order_by(LlmSpan.timestamp.desc())
            .limit(50)
        )
    ).scalars().all()

    recent_request_ids = {s.request_id for s in recent_span_rows if s.request_id}
    route_map: dict[str, str] = {}
    if recent_request_ids:
        http_pairs = (
            await db.execute(
                select(HttpEvent.request_id, HttpEvent.route).where(
                    HttpEvent.project_id == project_id,
                    HttpEvent.request_id.in_(recent_request_ids),
                )
            )
        ).all()
        for req_id, route in http_pairs:
            route_map[req_id] = route

    recent = [
        LlmSpanRead(
            id=s.id,
            request_id=s.request_id,
            route=route_map.get(s.request_id) if s.request_id else None,
            span_id=s.span_id,
            gen_ai_provider_name=s.gen_ai_provider_name,
            gen_ai_request_model=s.gen_ai_request_model,
            gen_ai_usage_input_tokens=s.gen_ai_usage_input_tokens,
            gen_ai_usage_output_tokens=s.gen_ai_usage_output_tokens,
            gen_ai_client_operation_duration=s.gen_ai_client_operation_duration,
            estimated_cost_usd=float(s.estimated_cost_usd),
            status=s.status,
            error_message=s.error_message,
            timestamp=as_utc(s.timestamp),
        )
        for s in recent_span_rows
    ]

    # 3. Lightweight scalar projection for LLM token/cost timeseries buckets
    ts_scalars = (
        await db.execute(
            select(
                LlmSpan.timestamp,
                LlmSpan.gen_ai_usage_input_tokens,
                LlmSpan.gen_ai_usage_output_tokens,
                LlmSpan.estimated_cost_usd,
            )
            .where(LlmSpan.project_id == project_id, LlmSpan.timestamp >= since)
            .order_by(LlmSpan.timestamp.asc())
        )
    ).all()

    bucket_tokens: dict[datetime, int] = defaultdict(int)
    bucket_cost: dict[datetime, float] = defaultdict(float)
    for ts, in_tok, out_tok, est_cost in ts_scalars:
        b_ts = _bucket_timestamp(ts, bucket_minutes)
        bucket_tokens[b_ts] += int(in_tok) + int(out_tok)
        bucket_cost[b_ts] += float(est_cost)

    timeseries = [
        LlmTimeSeriesPoint(
            timestamp=b_ts,
            llm_tokens=bucket_tokens[b_ts],
            llm_cost_usd=round(bucket_cost[b_ts], 6),
        )
        for b_ts in sorted(bucket_tokens.keys())
    ]

    return LlmMetricsResponse(
        window=window,
        total_spans=total_spans,
        total_input_tokens=total_input,
        total_output_tokens=total_output,
        total_cost_usd=round(total_cost_sum, 6),
        by_model=breakdowns,
        recent_spans=recent,
        timeseries=timeseries,
    )
