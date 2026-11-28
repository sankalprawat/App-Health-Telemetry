"""Deterministic stack-trace normalization, incident clustering, and LLM cost estimation."""

import hashlib
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.telemetry import Incident

_HEX_ADDR_RE = re.compile(r"0x[0-9a-fA-F]+")
_UUID_RE = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)
_LINE_WORD_RE = re.compile(r"\bline\s+\d+\b", re.IGNORECASE)
_LINE_COL_RE = re.compile(r":\d+(?::\d+)?\b")
_NUM_RE = re.compile(r"\b\d+\b")
_WS_RE = re.compile(r"\s+")
_EXC_CLASS_RE = re.compile(r"\b([A-Za-z_][A-Za-z0-9_]*(?:Error|Exception|Fault|Timeout))\b")

# Pricing in USD per 1,000,000 tokens: (input_per_1m, output_per_1m)
_MODEL_PRICING_PER_1M: list[tuple[str, Decimal, Decimal]] = [
    ("gpt-4o-mini", Decimal("0.15"), Decimal("0.60")),
    ("gpt-4o", Decimal("2.50"), Decimal("10.00")),
    ("gpt-4.1-mini", Decimal("0.40"), Decimal("1.60")),
    ("gpt-4.1-nano", Decimal("0.10"), Decimal("0.40")),
    ("gpt-4.1", Decimal("2.00"), Decimal("8.00")),
    ("o3-mini", Decimal("1.10"), Decimal("4.40")),
    ("claude-3-5-haiku", Decimal("0.80"), Decimal("4.00")),
    ("claude-3-5-sonnet", Decimal("3.00"), Decimal("15.00")),
    ("claude-3-7-sonnet", Decimal("3.00"), Decimal("15.00")),
    ("claude-sonnet-4", Decimal("3.00"), Decimal("15.00")),
    ("claude-opus-4", Decimal("15.00"), Decimal("75.00")),
    ("gemini-2.5-flash", Decimal("0.15"), Decimal("0.60")),
    ("gemini-2.5-pro", Decimal("1.25"), Decimal("10.00")),
    ("gemini-2.0-flash", Decimal("0.10"), Decimal("0.40")),
    ("gemini-1.5-flash", Decimal("0.075"), Decimal("0.30")),
    ("gemini-1.5-pro", Decimal("1.25"), Decimal("5.00")),
]

_ONE_MILLION = Decimal("1000000")


def as_utc(dt: datetime | None) -> datetime:
    """Normalize a datetime (or None) to timezone-aware UTC."""
    if dt is None:
        return datetime.now(UTC)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def normalize_stack_trace(stack_trace: str) -> str:
    """Strip volatile line numbers, hex addresses, UUIDs, and numbers for clustering."""
    normalized = _HEX_ADDR_RE.sub("0xADDR", stack_trace)
    normalized = _UUID_RE.sub("<UUID>", normalized)
    normalized = _LINE_WORD_RE.sub("line <N>", normalized)
    normalized = _LINE_COL_RE.sub(":<N>", normalized)
    normalized = _NUM_RE.sub("<N>", normalized)
    normalized = _WS_RE.sub(" ", normalized).strip()
    return normalized[:2000]


def extract_error_type(
    error_message: str | None, stack_trace: str | None, status_code: int
) -> str:
    """Extract exception class name from stack trace or error message, else HTTP_<code >."""
    for source in (stack_trace, error_message):
        if source:
            match = _EXC_CLASS_RE.search(source)
            if match:
                return match.group(1)[:120]
    return f"HTTP_{status_code}"


def compute_incident_fingerprint(
    route: str,
    error_type: str,
    stack_trace: str | None,
    error_message: str | None,
) -> str:
    """Generate a deterministic SHA-256 fingerprint for deduplicating incidents."""
    basis = (
        normalize_stack_trace(stack_trace)
        if stack_trace and stack_trace.strip()
        else normalize_stack_trace(error_message or "")
    )
    raw = f"{route.strip()}|{error_type.strip()}|{basis}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def should_cluster_incident(
    status_code: int, error_message: str | None, stack_trace: str | None
) -> bool:
    """Return True for server errors or any event carrying an error/stack trace."""
    return status_code >= 500 or bool(stack_trace and stack_trace.strip()) or bool(
        error_message and error_message.strip()
    )


