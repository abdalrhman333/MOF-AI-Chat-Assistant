"""Tests for the vector search itself — `document_chunks` and `ChunkStore`.

Every other retrieval test stubs the store. These run the real query, on the
real table, as the chat application's own role, because that role is where
the isolation lives: row-level security is invisible to the owner.

`SET LOCAL ROLE` is what makes that possible inside one rolled-back
transaction. The owner writes two throwaway projects, then becomes `spm_app`
and searches — nothing is ever committed.
"""
from __future__ import annotations

import pytest

from Application.backend.db import apply_scope
from Application.backend.retrieval import _SEARCH
from pipeline.config import get_settings
from pipeline.indexer import to_vector

MINE, THEIRS = "ZZ-VEC-MINE", "ZZ-VEC-THEIRS"


def axis(*weights) -> list[float]:
    """A 1536-long vector with the given leading values."""
    return [float(w) for w in weights] + [0.0] * (1536 - len(weights))


QUESTION = axis(1, 0)


@pytest.fixture
def db():
    psycopg = pytest.importorskip("psycopg")
    try:
        conn = psycopg.connect(get_settings().postgres.dsn, connect_timeout=3)
    except psycopg.OperationalError as exc:                  # pragma: no cover
        pytest.skip(f"Postgres not reachable — is mof-postgres-spm up? ({exc})")
    try:
        for code in (MINE, THEIRS):
            conn.execute("INSERT INTO projects (code, name_ar, name_en, status) "
                         "VALUES (%s,'م','t','testing')", (code,))
        yield conn
    finally:
        conn.rollback()
        conn.close()


def add(db, project: str, name: str, vectors: list[list[float]]) -> int:
    link_id = db.execute(
        "INSERT INTO document_links (project_code, filename, file_path, doc_type) "
        "VALUES (%s,%s,%s,'Charter') RETURNING id", (project, name, name)).fetchone()[0]
    for index, vector in enumerate(vectors):
        db.execute(
            "INSERT INTO document_chunks (document_link_id, project_code, chunk_index, "
            "embedding, text, char_start, char_end) VALUES (%s,%s,%s,%s::vector,%s,0,1)",
            (link_id, project, index, to_vector(vector), f"{name}#{index}"))
    return link_id


def as_app(db, project: str | None):
    cursor = db.cursor()
    cursor.execute(f'SET LOCAL ROLE "{get_settings().postgres_app.user}"')
    apply_scope(cursor, project=project)
    return cursor


def search(cursor, project: str, limit: int = 10):
    return cursor.execute(_SEARCH, {"vector": to_vector(QUESTION), "project": project,
                                    "limit": limit}).fetchall()


def test_the_closest_passage_comes_first_with_its_similarity(db):
    add(db, MINE, "a.docx", [axis(0, 1), axis(1, 1), axis(2, 0)])
    rows = search(as_app(db, MINE), MINE)
    assert [row[5] for row in rows] == ["a.docx#2", "a.docx#1", "a.docx#0"]
    assert [row[0] for row in rows] == pytest.approx([1.0, 0.7071, 0.0], abs=1e-4)
    assert rows[0][1:3] == ("a.docx", "Charter")


def test_the_limit_is_honoured(db):
    add(db, MINE, "a.docx", [axis(1, i) for i in range(5)])
    assert len(search(as_app(db, MINE), MINE, limit=2)) == 2


def test_another_projects_better_match_is_never_returned(db):
    add(db, MINE, "mine.docx", [axis(0.1, 1)])
    add(db, THEIRS, "theirs.docx", [QUESTION])
    assert {row[1] for row in search(as_app(db, MINE), MINE)} == {"mine.docx"}


def test_asking_for_another_project_by_name_returns_nothing(db):
    """The query's own filter is wrong here, so only the database is left
    standing in the way."""
    add(db, THEIRS, "theirs.docx", [QUESTION])
    assert search(as_app(db, MINE), THEIRS) == []


def test_a_query_that_forgets_its_filter_still_sees_one_project(db):
    """The exact mistake a shared index was once rejected for (§4.2)."""
    add(db, MINE, "mine.docx", [axis(0, 1)])
    add(db, THEIRS, "theirs.docx", [QUESTION])
    rows = as_app(db, MINE).execute(
        "SELECT project_code FROM document_chunks ORDER BY embedding <=> %s::vector",
        (to_vector(QUESTION),)).fetchall()
    assert rows == [(MINE,)]


def test_a_session_with_no_project_sees_no_vectors(db):
    add(db, MINE, "mine.docx", [QUESTION])
    assert as_app(db, None).execute(
        "SELECT count(*) FROM document_chunks").fetchone() == (0,)


def test_a_chunk_cannot_be_filed_under_a_project_its_document_is_not_in(db):
    psycopg = pytest.importorskip("psycopg")
    link_id = add(db, THEIRS, "theirs.docx", [])
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        db.execute(
            "INSERT INTO document_chunks (document_link_id, project_code, chunk_index, "
            "embedding, text, char_start, char_end) VALUES (%s,%s,0,%s::vector,'t',0,1)",
            (link_id, MINE, to_vector(QUESTION)))


def test_a_vector_from_a_different_embedding_model_is_refused(db):
    """1536 is fixed by text-embedding-3-small."""
    psycopg = pytest.importorskip("psycopg")
    with pytest.raises(psycopg.errors.DataException):
        add(db, MINE, "a.docx", [[0.1] * 3072])
