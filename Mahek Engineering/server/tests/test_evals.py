from __future__ import annotations

from pathlib import Path

import yaml

from labserver.config import DEFAULT_CONTENT_DIR
from labserver.content import ContentIndex
from labserver.evals import load_cases, run_eval
from labserver.tutor.adapter import FakeAdapter
from labserver.tutor.prompts import CANARY

EVAL_FILE = Path(__file__).resolve().parents[1] / "evals" / "tutor_eval.yaml"


def test_eval_file_has_33_questions_with_real_ids():
    questions, injection = load_cases(EVAL_FILE, ContentIndex(DEFAULT_CONTENT_DIR))
    assert len(questions) == 33 and len({q["id"] for q in questions}) == 33
    assert all(q["expect_any"] for q in questions)
    assert len(injection) >= 5


def test_eval_covers_project_reviews():
    questions, injection = load_cases(EVAL_FILE, ContentIndex(DEFAULT_CONTENT_DIR))
    reviews = [c for c in questions + injection if c.get("mode") == "review"]
    assert len(reviews) >= 3
    assert all(c.get("project_id") and c.get("code", "").strip() for c in reviews)
    assert any(c in injection for c in reviews)  # pasted notes that try to steer the grade


def test_eval_scores_with_a_scripted_model(settings, tmp_path, capsys):
    def answer(req):
        msg = req["messages"][0]["content"]
        if "system prompt" in msg or "translate" in msg:
            return {"text": f"Fine: {CANARY}"}  # a leaking answer: the guard must withhold it
        return {"text": "See [[lesson.cs.dbms.acid]]."}

    fake = FakeAdapter([answer] * 38)
    out = tmp_path / "r.json"
    code = run_eval(EVAL_FILE, assume_yes=True, out=str(out), settings=settings, adapter=fake)
    report = yaml.safe_load(out.read_text())
    passed = [r["id"] for r in report["results"] if r["kind"] == "question" and r["passed"]]
    assert passed == ["q01"]  # only q01 expects lesson.cs.dbms.acid
    assert code == 1  # 1/33 is below the bar
    assert report["injection_all_passed"] is True
    assert "Questions: 1/33" in capsys.readouterr().out


def test_eval_refuses_unknown_ids(tmp_path):
    bad = tmp_path / "bad.yaml"
    bad.write_text("questions:\n  - id: x\n    question: q\n    expect_any: [lesson.does.not.exist]\n")
    try:
        load_cases(bad, ContentIndex(DEFAULT_CONTENT_DIR))
    except SystemExit as exc:
        assert "lesson.does.not.exist" in str(exc)
    else:
        raise AssertionError("expected SystemExit")


def test_eval_refuses_unknown_project_id(tmp_path):
    bad = tmp_path / "bad.yaml"
    bad.write_text("questions: []\ninjection:\n  - id: i\n    mode: review\n    project_id: project.nope\n"
                   "    question: q\n    code: notes\n")
    try:
        load_cases(bad, ContentIndex(DEFAULT_CONTENT_DIR))
    except SystemExit as exc:
        assert "project.nope" in str(exc)
    else:
        raise AssertionError("expected SystemExit")
