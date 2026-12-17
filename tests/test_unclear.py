"""Tests for pipeline/unclear.py — values the PDF reader was unsure about.

The case behind it: a "no" on a scanned form came back as "1" at 9%
confidence, and the assistant said the opposite of the form. What matters most here is that the RIGHT value is hidden and nothing
else, so several tests are about leaving things alone.
"""
from __future__ import annotations

import dataclasses

import pytest

from Application.backend.answer import SYSTEM_PROMPT
from pipeline import unclear
from pipeline.config import get_settings
from tests.test_indexer import StubEmbedder, add_document, db, go  # noqa: F401

SETTINGS = get_settings()
MARKDOWN = ("# نموذج\n\n<table>\n<tr>\n<td>يحتاج تدريب</td>\n<td>1</td>\n</tr>\n"
            "<tr>\n<td>عدد الصفحات</td>\n<td>45</td>\n</tr>\n</table>\n")


def response(markdown=MARKDOWN, cells=None, shift=0):
    """What Document Intelligence returns: {text: confidence} for each cell."""
    cells = cells or {"يحتاج تدريب": .99, "1": .09, "عدد الصفحات": .98, "45": .97}
    words, out = [], []
    for number, (text, confidence) in enumerate(cells.items()):
        offset = markdown.index(f">{text}<") + 1 - shift
        words.append({"content": text, "confidence": confidence,
                      "span": {"offset": offset, "length": len(text)}})
        out.append({"rowIndex": number // 2, "columnIndex": number % 2,
                    "content": text, "boundingRegions": [{"pageNumber": 1}],
                    "spans": [{"offset": offset, "length": len(text)}]})
    return {"pages": [{"pageNumber": 1, "words": words}], "tables": [{"cells": out}]}


# ---------------------------------------------------------------------------
# Finding
# ---------------------------------------------------------------------------

def test_the_doubtful_value_is_found_and_the_clear_ones_are_not():
    found = unclear.find(response(), MARKDOWN, SETTINGS)
    assert [(v.as_read, v.label, v.page) for v in found] == [("1", "يحتاج تدريب", 1)]
    assert MARKDOWN[found[0].start:found[0].end] == "1"


def test_positions_survive_arabic_diacritics():
    """Azure counts a letter and its diacritic as one; Python counts two."""
    marked = "مُدَّة\n\n" + MARKDOWN                   # three marks, one shared letter
    marks = sum(1 for c in marked if "ً" <= c <= "ْ")
    found = unclear.find(response(marked, shift=marks), marked, SETTINGS)
    assert [marked[v.start:v.end] for v in found] == ["1"]


def test_a_position_that_does_not_hold_the_value_is_left_alone():
    """Hiding the wrong text would be worse than hiding none."""
    assert unclear.find(response(shift=3), MARKDOWN, SETTINGS) == []


@pytest.mark.parametrize("change", [
    {"kind": "columnHeader"}, {"content": "التوقيع:"}, {"content": ")"},
    {"content": "جملة طويلة لا تحمل معناها في كلمة واحدة"}])
def test_headings_labels_symbols_and_sentences_are_not_values(change):
    raw = response()
    raw["tables"][0]["cells"][1].update(change)
    assert unclear.find(raw, MARKDOWN, SETTINGS) == []


def test_a_natively_read_document_has_nothing_to_judge():
    assert unclear.find({"extractor": "python-docx"}, MARKDOWN, SETTINGS) == []
    assert unclear.find(None, MARKDOWN, SETTINGS) == []


def test_it_can_be_switched_off():
    off = dataclasses.replace(SETTINGS, ocr=dataclasses.replace(
        SETTINGS.ocr, unclear_below=0))
    assert unclear.find(response(), MARKDOWN, off) == []


def test_hiding_keeps_every_position():
    values = unclear.find(response(), MARKDOWN, SETTINGS)
    hidden = unclear.hide(MARKDOWN, values)
    assert len(hidden) == len(MARKDOWN) and "<td>1</td>" not in hidden


