"""Values the PDF reader was not sure about.

Document Intelligence gives every word a confidence, and markdown throws it
away. A "no" on a scanned form came back as "1" at 9% confidence, and the
assistant reported the opposite of what the form says.

So a SHORT table value read below `OCR_UNCLEAR_BELOW` is replaced by
`MARKER` in what is indexed, and listed here for a person. Only short table
values, on purpose: a yes/no, a number or a date carries its whole meaning
in one word, while a doubtful word inside a sentence is usually readable.

    python -m pipeline.unclear                       # what needs checking
    python -m pipeline.unclear --fix 7:120 "لا"      # record what it says
    python -m pipeline.indexer                       # use it (no new OCR)

The stored OCR text is never edited: it stays the record of what the
provider returned. The marker and the corrections are applied on the way to
the index. ⚠️ A value that is wrong but that the reader is confident about
cannot be caught here.
"""
from __future__ import annotations

import argparse
import re
import sys
import unicodedata
from dataclasses import dataclass

from pipeline.chunker import Chunk, count_tokens
from pipeline.config import Settings
from pipeline.db import admin_connection

# Also named in the assistant's rules (answer.py, 2c). A test keeps the two
# the same.
MARKER = "[غير واضح / UNCLEAR]"

# One private character per value stands in for it while the document is cut
# into chunks, repeated to the same length so every position stays true.
_PLACEHOLDER = 0xF0000
_PLACEHOLDER_END = 0xFFFFD


@dataclass(frozen=True)
class Unclear:
    start: int            # position in the stored markdown
    end: int
    page: int | None
    label: str            # the rest of the row, so a person can find it
    as_read: str
    confidence: float


# ---------------------------------------------------------------------------
# Finding them
# ---------------------------------------------------------------------------

def _positions(markdown: str) -> list[int]:
    """Azure counts visible characters; Python counts code points.

    An Arabic letter with a diacritic is one for Azure and two for Python,
    so every position after it drifts. This maps one to the other.
    """
    starts, previous = [], ""
    for index, char in enumerate(markdown):
        joined = index > 0 and (
            unicodedata.category(char) in ("Mn", "Me", "Mc")
            or char in "\u200c\u200d\ufe0f" or previous == "\u200d"
            or (char == "\n" and previous == "\r"))
        if not joined:
            starts.append(index)
        previous = char
    starts.append(len(markdown))
    return starts


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _label(table: dict, cell: dict) -> str:
    """The other cells of its row, so a person can find it on the page."""
    others = [_squash(c["content"]) for c in table["cells"]
              if c["rowIndex"] == cell["rowIndex"] and c is not cell]
    return " | ".join(text for text in others if text)[:120]


def find(raw_response: dict | None, markdown: str, settings: Settings) -> list[Unclear]:
    """Short table values read with low confidence, in document order."""
    raw = raw_response or {}
    words = [(word["span"]["offset"], word["confidence"])
             for page in raw.get("pages") or []
             for word in page.get("words") or []
             if word.get("confidence") is not None]
    if not words or not raw.get("tables"):
        return []             # read natively: there is no confidence to judge

    at = _positions(markdown)
    found: dict[int, Unclear] = {}
    for table in raw["tables"]:
        for cell in table["cells"]:
            text = cell["content"].strip()
            spans = cell.get("spans") or []
            if (not text or len(text) > settings.ocr.unclear_max_chars
                    or len(spans) != 1
                    # A heading or a label is not a value.
                    or cell.get("kind", "content") != "content"
                    or text.endswith(":")
                    or not any(char.isalnum() for char in text)):
                continue
            first = spans[0]["offset"]
            last = first + spans[0]["length"]
            scores = [score for offset, score in words if first <= offset < last]
            if not scores or min(scores) >= settings.ocr.unclear_below:
                continue
            if last >= len(at):
                continue
            start, end = at[first], at[last]
            # The position must really hold this value. Hiding the wrong
            # text would be worse than hiding none.
            if sorted(markdown[start:end].split()) != sorted(text.split()):
                continue
            regions = cell.get("boundingRegions") or [{}]
            found[start] = Unclear(start, end, regions[0].get("pageNumber"),
                                   _label(table, cell), _squash(text),
                                   round(min(scores), 3))
    limit = _PLACEHOLDER_END - _PLACEHOLDER
    return [found[start] for start in sorted(found)][:limit]


# ---------------------------------------------------------------------------
# Hiding them from the index, or putting the corrected value there
# ---------------------------------------------------------------------------

def hide(markdown: str, values: list[Unclear]) -> str:
    """Swap each value for a placeholder of the same length."""
    pieces, position = [], 0
    for number, value in enumerate(values):
        pieces += [markdown[position:value.start],
                   chr(_PLACEHOLDER + number) * (value.end - value.start)]
        position = value.end
    return "".join(pieces) + markdown[position:]


