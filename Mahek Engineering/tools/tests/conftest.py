from __future__ import annotations

import textwrap
from pathlib import Path

import pytest

TRACKS = """
tracks:
  - {id: python, title: Python, topics: [Async programming]}
cs_subjects: []
"""

RESOURCES = """
providers:
  - {id: docs, name: Docs, url: "https://example.org", kind: docs}
resources:
  - id: r1
    title: A doc
    provider: docs
    type: doc
    url: "https://example.org/a"
    subject: python
    difficulty: beginner
    language: en
    free_status: free
    free_confirmed: true
    quality_note: Good
    last_verified: 2026-12-02
"""

COURSE = """
id: course.c
title: C
track: python
chapters:
  - id: chapter.c.1
    title: One
    lessons: [lesson.a, lesson.b]
"""

PATH = """
id: path.p
title: P
stages:
  - id: stage.p.1
    title: S1
    items:
      - {type: lesson, ref: lesson.a}
      - {type: lesson, ref: lesson.b}
"""


def lesson(lid: str, prereqs: list[str] | None = None, extra: str = "") -> str:
    pre = "[" + ", ".join(prereqs or []) + "]"
    return textwrap.dedent(f"""\
        ---
        id: {lid}
        title: Lesson {lid}
        type: text
        track: python
        objectives: [Learn it]
        prerequisites: {pre}
        references:
          - {{resource: r1, role: primary}}
        quiz:
          - {{id: q.{lid}, stem: "Q?", options: [a, b], answer: 1, explanation: "b"}}
        completion: "quiz >= 80%"
        not_applicable: [real_world, visual, walkthrough, guided_exercise, independent_exercise, assignment]
        {extra}
        ---
        Body with <script>alert(1)</script> and **bold**.
        """)


@pytest.fixture
def content_dir(tmp_path: Path) -> Path:
    """A small, valid content tree. Tests break it one rule at a time."""
    (tmp_path / "courses").mkdir()
    (tmp_path / "paths").mkdir()
    (tmp_path / "lessons").mkdir()
    (tmp_path / "tracks.yaml").write_text(TRACKS)
    (tmp_path / "resources.yaml").write_text(RESOURCES)
    (tmp_path / "courses" / "c.yaml").write_text(COURSE)
    (tmp_path / "paths" / "p.yaml").write_text(PATH)
    (tmp_path / "lessons" / "lesson.a.md").write_text(lesson("lesson.a"))
    (tmp_path / "lessons" / "lesson.b.md").write_text(lesson("lesson.b", ["lesson.a"]))
    return tmp_path