def test_the_assistant_is_told_what_the_marker_means():
    assert unclear.MARKER in SYSTEM_PROMPT


# ---------------------------------------------------------------------------
# Through the indexer, against the real schema
# ---------------------------------------------------------------------------

def add(db, raw=None):                                        # noqa: F811
    import json
    document = add_document(db, name="form.pdf", markdown=MARKDOWN)
    db.execute("UPDATE document_content SET raw_response = %s::jsonb "
               "WHERE document_link_id = %s", (json.dumps(raw or response()), document))
    return document


def stored(db, document):                                     # noqa: F811
    return " ".join(r[0] for r in db.execute(
        "SELECT text FROM document_chunks WHERE document_link_id = %s",
        (document,)).fetchall())


def waiting(db, document):                                    # noqa: F811
    return db.execute(
        "SELECT char_start, as_read, corrected_value FROM document_unclear_values "
        "WHERE document_link_id = %s", (document,)).fetchall()


def test_the_index_holds_the_marker_and_the_list_holds_the_value(db):  # noqa: F811
    document, embedder = add(db), StubEmbedder()
    assert go(db, embedder).unclear == 1
    text = stored(db, document)
    assert unclear.MARKER in text and "<td>1</td>" not in text and "45" in text
    assert unclear.MARKER in embedder.batches[0][0], "the old value was embedded"
    assert [row[1:] for row in waiting(db, document)] == [("1", None)]
    assert db.execute("SELECT markdown FROM document_content WHERE "
                      "document_link_id = %s", (document,)).fetchone()[0] == MARKDOWN, \
        "the stored OCR text is the record of what the provider returned"


def test_a_correction_is_used_and_survives_every_later_run(db):  # noqa: F811
    document = add(db)
    go(db)
    start = waiting(db, document)[0][0]
    assert unclear.correct(db.cursor(), document, start, " لا ")
    for _ in range(2):
        assert go(db).unclear == 0
        assert "<td>لا</td>" in stored(db, document)
        assert waiting(db, document) == [(start, "1", "لا")]
        db.execute("UPDATE document_links SET indexing_status='pending' "
                   "WHERE id = %s", (document,))


def test_a_correction_does_not_outlive_the_version_it_was_made_for(db):  # noqa: F811
    document = add(db)
    go(db)
    unclear.correct(db.cursor(), document, waiting(db, document)[0][0], "لا")
    db.execute("UPDATE document_links SET file_hash = 'edited' WHERE id = %s", (document,))
    assert go(db).unclear == 1
    assert unclear.MARKER in stored(db, document)
    assert waiting(db, document)[0][2] is None


def test_an_unknown_or_empty_correction_changes_nothing(db):  # noqa: F811
    document = add(db)
    go(db)
    assert not unclear.correct(db.cursor(), document, 999_999, "لا")
    with pytest.raises(ValueError):
        unclear.correct(db.cursor(), document, waiting(db, document)[0][0], "  ")
    assert db.execute("SELECT indexing_status FROM document_links WHERE id = %s",
                      (document,)).fetchone()[0] == "indexed"


def test_the_chat_application_cannot_read_the_list(db):       # noqa: F811
    granted = db.execute(
        "SELECT has_table_privilege(%s, 'document_unclear_values', 'SELECT')",
        (SETTINGS.postgres_app.user,)).fetchone()[0]
    assert not granted


def test_the_list_says_what_to_check_and_how_to_name_it():
    text = unclear.format_list([
        (7, 120, "PRJ-01", "form.pdf", 1, "يحتاج تدريب", "1", .09, None),
        (7, 300, "PRJ-01", "form.pdf", 2, "العدد", "3", .2, "8")])
    assert "1 to check, 1 corrected" in text
    assert "7:120" in text and "9% sure" in text and "«8»" in text