_HIDDEN = re.compile(f"([{chr(_PLACEHOLDER)}-{chr(_PLACEHOLDER_END)}])\\1*")


def reveal(chunks: list[Chunk], values: list[Unclear],
           corrections: dict[int, str]) -> None:
    """Replace each placeholder with the correction, or with the marker."""
    def shown(match: re.Match) -> str:
        value = values[ord(match.group(1)) - _PLACEHOLDER]
        return corrections.get(value.start, MARKER)

    if not values:
        return
    for chunk in chunks:
        text = _HIDDEN.sub(shown, chunk.text)
        if text != chunk.text:
            chunk.text, chunk.body = text, _HIDDEN.sub(shown, chunk.body)
            chunk.token_count = count_tokens(text)


# ---------------------------------------------------------------------------
# Remembering them
# ---------------------------------------------------------------------------

def corrections_for(cursor, document_id: int, values: list[Unclear]) -> dict[int, str]:
    """What a person recorded, for THIS version of the file only."""
    rows = cursor.execute(
        "SELECT u.char_start, u.as_read, u.corrected_value "
        "FROM document_unclear_values u "
        "JOIN document_links dl ON dl.id = u.document_link_id "
        "WHERE u.document_link_id = %s AND u.corrected_value IS NOT NULL "
        "AND u.file_hash IS NOT DISTINCT FROM dl.file_hash",
        (document_id,)).fetchall()
    current = {value.start: value.as_read for value in values}
    return {start: corrected for start, as_read, corrected in rows
            if current.get(start) == as_read}


def save(cursor, document_id: int, values: list[Unclear],
         corrections: dict[int, str]) -> None:
    """Make the list match what was just read. Valid corrections are kept."""
    cursor.execute(
        "DELETE FROM document_unclear_values WHERE document_link_id = %s "
        "AND NOT (char_start = ANY(%s))", (document_id, list(corrections)))
    cursor.executemany(
        "INSERT INTO document_unclear_values (document_link_id, char_start, page, "
        "label, as_read, confidence, file_hash) "
        "SELECT %s, %s, %s, %s, %s, %s, file_hash FROM document_links WHERE id = %s",
        [(document_id, v.start, v.page, v.label, v.as_read, v.confidence, document_id)
         for v in values if v.start not in corrections])


def correct(cursor, document_id: int, char_start: int, value: str) -> bool:
    """Record what the original says. The next index run uses it."""
    if not value.strip():
        raise ValueError("the corrected value cannot be empty")
    cursor.execute(
        "UPDATE document_unclear_values SET corrected_value = %s, corrected_at = now() "
        "WHERE document_link_id = %s AND char_start = %s",
        (value.strip(), document_id, char_start))
    if cursor.rowcount != 1:
        return False
    cursor.execute("UPDATE document_links SET indexing_status = 'pending' "
                   "WHERE id = %s", (document_id,))
    return True


_LIST = """
    SELECT u.document_link_id, u.char_start, dl.project_code, dl.filename,
           u.page, u.label, u.as_read, u.confidence, u.corrected_value
    FROM document_unclear_values u
    JOIN document_links dl ON dl.id = u.document_link_id
    ORDER BY dl.project_code, dl.filename, u.char_start
"""


def format_list(rows: list[tuple]) -> str:
    waiting = [row for row in rows if row[8] is None]
    lines = [f"Unclear values — {len(waiting)} to check, "
             f"{len(rows) - len(waiting)} corrected"]
    document = None
    for (doc_id, start, project, filename, page, label, as_read,
         confidence, corrected) in rows:
        if doc_id != document:
            lines += ["", f"  {project}/{filename}"]
            document = doc_id
        result = f"corrected to «{corrected}»" if corrected else "to check"
        lines.append(f"    {doc_id}:{start}  page {page or '-'}  read as «{as_read}» "
                     f"({confidence:.0%} sure) — {result}\n        row: {label}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    parser = argparse.ArgumentParser(
        description="List values the PDF reader was unsure about, or correct one.")
    parser.add_argument("--fix", nargs=2, metavar=("ID", "VALUE"),
                        help='the ID from the list and the right value, '
                             'e.g. --fix 7:120 "لا"')
    args = parser.parse_args(argv)

    with admin_connection() as conn:
        cursor = conn.cursor()
        if not args.fix:
            print(format_list(cursor.execute(_LIST).fetchall()))
            return 0
        identifier, value = args.fix
        match = re.fullmatch(r"(\d+):(\d+)", identifier)
        if not match or not correct(cursor, int(match[1]), int(match[2]), value):
            print(f"No unclear value has the ID {identifier}.", file=sys.stderr)
            return 1
    print("Recorded. It is used after the next index run: python -m pipeline.indexer")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
