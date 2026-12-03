from __future__ import annotations

import json
from pathlib import Path

import pytest
import yaml

from labcontent import load_content
from labcontent.atlas_import import build_review, read_atlas_data, write_review
from labcontent.validate import collect_errors

ATLAS_INDEX = Path(__file__).resolve().parents[3] / "index.html"

TINY = {"chapters": [
    {"id": "server", "title": "Building servers", "phase": 1, "topics": [
        {"id": "framework", "title": "Web frameworks", "level": "Beginner", "mins": 60, "pre": ["http"],
         "ideas": ["One", "Two"], "why": "Because", "lectures": [{"t": "L", "u": "https://e.org/l", "by": "X"}],
         "papers": [], "reads": [], "repos": [{"r": "a/b", "d": "repo"}],
         "projects": [{"n": "P", "l": "Beginner", "d": "Build it"}]}]},
    {"id": "growth", "title": "Distribute", "phase": 8, "topics": [
        {"id": "launch", "title": "Launching", "pre": []}]},
]}


def tiny_html(tmp_path: Path) -> Path:
    p = tmp_path / "index.html"
    p.write_text("<script>const DATA=" + json.dumps(TINY) + ";\nconst CONFIG={};\n</script>")
    return p


def test_maps_fields_and_marks_everything_for_review(tmp_path: Path) -> None:
    review = build_review(read_atlas_data(tiny_html(tmp_path)))
    first, second = review["topics"]
    assert first["proposed_lesson_id"] == "lesson.atlas.framework"
    assert first["proposed_track"] == "backend"
    assert first["objectives"] == ["One", "Two"] and first["real_world"] == "Because"
    assert first["prerequisites"] == ["lesson.atlas.http"]
    assert {r["verify_status"] for r in first["candidate_resources"]} == {"unverified"}
    assert first["candidate_resources"][-1]["url"] == "https://github.com/a/b"
    assert first["decision"] == "pending"
    assert second["proposed_track"] is None and "outside the Lab" in second["note"]
    assert review["summary"] == {"topics": 2, "mapped": 1, "unmapped": 1, "candidate_links": 2}


def test_review_file_is_never_compiled(tmp_path: Path, content_dir: Path) -> None:
    before = [le["id"] for le in load_content(content_dir).lessons]
    write_review(tiny_html(tmp_path), content_dir / "review" / "atlas-import.yaml")
    after = load_content(content_dir)
    assert [le["id"] for le in after.lessons] == before  # the loader never reads content/review/
    assert collect_errors(after) == []


@pytest.mark.skipif(not ATLAS_INDEX.exists(), reason="Engineer's Atlas index.html not present")
def test_real_atlas_has_126_topics_with_unique_ids(tmp_path: Path) -> None:
    out = tmp_path / "atlas.yaml"
    summary = write_review(ATLAS_INDEX, out)
    assert summary["topics"] == 126
    data = yaml.safe_load(out.read_text())
    ids = [t["proposed_lesson_id"] for t in data["topics"]]
    assert len(ids) == len(set(ids))
    known = set(ids)
    dangling = {p for t in data["topics"] for p in t["prerequisites"] if p not in known}
    assert dangling == set()
