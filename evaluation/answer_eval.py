"""Does the chatbot give the right ANSWER? One check per question, every project.

`retrieval_eval` asks whether the right document came back. This asks the
thing a reader cares about: whether the final reply says the right thing.
Run it before and after changing a setting, the prompt or the chunker, and
compare the two files.

    PYTHONIOENCODING=utf-8 .venv/Scripts/python -m evaluation.answer_eval --out after.json
    PYTHONIOENCODING=utf-8 .venv/Scripts/python -m evaluation.answer_eval --project PRJ-02

Each question in `answer_questions.json` was written from the documents
before any reply was seen, with the patterns a correct reply must contain.

⚠️ **The score is a first pass, not a verdict.** A correct reply worded
unexpectedly fails a pattern, and a wrong one can contain the right number.
Read the failures. ⚠️ **It costs money**: one embedding and one completion
per question. Projects nobody is assigned to are skipped and reported,
because no session can be opened on them (AC09).
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys
import time

from Application.backend import db
from Application.backend.conversation import (OUTCOME_ANSWERED,
                                              handle_question)
from Application.backend.session import open_session
from pipeline.config import get_settings
from pipeline.db import admin_connection

QUESTIONS = pathlib.Path(__file__).with_name("answer_questions.json")

ANSWER, NOT_AVAILABLE, REFUSE = "answer", "not_available", "refuse"

_FOLD = str.maketrans("٠١٢٣٤٥٦٧٨٩أإآىةؤئ", "0123456789ااايهوي")
_SAYS_NO = re.compile(
    r"لا (يوجد|توجد|يظهر|تظهر|تتوفر|يتوفر|يمكنني|استطيع|يذكر|تذكر|يرد|ترد|يتضمن|تتضمن)|"
    r"غير (موجود|متوفر|متاح|مسجل|مذكور|وارد)|ليس|لم |\bnot\b|\bno\b|n't|"
    r"\bonly\b|فقط|unable", re.I)


def fold(text: str) -> str:
    """One spelling for digits, separators and the Arabic letters people vary."""
    text = re.sub("[ً-ْـ‎‏*]", "", text).translate(_FOLD)
    return re.sub(r"(?<=\d)[,٬،](?=\d{3})", "", text)


def problems(question: dict, text: str, outcome: str) -> list[str]:
    """Why this reply looks wrong. Empty means it passed."""
    folded = fold(text)
    if question["kind"] != ANSWER:
        return [] if _SAYS_NO.search(folded) else ["does not decline"]
    found = [f"missing: {pattern}" for pattern in question["must"]
             if not re.search(pattern.translate(_FOLD), folded, re.I)]
    if outcome != OUTCOME_ANSWERED:
        found.append(f"outcome {outcome}")
    return found


def assigned_users() -> dict[str, str]:
    """project -> somebody who may open it."""
    with admin_connection() as conn:
        return dict(conn.execute(
            "SELECT project_code, min(username) FROM project_assignments "
            "GROUP BY project_code").fetchall())


def run(questions: list[dict], settings=None, progress=None) -> list[dict]:
    settings = settings or get_settings()
    users = assigned_users()
    results = []
    for question in questions:
        user = users.get(question["project"])
        if user is None:
            results.append({**question, "skipped": True})
            continue
        session = open_session(user, question["project"], settings=settings)
        started = time.perf_counter()
        reply = handle_question(session, question["question"], settings=settings)
        results.append({
            **question, "answer": reply.text, "outcome": reply.outcome,
            "ms": int((time.perf_counter() - started) * 1000),
            "sources": [f"{c.filename or 'SPM'} p{c.page or '-'}"
                        for c in reply.citations],
            "problems": problems(question, reply.text, reply.outcome)})
        if progress:
            progress(results[-1])
    return results


def summary(results: list[dict]) -> str:
    asked = [r for r in results if not r.get("skipped")]
    lines = []
    for project in sorted({r["project"] for r in results}):
        rows = [r for r in asked if r["project"] == project]
        lines.append(f"  {project:<14}" + (
            f"{sum(not r['problems'] for r in rows)}/{len(rows)}" if rows
            else "skipped — nobody is assigned to it"))
    if asked:
        ms = sorted(r["ms"] for r in asked)
        lines.append(f"  {'TOTAL':<14}{sum(not r['problems'] for r in asked)}/{len(asked)}")
        lines.append(f"  time: half within {ms[len(ms) // 2]} ms, "
                     f"95% within {ms[int(len(ms) * .95)]} ms, slowest {ms[-1]} ms")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--questions", type=pathlib.Path, default=QUESTIONS)
    parser.add_argument("--project", help="only this project")
    parser.add_argument("--out", type=pathlib.Path, help="save every reply here")
    args = parser.parse_args(argv)

    questions = json.loads(args.questions.read_text(encoding="utf-8"))["questions"]
    questions = [q for q in questions if args.project in (None, q["project"])]

    def progress(row):
        if row["problems"]:
            print(f"[{row['id']}] {row['question']}\n"
                  f"    {row['answer'][:300]}\n    {row['problems']}")

    try:
        results = run(questions, progress=progress)
    finally:
        db.close_pool()
    print(summary(results))
    if args.out:
        args.out.write_text(json.dumps(results, ensure_ascii=False, indent=1),
                            encoding="utf-8")
    return 0 if all(not r.get("problems") for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
