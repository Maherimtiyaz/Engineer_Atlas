from __future__ import annotations

import json
import textwrap
from pathlib import Path

from labcontent import load_content
from labcontent.compile import compile_content
from labcontent.validate import DIAGNOSTIC_MIN_CODING, DIAGNOSTIC_MIN_QUESTIONS, collect_errors

REPO_CONTENT = Path(__file__).resolve().parents[2] / "content"


def write_diagnostic(root: Path, n_questions: int = 12, n_coding: int = 3, stage: str = "stage.p.1") -> None:
    (root / "assessments").mkdir(exist_ok=True)
    qs = "\n".join(textwrap.dedent(f"""\
          - id: dq.{i}
            stage: {stage}
            stem: Question {i}?
            options: [a, b]
            answer: 0""") for i in range(n_questions))
    cs = "\n".join(textwrap.dedent(f"""\
          - id: dc.{i}
            stage: {stage}
            prompt: Do {i}
            solved_when: It works""") for i in range(n_coding))
    text = "id: assessment.d\nkind: diagnostic\npath: path.p\nquestions:\n" + textwrap.indent(qs, "  ")
    text += "\ncoding:\n" + textwrap.indent(cs, "  ") + "\n"
    (root / "assessments" / "d.yaml").write_text(text)


def test_valid_diagnostic(content_dir: Path) -> None:
    write_diagnostic(content_dir)
    assert collect_errors(load_content(content_dir)) == []


def test_diagnostic_needs_enough_questions_and_coding(content_dir: Path) -> None:
    write_diagnostic(content_dir, n_questions=DIAGNOSTIC_MIN_QUESTIONS - 1, n_coding=DIAGNOSTIC_MIN_CODING - 1)
    errs = collect_errors(load_content(content_dir))
    assert any("needs at least 12 questions (has 11)" in e for e in errs), errs
    assert any("needs at least 3 coding tasks (has 2)" in e for e in errs), errs


def test_question_stage_must_belong_to_the_path(content_dir: Path) -> None:
    write_diagnostic(content_dir, stage="stage.elsewhere")
    errs = collect_errors(load_content(content_dir))
    assert any("names a stage not in its path" in e for e in errs), errs


def test_stage_topics_must_exist(content_dir: Path) -> None:
    p = content_dir / "paths" / "p.yaml"
    p.write_text(p.read_text().replace("    title: S1\n", "    title: S1\n    topics: [Underwater basket weaving]\n"))
    assert any("unknown topic 'Underwater basket weaving'" in e for e in collect_errors(load_content(content_dir)))


def test_path_diagnostic_must_exist(content_dir: Path) -> None:
    p = content_dir / "paths" / "p.yaml"
    p.write_text(p.read_text().replace("title: P\n", "title: P\ndiagnostic: assessment.missing\n"))
    assert "path 'path.p': unknown diagnostic 'assessment.missing'" in collect_errors(load_content(content_dir))


def test_compiled_assessment_has_inline_html(content_dir: Path, tmp_path: Path) -> None:
    write_diagnostic(content_dir)
    out = tmp_path / "out"
    compile_content(load_content(content_dir), out)
    catalog = json.loads((out / "catalog.json").read_text())
    assert catalog["assessments"] == [
        {"id": "assessment.d", "kind": "diagnostic", "path": "path.p", "title": "", "questions": 12, "coding": 3}]
    a = json.loads((out / "assessments" / "assessment.d.json").read_text())
    assert a["questions"][0]["stem_html"] == "Question 0?"
    assert a["coding"][0]["prompt_html"] == "Do 0"


def test_real_content_meets_m2_acceptance() -> None:
    """M2: 4 MVP paths, each with a diagnostic of >= 12 questions and >= 3 coding tasks; one lesson in 2 paths."""
    c = load_content(REPO_CONTENT)
    assert collect_errors(c) == []
    mvp = {"path.python-backend-engineer", "path.ai-engineer-with-python",
           "path.dsa-and-interview-preparation", "path.software-engineering-fundamentals"}
    assert mvp <= {p["id"] for p in c.paths}
    diag = {a["path"]: a for a in c.assessments if a["kind"] == "diagnostic"}
    for pid in mvp:
        assert len(diag[pid]["questions"]) >= 12 and len(diag[pid]["coding"]) >= 3, pid
        # Every non-capstone stage is covered by at least one question.
        stages = {s["id"] for p in c.paths if p["id"] == pid for s in p["stages"] if not s.get("capstone")}
        assert stages <= {q["stage"] for q in diag[pid]["questions"]}, pid
    usage: dict[str, set[str]] = {}
    for p in c.paths:
        for s in p["stages"]:
            for it in s.get("items") or []:
                usage.setdefault(it["ref"], set()).add(p["id"])
    assert any(len(paths) >= 2 for paths in usage.values()), "no lesson is shared by two paths"
