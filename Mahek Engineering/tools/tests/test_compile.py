from __future__ import annotations

import json
from pathlib import Path

import pytest

from labcontent import ValidationError, load_content
from labcontent.compile import compile_content

from .conftest import lesson

REPO_CONTENT = Path(__file__).resolve().parents[2] / "content"


def test_compile_writes_catalog_lessons_and_search(content_dir: Path, tmp_path: Path) -> None:
    out = tmp_path / "out"
    stats = compile_content(load_content(content_dir), out)
    assert stats["lessons"] == 2
    catalog = json.loads((out / "catalog.json").read_text())
    assert catalog["schema_version"] == 1
    assert [le["id"] for le in catalog["lessons"]] == ["lesson.a", "lesson.b"]
    assert catalog["lessons"][1]["course"] == "course.c"
    assert catalog["resources"][0]["last_verified"] == "2026-12-02"
    a = json.loads((out / "lessons" / "lesson.a.json").read_text())
    assert "_file" not in a and "explanation_md" not in a
    search = json.loads((out / "search.json").read_text())
    assert {d["kind"] for d in search} >= {"lesson", "resource", "topic", "path"}


def test_raw_html_in_lessons_is_escaped(content_dir: Path, tmp_path: Path) -> None:
    out = tmp_path / "out"
    compile_content(load_content(content_dir), out)
    html = json.loads((out / "lessons" / "lesson.a.json").read_text())["explanation_html"]
    assert "<script>" not in html
    assert "&lt;script&gt;" in html
    assert "<strong>bold</strong>" in html


def test_short_fields_get_inline_html(content_dir: Path, tmp_path: Path) -> None:
    text = (content_dir / "lessons" / "lesson.a.md").read_text().replace(
        "objectives: [Learn it]", 'objectives: ["Use `gather` safely <b>now</b>"]')
    (content_dir / "lessons" / "lesson.a.md").write_text(text)
    out = tmp_path / "out"
    compile_content(load_content(content_dir), out)
    lesson = json.loads((out / "lessons" / "lesson.a.json").read_text())
    assert lesson["objectives_html"] == ["Use <code>gather</code> safely &lt;b&gt;now&lt;/b&gt;"]
    assert lesson["quiz"][0]["options_html"] == ["a", "b"]


def test_compile_refuses_invalid_content(content_dir: Path, tmp_path: Path) -> None:
    (content_dir / "lessons" / "lesson.a.md").write_text(lesson("lesson.a", ["lesson.b"]))
    with pytest.raises(ValidationError):
        compile_content(load_content(content_dir), tmp_path / "out")
    assert not (tmp_path / "out").exists()


def test_real_content_is_valid(tmp_path: Path) -> None:
    """The curriculum in Mahek Engineering/content must always compile."""
    stats = compile_content(load_content(REPO_CONTENT), tmp_path / "out")
    assert stats["lessons"] >= 2


def test_markdown_never_emits_raw_html_or_script_links():
    from labcontent.compile import _md

    out = _md.render("<img src=x onerror=alert(1)> [a](javascript:alert(1)) [b](data:text/html,x) [c](https://ok.example)")
    assert "<img" not in out and 'href="javascript:' not in out and 'href="data:' not in out
    assert '<a href="https://ok.example">c</a>' in out
