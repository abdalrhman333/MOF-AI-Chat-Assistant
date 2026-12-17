"""Vector search, scoped to one session's project.

**This module takes a `Session`, never a project code.** That is the whole
point of its signature. `Session` is obtainable only from the gate, so a
function shaped this way *cannot* be called with a project the user was
never granted — the AC09 guarantee extends into retrieval by construction
rather than by everyone remembering to check.

The vectors live in Postgres (`document_chunks`, pgvector) and are read as
the restricted `spm_app` role, so **the database applies the project filter
itself** through row-level security (`SOLUTION_ARCHITECTURE.md` §4.2). A
query that forgot its filter would return nothing, not another project's
text. The query below filters too, so two independent mechanisms would have
to fail for a passage from another project to appear here.

**No LLM.** This module retrieves and ranks; `answer.py` decides what to do
with what it finds. Keeping them apart means retrieval can be measured on
its own — which is exactly what `evaluation/` already does — without a
paid completion in the loop.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, replace
from itertools import zip_longest

from Application.backend import db
from Application.backend.errors import BackendUnavailable
from Application.backend.session import Session
from pipeline.config import Settings, get_settings
from pipeline.indexer import to_vector

import observability
from observability import tracing


@dataclass(frozen=True)
class Passage:
    """One retrieved chunk, with everything a citation needs.

    Every field here comes from the rows the indexer wrote — nothing is
    inferred, and nothing arrives from the model. That matters later:
    `answer.py` lets the LLM nominate *which* passages it used by number,
    but the filename, page and section attached to a citation are always
    read from here.
    """
    rank: int                    # 1-based, as returned
    score: float
    filename: str
    doc_type: str
    page: int | None
    section: str
    text: str

    @property
    def cite(self) -> str:
        """Human-readable source, e.g. `Risk Register — page 3 — Top Risks`."""
        bits = [self.doc_type or self.filename]
        if self.page:
            bits.append(f"page {self.page}")
        if self.section:
            bits.append(self.section)
        return " — ".join(bits)


@dataclass
class RetrievalResult:
    passages: list[Passage]
    embed_ms: int = 0
    search_ms: int = 0

    @property
    def best_score(self) -> float:
        return max((p.score for p in self.passages), default=0.0)

    def above(self, floor: float) -> list[Passage]:
        return [p for p in self.passages if p.score >= floor]


def merge(first: list[Passage], second: list[Passage],
          limit: int) -> list[Passage]:
    """Two ranked lists as one: best of each, then second of each, and so on.

    By rank, not by score. Scores from two different questions are not
    comparable, and the longer question always scores higher.
    """
    chosen: dict[tuple, Passage] = {}
    for pair in zip_longest(first, second):
        for passage in pair:
            if passage is not None:
                chosen.setdefault(
                    (passage.filename, passage.page, passage.text), passage)
    return [replace(passage, rank=index + 1)
            for index, passage in enumerate(list(chosen.values())[:limit])]


# `<=>` is pgvector's cosine DISTANCE (0 = identical), so similarity is one
# minus it. There is no approximate index, so this compares against every
# chunk in the project and the ranking is exact.
_SEARCH = """
    SELECT 1 - (c.embedding <=> %(vector)s::vector) AS score,
           dl.filename, dl.doc_type, c.page, c.section, c.text
    FROM document_chunks c
    JOIN document_links dl ON dl.id = c.document_link_id
    WHERE c.project_code = %(project)s
    ORDER BY c.embedding <=> %(vector)s::vector
    LIMIT %(limit)s
"""


class ChunkStore:
    """Searches one project's chunks, as the chat application's own role."""

    def __init__(self, settings: Settings):
        self.settings = settings

    def search(self, project_code: str, vector: list[float],
               limit: int) -> list[Passage]:
        with db.scoped(project=project_code, settings=self.settings) as cursor:
            rows = cursor.execute(_SEARCH, {
                "vector": to_vector(vector), "project": project_code,
                "limit": limit}).fetchall()
        return [Passage(index + 1, float(score), filename, doc_type, page,
                        section, text)
                for index, (score, filename, doc_type, page, section, text)
                in enumerate(rows)]


def embed_question(question: str, settings: Settings, embedder) -> list[float]:
    """One embedding, the same model the corpus was indexed with.

    Deliberately reuses `pipeline.indexer.build_embedder` rather than
    constructing its own client: a question embedded by a different model
    than the passages would return confident nonsense, with nothing
    anywhere reporting an error.
    """
    response = embedder.embeddings.create(
        model=settings.models.embedding_deployment,
        input=[question],
    )
    ordered = sorted(response.data, key=lambda item: item.index)
    if not ordered:
        raise BackendUnavailable("the embedding service returned nothing")
    return ordered[0].embedding


def search(
    session: Session,
    question: str,
    *,
    limit: int | None = None,
    settings: Settings | None = None,
    embedder=None,
    store=None,
) -> RetrievalResult:
    """Find the passages in *this session's project* most like the question.

    Raises `BackendUnavailable` if the database or embedding service
    cannot be reached — never an empty result, because empty is
    indistinguishable from "nothing matched" and would be read as a
    legitimate "not in the documents" answer.
    """
    settings = settings or get_settings()
    limit = limit or settings.answering.top_k

    if not question or not question.strip():
        return RetrievalResult(passages=[])

    embedder = embedder or _build_embedder(settings)
    store = store or ChunkStore(settings)

    capture = settings.observability.capture_content
    started = time.perf_counter()
    with observability.span("retrieval.embed",
                            **{"gen_ai.request.model":
                               settings.models.embedding_deployment}) as current:
        # The vector itself is 1,536 floats nobody can read; its size is
        # what tells you the right model answered.
        tracing.record_content(current, capture, input=question.strip())
        try:
            vector = embed_question(question.strip(), settings, embedder)
            tracing.record_content(current, capture,
                                   output={"dimensions": len(vector)})
        except BackendUnavailable:
            raise
        except Exception as exc:                            # noqa: BLE001
            raise BackendUnavailable(
                f"could not embed the question: {exc}") from exc
    embed_ms = int((time.perf_counter() - started) * 1000)

    # Taken from the session, never from an argument. This single line is
    # what makes cross-project retrieval structurally impossible here.
    project = session.project_code

    started = time.perf_counter()
    with observability.span("retrieval.search", project=project,
                            limit=limit) as current:
        tracing.record_content(current, capture, input={
            "question": question.strip(), "project": project,
            "limit": limit})
        try:
            passages = store.search(project, vector, limit)
        except BackendUnavailable:
            raise
        except Exception as exc:                            # noqa: BLE001
            raise BackendUnavailable(
                f"could not search the knowledge base for {project}: {exc}"
            ) from exc

        # What was found, in rank order, with the score that decides whether
        # the model is called at all. This is the first place to look when
        # an answer is wrong: if the right passage is not here, the problem
        # is retrieval; if it is here, the problem is the prompt or model.
        tracing.record_content(current, capture, output=[
            {"rank": p.rank, "score": round(p.score, 4), "file": p.filename,
             "type": p.doc_type, "page": p.page, "section": p.section,
             "text": p.text}
            for p in passages])
    search_ms = int((time.perf_counter() - started) * 1000)
    return RetrievalResult(passages=passages, embed_ms=embed_ms, search_ms=search_ms)


def _build_embedder(settings: Settings):
    """Cached per settings — see `clients.py` for why that is an AC08 fix.

    Rebuilding these per question cost roughly 1.5 s before the connection
    was even used, and a fresh HTTPS client cannot reuse a connection.
    """
    from Application.backend import clients
    return clients.embedder(settings)
