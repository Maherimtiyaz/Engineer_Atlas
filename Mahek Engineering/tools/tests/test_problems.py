from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

from labcontent import load_content
from labcontent.compile import build_problem, compile_content
from labcontent.harness import problem_test_filename, runner_source
from labcontent.problems import check_problem
from labcontent.validate import collect_errors

REPO_CONTENT = Path(__file__).resolve().parents[2] / "content"

PROBLEM = """\
id: problem.add-two
kind: solve
title: Add two
pattern: Arrays
difficulty: easy
function: add_two
statement: Return `a + b`.
starter: |
  def add_two(a, b):
      ...
hints: [Use +.]
complexity: O(1)
tests:
- {args: [1, 2], expected: 3, visible: true}
- {args: [-1, 1], expected: 0, visible: false}
reference: |
  def add_two(a, b):
      return a + b
"""


@pytest.fixture
def with_problem(content_dir: Path) -> Path:
    (content_dir / "tracks.yaml").write_text((content_dir / "tracks.yaml").read_text().replace(
        "tracks:\n", "tracks:\n  - {id: dsa, title: DSA, topics: [Arrays]}\n"))
    (content_dir / "problems").mkdir()
    (content_dir / "problems" / "add-two.yaml").write_text(PROBLEM)
    (content_dir / "sheets").mkdir()
    (content_dir / "sheets" / "s.yaml").write_text("id: sheet.s\ntitle: S\nproblems: [problem.add-two]\n")
    return content_dir


def test_valid_problem_and_sheet(with_problem: Path) -> None:
    assert collect_errors(load_content(with_problem)) == []


@pytest.mark.parametrize("change, message", [
    ("- {args: [-1, 1], expected: 0, visible: false}\n", "needs at least one visible and one hidden test"),
    ("pattern: Arrays", "is not a DSA topic"),
    ("def add_two(a, b):\n      ...", "starter code must define add_two()"),
])
def test_problem_rules(with_problem: Path, change: str, message: str) -> None:
    f = with_problem / "problems" / "add-two.yaml"
    replacement = {"pattern: Arrays": "pattern: Cooking", "def add_two(a, b):\n      ...": "def other():\n      ..."}
    text = f.read_text()
    text = text.replace(change, "") if change.startswith("- {") else text.replace(change, replacement[change])
    f.write_text(text)
    assert any(message in e for e in collect_errors(load_content(with_problem)))


def test_sheet_must_reference_real_problems(with_problem: Path) -> None:
    (with_problem / "sheets" / "s.yaml").write_text("id: sheet.s\ntitle: S\nproblems: [problem.nope]\n")
    assert "sheet 'sheet.s': unknown problem 'problem.nope'" in collect_errors(load_content(with_problem))


def test_multi_select_questions(content_dir: Path) -> None:
    f = content_dir / "lessons" / "lesson.a.md"
    f.write_text(f.read_text().replace("answer: 1,", "answers: [0, 1],"))
    assert collect_errors(load_content(content_dir)) == []
    f.write_text(f.read_text().replace("answers: [0, 1],", "answers: [0, 0],"))
    assert any("answer index is out of range" in e for e in collect_errors(load_content(content_dir)))


def test_compiled_problem_never_contains_the_reference(with_problem: Path, tmp_path: Path) -> None:
    out = tmp_path / "out"
    compile_content(load_content(with_problem), out)
    data = json.loads((out / "problems" / "problem.add-two.json").read_text())
    assert "reference" not in data and "return a + b" not in json.dumps(data)
    assert data["visible_tests"] == [{"args": [1, 2], "expected": 3, "visible": True}]
    assert data["hidden_test_count"] == 1
    assert data["test_file_name"] == "test_add_two.py"


def test_check_problem_catches_a_wrong_test() -> None:
    p = yaml.safe_load(PROBLEM)
    assert check_problem(p).ok
    p["tests"][1]["expected"] = 99
    result = check_problem(p)
    assert not result.ok and "fails test 2" in result.detail


def test_check_problem_requires_debug_starters_to_fail() -> None:
    p = yaml.safe_load(PROBLEM) | {"kind": "debug"}
    p["starter"] = p["reference"]  # a "buggy" starter that is actually correct
    assert "passes every test" in check_problem(p).detail


@pytest.mark.parametrize("solution, passes", [
    ("def add_two(a, b):\n    return a + b\n", True),
    ("def add_two(a, b):\n    return a - b\n", False),
])
def test_downloadable_test_file_runs_with_pytest(tmp_path: Path, solution: str, passes: bool) -> None:
    p = yaml.safe_load(PROBLEM)
    (tmp_path / "solution.py").write_text(solution)
    (tmp_path / problem_test_filename(p)).write_text(runner_source(p))
    proc = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", problem_test_filename(p)],
                          cwd=tmp_path, capture_output=True, text=True)
    assert (proc.returncode == 0) is passes, proc.stdout


def test_real_problems_meet_m4_acceptance() -> None:
    """M4: at least 40 problems covering all 13 DSA patterns; every reference passes; tests are checked."""
    c = load_content(REPO_CONTENT)
    solve = [p for p in c.problems if p["kind"] == "solve"]
    patterns = {t for tr in c.tracks if tr["id"] == "dsa" for t in tr["topics"]}
    assert len(solve) >= 40
    assert {p["pattern"] for p in solve} == patterns
    assert all(any(t["visible"] for t in p["tests"]) and any(not t["visible"] for t in p["tests"]) for p in c.problems)


def _real_problems() -> list[dict]:
    return load_content(REPO_CONTENT).problems


@pytest.mark.parametrize("problem", _real_problems(), ids=lambda p: p["id"])
def test_every_downloadable_test_file_passes_with_the_reference(problem: dict, tmp_path: Path) -> None:
    """The exact file a learner downloads must pass for a correct solution (including linked-list and tree
    problems, whose solutions build their own nodes)."""
    if problem["kind"] == "debug":
        pytest.skip("debugging challenges are checked by check_problem (the buggy starter may never finish)")
    compiled = build_problem(problem)
    (tmp_path / "solution.py").write_text(problem["reference"])
    (tmp_path / compiled["test_file_name"]).write_text(compiled["test_file"])
    proc = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", compiled["test_file_name"]],
                          cwd=tmp_path, capture_output=True, text=True, timeout=60)
    assert proc.returncode == 0, proc.stdout


def test_every_real_problem_is_verified() -> None:
    bad = [(p["id"], r.detail) for p in _real_problems() if not (r := check_problem(p)).ok]
    assert bad == []