def _build_incident_title(
    error_type: str, route: str, error_message: str | None
) -> str:
    if error_message and error_message.strip():
        first_line = error_message.strip().splitlines()[0]
        title = f"{error_type} on {route}: {first_line}"
    else:
        title = f"{error_type} on {route}"
    return title[:255]


async def upsert_incident_for_event(
    db: AsyncSession,
    project_id: uuid.UUID,
    route: str,
    status_code: int,
    error_message: str | None,
    stack_trace: str | None,
    occurred_at: datetime,
    batch_cache: dict[str, Incident],
) -> Incident:
    """Find or create a deduplicated Incident for a failing HTTP event."""
    error_type = extract_error_type(error_message, stack_trace, status_code)
    fingerprint = compute_incident_fingerprint(
        route=route,
        error_type=error_type,
        stack_trace=stack_trace,
        error_message=error_message,
    )

    incident = batch_cache.get(fingerprint)
    if incident is None:
        result = await db.execute(
            select(Incident).where(
                Incident.project_id == project_id,
                Incident.fingerprint == fingerprint,
            )
        )
        incident = result.scalar_one_or_none()
        if incident is not None:
            batch_cache[fingerprint] = incident

    occurred_utc = as_utc(occurred_at)

    if incident is None:
        incident = Incident(
            project_id=project_id,
            fingerprint=fingerprint,
            title=_build_incident_title(error_type, route, error_message),
            error_type=error_type,
            route=route[:255],
            sample_stack_trace=stack_trace,
            status="open",
            occurrence_count=1,
            first_seen_at=occurred_utc,
            last_seen_at=occurred_utc,
        )
        db.add(incident)
        await db.flush()
        batch_cache[fingerprint] = incident
        return incident

    incident.occurrence_count += 1
    if occurred_utc > as_utc(incident.last_seen_at):
        incident.last_seen_at = occurred_utc
    if occurred_utc < as_utc(incident.first_seen_at):
        incident.first_seen_at = occurred_utc
    if stack_trace and not incident.sample_stack_trace:
        incident.sample_stack_trace = stack_trace
    if incident.status == "resolved":
        incident.status = "open"

    return incident


@dataclass
class AggregatedIncidentDelta:
    """Pre-aggregated batch delta for a single deduplicated incident fingerprint."""

    fingerprint: str
    title: str
    error_type: str
    route: str
    sample_stack_trace: str | None
    occurrence_count: int
    first_seen_at: datetime
    last_seen_at: datetime


def aggregate_incident_deltas(
    events: list[tuple[str, int, str | None, str | None, datetime]],
) -> list[AggregatedIncidentDelta]:
    """Group failing events by fingerprint and sort deterministically to prevent lock deadlocks."""
    grouped: dict[str, AggregatedIncidentDelta] = {}
    for route, status_code, error_message, stack_trace, occurred_at in events:
        error_type = extract_error_type(error_message, stack_trace, status_code)
        fingerprint = compute_incident_fingerprint(
            route=route,
            error_type=error_type,
            stack_trace=stack_trace,
            error_message=error_message,
        )
        occurred_utc = as_utc(occurred_at)
        existing = grouped.get(fingerprint)
        if existing is None:
            grouped[fingerprint] = AggregatedIncidentDelta(
                fingerprint=fingerprint,
                title=_build_incident_title(error_type, route, error_message),
                error_type=error_type,
                route=route[:255],
                sample_stack_trace=stack_trace,
                occurrence_count=1,
                first_seen_at=occurred_utc,
                last_seen_at=occurred_utc,
            )
        else:
            existing.occurrence_count += 1
            if occurred_utc < existing.first_seen_at:
                existing.first_seen_at = occurred_utc
            if occurred_utc > existing.last_seen_at:
                existing.last_seen_at = occurred_utc
            if stack_trace and not existing.sample_stack_trace:
                existing.sample_stack_trace = stack_trace

    return [grouped[fp] for fp in sorted(grouped.keys())]


