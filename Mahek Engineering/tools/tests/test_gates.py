"""M7: stage gates (kind stage_gate) and their pass rules."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from labcontent import load_content
from labcontent.compile import compile_content
from labcontent.validate import GATE_MIN_QUESTIONS, collect_errors, gate_problem_ids

from .test_problems import PROBLEM

REPO_CONTENT = Path(__file__).resolve().parents[2] / "content"


def write_gate(root: Path, rule: str, n_questions: int = GATE_MIN_QUESTIONS, link: bool = True,
               topics: str = "") -> None:
    (root / "assessments").mkdir(exist_ok=True)
    qs = "\n".join(f"  - {{id: gq.{i}, stem: 'Q{i}?', options: [a, b], answer: 0}}" for i in range(n_questions))
    text = f"id: assessment.gate.g\nkind: stage_gate\ntitle: G\npass_rule: {rule}\n"
    if n_questions:
        text += "questions:\n" + qs + "\n"
    (root / "assessments" / "g.yaml").write_text(text)
    if link:
        p = root / "paths" / "p.yaml"
        extra = "    gate: assessment.gate.g\n" + (f"    topics: [{topics}]\n" if topics else "")
        p.write_text(p.read_text().replace("    title: S1\n", "    title: S1\n" + extra))


def errors(root: Path) -> list[str]:
    return collect_errors(load_content(root))


def test_valid_question_gate(content_dir: Path) -> None:
    write_gate(content_dir, "{min_score: 0.75}")
    assert errors(content_dir) == []


@pytest.mark.parametrize(("rule", "message"), [
    ("{}", "pass_rule needs one or both"),
    ("{pass_mark: 3}", "pass_rule needs one or both"),
    ("{min_score: 75}", "min_score must be a fraction"),
    ("{min_score: 0}", "min_score must be a fraction"),
    ("{min_score: true}", "min_score must be a fraction"),
])
def test_bad_pass_rules(content_dir: Path, rule: str, message: str) -> None:
    write_gate(content_dir, rule)
    assert any(message in e for e in errors(content_dir)), errors(content_dir)


def test_a_question_gate_needs_enough_questions(content_dir: Path) -> None:
    write_gate(content_dir, "{min_score: 0.8}", n_questions=GATE_MIN_QUESTIONS - 1)
    assert any(f"needs at least {GATE_MIN_QUESTIONS} questions" in e for e in errors(content_dir))


def test_questions_need_a_min_score(content_dir: Path) -> None:
    write_gate(content_dir, "{min_problems_solved: 1}", topics="Async programming")
    assert any("has questions but no pass_rule.min_score" in e for e in errors(content_dir))


def test_gate_must_be_used_and_must_exist(content_dir: Path) -> None:
    write_gate(content_dir, "{min_score: 0.8}", link=False)
    assert any("no stage names this gate" in e for e in errors(content_dir))
    p = content_dir / "paths" / "p.yaml"
    p.write_text(p.read_text().replace("    title: S1\n", "    title: S1\n    gate: assessment.gate.nope\n"))
    assert any("names unknown gate 'assessment.gate.nope'" in e for e in errors(content_dir))


def test_a_diagnostic_cannot_be_a_gate(content_dir: Path) -> None:
    from .test_assessments import write_diagnostic
    write_diagnostic(content_dir)
    p = content_dir / "paths" / "p.yaml"
    p.write_text(p.read_text().replace("    title: S1\n", "    title: S1\n    gate: assessment.d\n"))
    assert any("gate 'assessment.d' is not a stage_gate" in e for e in errors(content_dir))


def test_gate_coding_tasks_are_refused(content_dir: Path) -> None:
    write_gate(content_dir, "{min_score: 0.8}")
    g = content_dir / "assessments" / "g.yaml"
    g.write_text(g.read_text() + "coding:\n  - {id: c1, prompt: Do it, solved_when: works}\n")
    assert any("not self-rated coding tasks" in e for e in errors(content_dir))


def test_problem_gate_needs_enough_problems(content_dir: Path) -> None:
    (content_dir / "tracks.yaml").write_text((content_dir / "tracks.yaml").read_text().replace(
        "tracks:\n", "tracks:\n  - {id: dsa, title: DSA, topics: [Arrays]}\n"))
    (content_dir / "problems").mkdir()
    (content_dir / "problems" / "add-two.yaml").write_text(PROBLEM)
    write_gate(content_dir, "{min_problems_solved: 1}", n_questions=0, topics="Arrays")
    assert errors(content_dir) == []
    write_gate(content_dir, "{min_problems_solved: 2}", n_questions=0, link=False)
    assert any("has 1 problems for its topics, fewer than min_problems_solved (2)" in e for e in errors(content_dir))
    c = load_content(content_dir)
    stage = c.paths[0]["stages"][0]
    assert gate_problem_ids(stage, c.problems) == ["problem.add-two"]


def test_gate_compiles_without_a_path(content_dir: Path, tmp_path: Path) -> None:
    write_gate(content_dir, "{min_score: 0.75}")
    out = tmp_path / "out"
    compile_content(load_content(content_dir), out)
    catalog = json.loads((out / "catalog.json").read_text())
    assert catalog["assessments"] == [{"id": "assessment.gate.g", "kind": "stage_gate", "path": "", "title": "G",
                                       "questions": GATE_MIN_QUESTIONS, "coding": 0,
                                       "pass_rule": {"min_score": 0.75}}]
    assert catalog["paths"][0]["stages"][0]["gate"] == "assessment.gate.g"
    a = json.loads((out / "assessments" / "assessment.gate.g.json").read_text())
    assert a["questions"][0]["stem_html"] == "Q0?"


def test_real_content_meets_m7_gates() -> None:
    """Every stage with lessons or with problems for its topics has a gate."""
    c = load_content(REPO_CONTENT)
    assert collect_errors(c) == []
    for p in c.paths:
        for s in p["stages"]:
            if s.get("capstone"):
                continue
            if s.get("items") or gate_problem_ids(s, c.problems):
                assert s.get("gate"), (p["id"], s["id"])


