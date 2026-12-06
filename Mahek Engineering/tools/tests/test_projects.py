"""M8: project briefs with milestones and a four-level rubric tied to skills."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import yaml

from labcontent import load_content
from labcontent.compile import compile_content
from labcontent.validate import collect_errors

REPO_CONTENT = Path(__file__).resolve().parents[2] / "content"

LEVELS = {"Not yet": "a", "Partly": "b", "Meets": "c", "Exceeds": "d"}


def project(**over: object) -> dict:
    p = {
        "id": "project.p", "title": "P", "category": "Python projects", "summary": "Do a thing.",
        "brief": "Build **it**. <script>x</script>", "est_hours": 5, "skills": ["Async programming"],
        "resources": ["r1"], "prerequisites": ["lesson.a"],
        "milestones": [{"id": f"m{i}", "title": f"M{i}", "tasks": [f"Task `{i}`"], "done_when": "Works"}
                       for i in range(3)],
        "rubric": [{"id": f"r{i}", "criterion": f"C{i}", "skill": "Async programming", "levels": dict(LEVELS)}
                   for i in range(4)],
        "stretch": ["More"],
    }
    p.update(over)
    return p


@pytest.fixture
def with_projects(content_dir: Path) -> Path:
    t = content_dir / "tracks.yaml"
    t.write_text(t.read_text().replace(
        "tracks:\n", "tracks:\n  - {id: projects, title: Projects, topics: [Python projects]}\n"))
    (content_dir / "projects").mkdir()
    return content_dir


def write(root: Path, p: dict) -> list[str]:
    (root / "projects" / "p.yaml").write_text(yaml.safe_dump(p, sort_keys=False))
    return collect_errors(load_content(root))


def test_valid_project(with_projects: Path) -> None:
    assert write(with_projects, project()) == []


@pytest.mark.parametrize(("over", "message"), [
    ({"category": "Knitting projects"}, "is not a topic of the projects track"),
    ({"skills": ["Async programming", "Juggling"]}, "skill 'Juggling' is not a known topic"),
    ({"resources": ["nope"]}, "unknown resource 'nope'"),
    ({"prerequisites": ["lesson.zz"]}, "unknown prerequisite lesson 'lesson.zz'"),
    ({"est_hours": "a weekend"}, "est_hours must be a whole number"),
    ({"brief": ""}, "missing 'brief'"),
])
def test_project_fields(with_projects: Path, over: dict, message: str) -> None:
    errs = write(with_projects, project(**over))
    assert any(message in e for e in errs), errs


def test_milestones_and_rubric_minimums(with_projects: Path) -> None:
    p = project()
    p["milestones"] = p["milestones"][:2]
    p["rubric"] = p["rubric"][:3]
    errs = write(with_projects, p)
    assert any("at least 3 milestones (has 2)" in e for e in errs), errs
    assert any("at least 4 rubric criteria (has 3)" in e for e in errs), errs
    p = project()
    del p["milestones"][0]["done_when"]
    assert any("needs id, title, tasks and done_when" in e for e in write(with_projects, p))


def test_rubric_levels_must_be_the_four_in_order(with_projects: Path) -> None:
    p = project()
    p["rubric"][0]["levels"] = {"Exceeds": "d", "Meets": "c", "Partly": "b", "Not yet": "a"}
    p["rubric"][1]["levels"] = {"Not yet": "a", "Partly": "", "Meets": "c", "Exceeds": "d"}
    errs = write(with_projects, p)
    assert sum("needs the levels" in e for e in errs) == 2, errs


def test_every_skill_is_assessed_and_criteria_use_project_skills(with_projects: Path) -> None:
    t = with_projects / "tracks.yaml"
    t.write_text(t.read_text().replace("topics: [Async programming]", "topics: [Async programming, Type hints]"))
    p = project(skills=["Async programming", "Type hints"])
    errs = write(with_projects, p)
    assert any("skill 'Type hints' is not assessed by any rubric criterion" in e for e in errs), errs
    p = project()
    p["rubric"][0]["skill"] = "Type hints"
    assert any("is not one of the project's skills" in e for e in write(with_projects, p))


def test_duplicate_milestone_ids(with_projects: Path) -> None:
    p = project()
    p["milestones"][1]["id"] = "m0"
    assert any("milestone id 'm0' is used 2 times" in e for e in write(with_projects, p))


def test_stage_can_include_a_project(with_projects: Path) -> None:
    write(with_projects, project())
    path = with_projects / "paths" / "p.yaml"
    path.write_text(path.read_text() + "  - id: stage.p.cap\n    title: Cap\n    capstone: true\n    items:\n"
                    "      - {type: project, ref: project.p}\n")
    assert collect_errors(load_content(with_projects)) == []
    path.write_text(path.read_text().replace("ref: project.p}", "ref: project.missing}"))
    assert any("unknown project 'project.missing'" in e for e in collect_errors(load_content(with_projects)))


def test_project_compiles_with_escaped_markdown(with_projects: Path, tmp_path: Path) -> None:
    write(with_projects, project(capstone=True))
    out = tmp_path / "out"
    compile_content(load_content(with_projects), out)
    catalog = json.loads((out / "catalog.json").read_text())
    assert catalog["projects"] == [{
        "id": "project.p", "title": "P", "category": "Python projects", "capstone": True, "level": "", "est_hours": 5,
        "summary": "Do a thing.", "skills": ["Async programming"], "milestones": ["m0", "m1", "m2"],
        "rubric": [{"id": f"r{i}", "criterion": f"C{i}", "skill": "Async programming"} for i in range(4)],
    }]
    full = json.loads((out / "projects" / "project.p.json").read_text())
    assert "<strong>it</strong>" in full["brief_html"] and "<script>" not in full["brief_html"]
    assert full["milestones"][0]["tasks_html"] == ["Task <code>0</code>"]
    assert full["rubric"][0]["levels_html"]["Meets"] == "c"
    search = json.loads((out / "search.json").read_text())
    assert any(d["id"] == "project.p" and d["href"] == "#/projects/project.p" for d in search)


def test_real_content_meets_m8() -> None:
    """At least 8 projects, one per category of the projects track, each with milestones and a rubric."""
    c = load_content(REPO_CONTENT)
    assert collect_errors(c) == []
    categories = {t for tr in c.tracks if tr["id"] == "projects" for t in tr["topics"]}
    assert len(c.projects) >= 8
    assert categories == {p["category"] for p in c.projects}
    capstones = {it["ref"] for p in c.paths for s in p["stages"] if s.get("capstone") for it in s.get("items") or []}
    assert {"project.backend.bookmarks-api", "project.rag.ask-my-notes"} <= capstones
