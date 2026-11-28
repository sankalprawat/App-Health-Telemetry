"""Local FastEmbed ONNX embeddings, 256-token safe chunking, and pgvector retrieval."""

import asyncio
import logging
import math
import threading
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import delete, select, text as sql_text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.models.embedding import KnowledgeEmbedding
from app.models.git_commit import GitCommit
from app.models.telemetry import Incident
from app.schemas.metrics import RouteMetricItem

logger = logging.getLogger(__name__)

_EMBEDDER_LOCK = threading.Lock()
_EMBEDDER_INSTANCE: Any = None
_ITERATIVE_SCAN_SUPPORTED: bool | None = None


@dataclass
class RetrievedChunk:
    """Ranked semantic search match from knowledge_embeddings."""

    source_type: str
    source_id: uuid.UUID
    score: float
    content_text: str
    metadata: dict[str, Any] | None


def chunk_text(
    text: str,
    *,
    max_words: int = 150,
    overlap_words: int = 24,
    max_chars: int = 900,
) -> list[str]:
    """Split text into overlapping chunks safely within all-MiniLM-L6-v2's 256-token limit."""
    cleaned = " ".join(text.split())
    if not cleaned:
        return []

    # Pre-split any oversized single token (> max_chars) so no characters are silently dropped.
    words: list[str] = []
    for token in cleaned.split(" "):
        if len(token) <= max_chars:
            words.append(token)
        else:
            for start in range(0, len(token), max_chars):
                words.append(token[start : start + max_chars])

    if len(words) <= max_words and len(" ".join(words)) <= max_chars:
        return [" ".join(words)]

    chunks: list[str] = []
    idx = 0
    while idx < len(words):
        window_words = words[idx : idx + max_words]
        chunk = " ".join(window_words)
        while len(chunk) > max_chars and len(window_words) > 1:
            window_words = window_words[:-1]
            chunk = " ".join(window_words)
        chunks.append(chunk)
        if idx + len(window_words) >= len(words):
            break
        effective_overlap = min(overlap_words, len(window_words) // 2)
        idx += max(1, len(window_words) - effective_overlap)

    return chunks


def _get_embedder() -> Any:
    global _EMBEDDER_INSTANCE
    if _EMBEDDER_INSTANCE is None:
        with _EMBEDDER_LOCK:
            if _EMBEDDER_INSTANCE is None:
                from fastembed import TextEmbedding

                settings = get_settings()
                _EMBEDDER_INSTANCE = TextEmbedding(model_name=settings.EMBEDDING_MODEL_NAME)
    return _EMBEDDER_INSTANCE


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Compute 384-dim normalized embeddings locally on CPU via FastEmbed."""
    if not texts:
        return []
    embedder = _get_embedder()
    vectors = list(embedder.embed(texts))
    return [[float(x) for x in vec] for vec in vectors]


def build_incident_text(incident: Incident) -> str:
    """Format a high-signal incident summary (never raw log lines)."""
    trace_excerpt = (incident.sample_stack_trace or "").strip()[:800]
    return (
        f"Incident [{incident.status}] {incident.error_type} on route {incident.route}. "
        f"Title: {incident.title}. Occurrences: {incident.occurrence_count}. "
        f"Stack excerpt: {trace_excerpt}"
    ).strip()


def build_commit_text(commit: GitCommit) -> str:
    """Format a commit message + lazy diff summary for semantic indexing."""
    diff = (commit.diff_summary or "").strip()[:1200]
    return (
        f"Commit {commit.commit_sha[:7]} on {commit.branch} by {commit.author_name}: "
        f"{commit.message}. Files/Diff: {diff}"
    ).strip()


def build_route_anomaly_text(route_item: RouteMetricItem, window: str) -> str:
    """Format an anomalous route rollup summary for semantic indexing."""
    return (
        f"Route anomaly ({window}): {route_item.method} {route_item.route} — "
        f"{route_item.request_count} requests, {route_item.error_rate_pct}% errors "
        f"({route_item.error_count} failed), p50={route_item.p50_latency_ms}ms, "
        f"p95={route_item.p95_latency_ms}ms, LLM spans={route_item.llm_span_count}, "
        f"LLM cost=${route_item.llm_cost_usd:.4f}."
    )


async def upsert_embeddings(
    db: AsyncSession,
    *,
    project_id: uuid.UUID,
    source_type: str,
    source_id: uuid.UUID,
    text: str,
    metadata: dict[str, Any] | None = None,
) -> int:
    """Chunk text, compute 384-dim embeddings, and replace rows for (project_id, source_type, source_id)."""
    chunks = chunk_text(text)
    if not chunks:
        return 0

    vectors = await asyncio.to_thread(lambda: embed_texts(chunks))

    await db.execute(
        delete(KnowledgeEmbedding).where(
            KnowledgeEmbedding.project_id == project_id,
            KnowledgeEmbedding.source_type == source_type,
            KnowledgeEmbedding.source_id == source_id,
        )
    )

    for idx, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True)):
        db.add(
            KnowledgeEmbedding(
                project_id=project_id,
                source_type=source_type,
                source_id=source_id,
                chunk_index=idx,
                content_text=chunk,
                embedding=vector,
                metadata_json=metadata,
            )
        )
    return len(chunks)


async def index_incident(db: AsyncSession, incident: Incident) -> int:
    """Index a clustered incident summary into knowledge_embeddings."""
    return await upsert_embeddings(
        db,
        project_id=incident.project_id,
        source_type="incident",
        source_id=incident.id,
        text=build_incident_text(incident),
        metadata={
            "route": incident.route,
            "error_type": incident.error_type,
            "status": incident.status,
            "occurrence_count": incident.occurrence_count,
        },
    )


async def index_commit(db: AsyncSession, commit: GitCommit) -> int:
    """Index a Git commit and its diff summary into knowledge_embeddings."""
    return await upsert_embeddings(
        db,
        project_id=commit.project_id,
        source_type="commit",
        source_id=commit.id,
        text=build_commit_text(commit),
        metadata={
            "commit_sha": commit.commit_sha,
            "branch": commit.branch,
            "author_name": commit.author_name,
        },
    )


async def ensure_project_knowledge_indexed(
    db: AsyncSession,
    *,
    project_id: uuid.UUID,
    window: str,
    routes: list[RouteMetricItem],
    incidents: list[Incident],
    commits: list[GitCommit],
) -> None:
    """Ensure high-signal incidents, commits, and changed route anomalies have embeddings."""
    existing_rows = (
        await db.execute(
            select(
                KnowledgeEmbedding.source_type,
                KnowledgeEmbedding.source_id,
                KnowledgeEmbedding.chunk_index,
                KnowledgeEmbedding.content_text,
            ).where(KnowledgeEmbedding.project_id == project_id)
        )
    ).all()

    existing_keys: set[tuple[str, uuid.UUID]] = set()
    existing_anomaly_chunks: dict[uuid.UUID, dict[int, str]] = {}
    for src_type, src_id, chunk_idx, content_text in existing_rows:
        existing_keys.add((src_type, src_id))
        if src_type == "route_anomaly":
            existing_anomaly_chunks.setdefault(src_id, {})[chunk_idx] = content_text

    pending: list[tuple[str, uuid.UUID, list[str], dict[str, Any] | None]] = []

    for incident in incidents[:15]:
        if ("incident", incident.id) not in existing_keys:
            chunks = chunk_text(build_incident_text(incident))
            if chunks:
                pending.append(
                    (
                        "incident",
                        incident.id,
                        chunks,
                        {
                            "route": incident.route,
                            "error_type": incident.error_type,
                            "status": incident.status,
                            "occurrence_count": incident.occurrence_count,
                        },
                    )
                )

    for commit in commits[:15]:
        if ("commit", commit.id) not in existing_keys:
            chunks = chunk_text(build_commit_text(commit))
            if chunks:
                pending.append(
                    (
                        "commit",
                        commit.id,
                        chunks,
                        {
                            "commit_sha": commit.commit_sha,
                            "branch": commit.branch,
                            "author_name": commit.author_name,
                        },
                    )
                )

    for route_item in routes:
        if route_item.error_rate_pct > 0 or route_item.p95_latency_ms >= 500:
            anomaly_id = uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"{project_id}:{route_item.method}:{route_item.route}",
            )
            chunks = chunk_text(build_route_anomaly_text(route_item, window))
            if not chunks:
                continue
            prev = existing_anomaly_chunks.get(anomaly_id)
            if prev is not None and len(prev) == len(chunks) and all(
                prev.get(idx) == text for idx, text in enumerate(chunks)
            ):
                continue
            pending.append(
                (
                    "route_anomaly",
                    anomaly_id,
                    chunks,
                    {"method": route_item.method, "route": route_item.route},
                )
            )

    if not pending:
        return

    flat_chunks = [c for _, _, chunks, _ in pending for c in chunks]
    vectors = await asyncio.to_thread(lambda: embed_texts(flat_chunks))

    cursor = 0
    for src_type, src_id, chunks, metadata in pending:
        await db.execute(
            delete(KnowledgeEmbedding).where(
                KnowledgeEmbedding.project_id == project_id,
                KnowledgeEmbedding.source_type == src_type,
                KnowledgeEmbedding.source_id == src_id,
            )
        )
        for idx, chunk in enumerate(chunks):
            db.add(
                KnowledgeEmbedding(
                    project_id=project_id,
                    source_type=src_type,
                    source_id=src_id,
                    chunk_index=idx,
                    content_text=chunk,
                    embedding=vectors[cursor],
                    metadata_json=metadata,
                )
            )
            cursor += 1

    await db.commit()


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=False))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


async def search_knowledge(
    db: AsyncSession,
    *,
    project_id: uuid.UUID,
    query_text: str,
    top_k: int = 6,
) -> list[RetrievedChunk]:
    """Retrieve top-k relevant incident, commit, or anomaly chunks isolated by project_id."""
    query_vectors = await asyncio.to_thread(lambda: embed_texts([query_text]))
    if not query_vectors:
        return []
    query_vec = query_vectors[0]

    bind = db.get_bind()
    dialect_name = bind.dialect.name if bind is not None else "sqlite"

    if dialect_name == "postgresql":
        global _ITERATIVE_SCAN_SUPPORTED
        if _ITERATIVE_SCAN_SUPPORTED is not False:
            try:
                async with db.begin_nested():
                    await db.execute(
                        sql_text("SET LOCAL hnsw.iterative_scan = relaxed_order")
                    )
                _ITERATIVE_SCAN_SUPPORTED = True
            except Exception:
                _ITERATIVE_SCAN_SUPPORTED = False
                logger.info(
                    "pgvector hnsw.iterative_scan not supported on this Postgres instance; "
                    "continuing with default HNSW scan."
                )

        distance_expr = KnowledgeEmbedding.embedding.cosine_distance(query_vec)
        rows = (
            await db.execute(
                select(KnowledgeEmbedding, (1.0 - distance_expr).label("score"))
                .where(KnowledgeEmbedding.project_id == project_id)
                .order_by(distance_expr.asc())
                .limit(top_k)
            )
        ).all()
        return [
            RetrievedChunk(
                source_type=row[0].source_type,
                source_id=row[0].source_id,
                score=round(float(row[1]), 4),
                content_text=row[0].content_text,
                metadata=row[0].metadata_json,
            )
            for row in rows
        ]

    # SQLite / in-memory fallback
    all_rows = (
        await db.execute(
            select(KnowledgeEmbedding).where(
                KnowledgeEmbedding.project_id == project_id
            )
        )
    ).scalars().all()

    scored = [
        RetrievedChunk(
            source_type=row.source_type,
            source_id=row.source_id,
            score=round(_cosine_similarity(query_vec, list(row.embedding)), 4),
            content_text=row.content_text,
            metadata=row.metadata_json,
        )
        for row in all_rows
    ]
    scored.sort(key=lambda item: item.score, reverse=True)
    return scored[:top_k]


class EmbeddingQueueWorker:
    """Bounded, deduplicated background queue for off-hot-path incident embeddings.

    Computes FastEmbed ONNX vectors in a worker thread *before* opening a short-lived
    write DB session so burst /ingest traffic never exhausts the SQLAlchemy pool.
    """

    def __init__(self, *, maxsize: int = 500, batch_size: int = 10) -> None:
        self._maxsize = max(1, maxsize)
        self._batch_size = max(1, batch_size)
        self._queue: asyncio.Queue[uuid.UUID] | None = None
        self._pending_ids: set[uuid.UUID] = set()
        self._task: asyncio.Task[None] | None = None
        self._session_factory: async_sessionmaker[AsyncSession] | None = None

    @property
    def pending_count(self) -> int:
        return len(self._pending_ids)

    def start(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        """Start the single background consumer loop during FastAPI lifespan startup."""
        self._session_factory = session_factory
        if self._queue is None:
            self._queue = asyncio.Queue(maxsize=self._maxsize)
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        """Cancel the background consumer cleanly on shutdown."""
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        self._pending_ids.clear()
        self._queue = None

    def enqueue_incidents(self, incident_ids: list[uuid.UUID]) -> int:
        """Non-blockingly enqueue unique incident IDs; drops excess if queue is full."""
        if self._queue is None:
            return 0
        enqueued = 0
        for inc_id in incident_ids:
            if inc_id in self._pending_ids:
                continue
            try:
                self._queue.put_nowait(inc_id)
                self._pending_ids.add(inc_id)
                enqueued += 1
            except asyncio.QueueFull:
                logger.warning(
                    "Embedding queue full (%d); deferring incident %s to on-demand indexing.",
                    self._maxsize,
                    inc_id,
                )
                break
        return enqueued

    async def process_incident_ids(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        incident_ids: list[uuid.UUID],
    ) -> int:
        """Read snapshots, embed off-session via threadpool, then persist in one short transaction."""
        if not incident_ids:
            return 0

        # 1. Short read session to snapshot incidents
        async with session_factory() as read_db:
            incidents = (
                await read_db.execute(
                    select(Incident).where(Incident.id.in_(incident_ids))
                )
            ).scalars().all()

        if not incidents:
            return 0

        # 2. Chunk & compute ONNX embeddings with ZERO DB connection held
        prepared: list[tuple[uuid.UUID, uuid.UUID, list[str], dict[str, Any]]] = []
        flat_chunks: list[str] = []
        for inc in incidents:
            chunks = chunk_text(build_incident_text(inc))
            if not chunks:
                continue
            meta = {
                "route": inc.route,
                "error_type": inc.error_type,
                "status": inc.status,
                "occurrence_count": inc.occurrence_count,
            }
            prepared.append((inc.project_id, inc.id, chunks, meta))
            flat_chunks.extend(chunks)

        if not flat_chunks:
            return 0

        vectors = await asyncio.to_thread(lambda: embed_texts(flat_chunks))

        # 3. Short write session to replace embedding rows
        cursor = 0
        async with session_factory() as write_db:
            for project_id, inc_id, chunks, meta in prepared:
                await write_db.execute(
                    delete(KnowledgeEmbedding).where(
                        KnowledgeEmbedding.project_id == project_id,
                        KnowledgeEmbedding.source_type == "incident",
                        KnowledgeEmbedding.source_id == inc_id,
                    )
                )
                for chunk_idx, chunk in enumerate(chunks):
                    write_db.add(
                        KnowledgeEmbedding(
                            project_id=project_id,
                            source_type="incident",
                            source_id=inc_id,
                            chunk_index=chunk_idx,
                            content_text=chunk,
                            embedding=vectors[cursor],
                            metadata_json=meta,
                        )
                    )
                    cursor += 1
            await write_db.commit()

        return len(prepared)

    async def _run_loop(self) -> None:
        assert self._queue is not None
        while True:
            first_id = await self._queue.get()
            batch = [first_id]
            self._pending_ids.discard(first_id)

            while len(batch) < self._batch_size:
                try:
                    nxt = self._queue.get_nowait()
                    self._pending_ids.discard(nxt)
                    batch.append(nxt)
                except asyncio.QueueEmpty:
                    break

            try:
                if self._session_factory is not None:
                    await self.process_incident_ids(self._session_factory, batch)
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Background incident embedding batch failed.")
            finally:
                for _ in batch:
                    self._queue.task_done()


embedding_worker = EmbeddingQueueWorker()
