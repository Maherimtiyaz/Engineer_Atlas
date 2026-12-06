from __future__ import annotations

import json

import pytest

from labserver.config import DEFAULT_CONTENT_DIR
from labserver.content import ContentIndex, strip_html


@pytest.fixture(scope="module")
def index() -> ContentIndex:
    return ContentIndex(DEFAULT_CONTENT_DIR)


@pytest.mark.parametrize("query, expected", [
    ("what is a deadlock", "lesson.cs.os.deadlocks"),
    ("difference between tcp and udp", "lesson.cs.networks.tcp-and-udp"),
    ("tls handshake certificates", "lesson.cs.networks.tls"),
    ("acid atomicity durability", "lesson.cs.dbms.acid"),
    ("asyncio event loop coroutine", "lesson.python.async.coroutines-and-the-loop"),
])
def test_search_finds_the_lesson(index, query, expected):
    assert index.search(query, limit=3)[0]["id"] == expected


def test_search_by_kind(index):
    results = index.search("sorted array", kind="problem")
    assert results and all(r["kind"] == "problem" for r in results)


def test_problem_view_hides_hidden_tests_and_the_test_file(index):
    view = index.problem_view("problem.two-sum")
    assert view["visible_tests"] and "check_tests" not in view and "test_file" not in view
    raw = index.problems["problem.two-sum"]
    hidden = [t for t in raw["check_tests"] if not t["visible"]]
    text = json.dumps(view)
    assert all(json.dumps(t["args"]) not in text for t in hidden)


def test_lesson_view(index):
    v = index.lesson_view("lesson.cs.dbms.acid")
    assert v["title"] == "ACID" and "Atomicity" in v["explanation"] and "<" not in v["explanation"][:50]
    assert v["references"] and all(r["id"] in index.resources for r in v["references"])
    assert index.lesson_view("lesson.nope") is None


def test_every_doc_has_a_link(index):
    assert all(d.href for d in index.docs.values())
    assert {d.kind for d in index.docs.values()} == {"lesson", "resource", "problem", "path", "project"}


def test_strip_html():
    assert strip_html("<p>a &amp; b</p><li>c</li>") == "a & b\nc"
    assert strip_html(["<b>x</b>", "y"]) == "x\ny"


def test_projects_are_indexed_and_viewable(index):
    assert len(index.projects) == 8
    results = index.search("retrieval augmented notes evaluation", kind="project")
    assert results and results[0]["id"] == "project.rag.ask-my-notes"
    assert index.docs["project.backend.bookmarks-api"].href == "#/projects/project.backend.bookmarks-api"
    view = index.project_view("project.backend.bookmarks-api")
    assert len(view["milestones"]) == 5 and [r["id"] for r in view["rubric"]] == ["r1", "r2", "r3", "r4", "r5", "r6"]
    assert set(view["rubric"][0]["levels"]) == {"Not yet", "Partly", "Meets", "Exceeds"}
    assert index.project_view("project.nope") is None
