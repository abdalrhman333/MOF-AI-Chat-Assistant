"""Tests for evaluation/answer_eval.py — the check itself, without a paid call."""
from __future__ import annotations

import json
import re

from evaluation import answer_eval as ev


def question(**over):
    return {"kind": ev.ANSWER, "must": ["1620000"], **over}


def test_digits_separators_and_letters_are_compared_in_one_spelling():
    assert ev.problems(question(), "التجاوز ١٬٦٢٠٬٠٠٠ ريال", "answered") == []
    assert ev.problems(question(must=["المحتوى"]), "المحتوي", "answered") == []


def test_a_wrong_answer_and_a_refusal_both_fail():
    assert ev.problems(question(), "1,500,000", "answered")
    assert ev.problems(question(), "1,620,000", "out_of_scope")


def test_a_question_with_no_answer_must_be_declined():
    none = question(kind=ev.NOT_AVAILABLE, must=[])
    assert ev.problems(none, "لا تظهر هذه المعلومة في المستندات", "answered") == []
    assert ev.problems(none, "The fee is 20,000 SAR.", "answered")


def test_the_tracked_set_is_usable_and_holds_no_real_project():
    rows = json.loads(ev.QUESTIONS.read_text(encoding="utf-8"))["questions"]
    assert len({r["id"] for r in rows}) == len(rows)
    assert {r["project"] for r in rows} == {f"PRJ-{n:02d}" for n in range(1, 9)}
    for row in rows:
        assert row["kind"] in (ev.ANSWER, ev.NOT_AVAILABLE, ev.REFUSE)
        assert bool(row["must"]) == (row["kind"] == ev.ANSWER)
        for pattern in row["must"]:
            re.compile(pattern)