async def upsert_incidents_for_batch(
    db: AsyncSession,
    project_id: uuid.UUID,
    deltas: list[AggregatedIncidentDelta],
) -> dict[str, uuid.UUID]:
    """Atomically upsert sorted incident deltas via ON CONFLICT DO UPDATE; return fingerprint -> id."""
    if not deltas:
        return {}

    sorted_deltas = sorted(deltas, key=lambda d: d.fingerprint)
    rows = [
        {
            "id": uuid.uuid4(),
            "project_id": project_id,
            "fingerprint": d.fingerprint,
            "title": d.title,
            "error_type": d.error_type,
            "route": d.route,
            "sample_stack_trace": d.sample_stack_trace,
            "status": "open",
            "occurrence_count": d.occurrence_count,
            "first_seen_at": d.first_seen_at,
            "last_seen_at": d.last_seen_at,
        }
        for d in sorted_deltas
    ]

    bind = db.get_bind()
    dialect_name = bind.dialect.name if bind is not None else "sqlite"

    if dialect_name == "postgresql":
        insert_stmt = pg_insert(Incident).values(rows)
        stmt = insert_stmt.on_conflict_do_update(
            index_elements=["project_id", "fingerprint"],
            set_={
                "occurrence_count": Incident.occurrence_count
                + insert_stmt.excluded.occurrence_count,
                "first_seen_at": func.least(
                    Incident.first_seen_at, insert_stmt.excluded.first_seen_at
                ),
                "last_seen_at": func.greatest(
                    Incident.last_seen_at, insert_stmt.excluded.last_seen_at
                ),
                "sample_stack_trace": func.coalesce(
                    Incident.sample_stack_trace,
                    insert_stmt.excluded.sample_stack_trace,
                ),
                "status": case(
                    (Incident.status == "resolved", "open"),
                    else_=Incident.status,
                ),
            },
        ).returning(Incident.fingerprint, Incident.id)
        result = await db.execute(stmt)
        return {fp: inc_id for fp, inc_id in result.all()}

    # SQLite-compatible atomic ON CONFLICT DO UPDATE (sorted by fingerprint)
    insert_stmt = sqlite_insert(Incident).values(rows)
    stmt = insert_stmt.on_conflict_do_update(
        index_elements=["project_id", "fingerprint"],
        set_={
            "occurrence_count": Incident.occurrence_count
            + insert_stmt.excluded.occurrence_count,
            "first_seen_at": case(
                (
                    insert_stmt.excluded.first_seen_at < Incident.first_seen_at,
                    insert_stmt.excluded.first_seen_at,
                ),
                else_=Incident.first_seen_at,
            ),
            "last_seen_at": case(
                (
                    insert_stmt.excluded.last_seen_at > Incident.last_seen_at,
                    insert_stmt.excluded.last_seen_at,
                ),
                else_=Incident.last_seen_at,
            ),
            "sample_stack_trace": func.coalesce(
                Incident.sample_stack_trace,
                insert_stmt.excluded.sample_stack_trace,
            ),
            "status": case(
                (Incident.status == "resolved", "open"),
                else_=Incident.status,
            ),
        },
    ).returning(Incident.fingerprint, Incident.id)
    result = await db.execute(stmt)
    return {fp: inc_id for fp, inc_id in result.all()}


def estimate_llm_cost_usd(
    provider: str,
    model: str,
    input_tokens: int,
    output_tokens: int,
) -> Decimal:
    """Calculate estimated LLM span cost in USD from model pricing table."""
    del provider  # Model identifier determines token pricing; unknown models return $0
    normalized_model = model.strip().lower()
    if "/" in normalized_model:
        normalized_model = normalized_model.split("/")[-1]

    for prefix, in_rate, out_rate in _MODEL_PRICING_PER_1M:
        if normalized_model == prefix or normalized_model.startswith(prefix):
            cost = (
                Decimal(input_tokens) * in_rate + Decimal(output_tokens) * out_rate
            ) / _ONE_MILLION
            return cost.quantize(Decimal("0.000001"))

    return Decimal("0.000000")
