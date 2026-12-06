"""Compile validated content to the static JSON the web app reads.

Output layout (inside --out):
  catalog.json             tracks, CS subjects, providers, resources, courses, paths, lesson index
  lessons/<lesson-id>.json one file per lesson, loaded only when the lesson is opened
  search.json              documents for the in-browser search index
"""

from __future__ import annotations

import json
import shutil
from datetime import date
from pathlib import Path
from typing import Any

from markdown_it import MarkdownIt

from .harness import HELPER_SOURCE, problem_test_filename, runner_source
from .load import Content
from .validate import validate

SCHEMA_VERSION = 1

# CommonMark with raw HTML disabled: any HTML in a lesson is escaped, never rendered.
_md = MarkdownIt("commonmark", {"html": False, "linkify": False})


def _clean(obj: Any) -> Any:
    """Drop private keys (leading underscore) and make dates JSON-safe."""
    if isinstance(obj, dict):
        return {k: _clean(v) for k, v in obj.items() if not str(k).startswith("_")}
    if isinstance(obj, list):
        return [_clean(v) for v in obj]
    if isinstance(obj, date):
        return obj.isoformat()
    return obj


def _md_to_html(text: str | None) -> str:
    return _md.render(text or "")


def _resources_with_status(c: Content) -> list[dict[str, Any]]:
    """Attach the latest link-check result; a newer successful check moves last_verified forward."""
    out = []
    for r in c.resources:
        r = dict(r)
        st = c.link_status.get(r["id"]) or {}
        r["link_status"] = st.get("status", "unchecked")
        pl = c.playlists.get(r["id"])
        if pl:
            r["item_count"] = pl.get("item_count")
            r["items_fetched"] = pl.get("fetched")
        verified = st.get("verified")
        previous = r.get("last_verified")
        if isinstance(verified, date) and (not isinstance(previous, date) or verified > previous):
            r["last_verified"] = verified
        out.append(r)
    return out


def build_catalog(c: Content) -> dict[str, Any]:
    lesson_location: dict[str, dict[str, str]] = {}
    courses = []
    for co in c.courses:
        chapters = []
        for ch in co.get("chapters") or []:
            for lid in ch.get("lessons") or []:
                lesson_location[lid] = {"course": co["id"], "chapter": ch["id"]}
            chapters.append({"id": ch["id"], "title": ch.get("title", ""),
                             "lessons": list(ch.get("lessons") or [])})
        courses.append({
            "id": co["id"], "title": co.get("title", ""), "track": co.get("track"),
            "level": co.get("level"), "summary": co.get("summary", ""), "chapters": chapters,
        })

    lessons = [{
        "id": le["id"], "title": le["title"], "type": le["type"], "track": le["track"],
        "topics": le.get("topics") or [], "est_min": le.get("est_min"),
        "prerequisites": le.get("prerequisites") or [], **lesson_location[le["id"]],
    } for le in c.lessons]

    return _clean({
        "schema_version": SCHEMA_VERSION,
        "tracks": c.tracks,
        "cs_subjects": c.cs_subjects,
        "providers": c.providers,
        "resources": _resources_with_status(c),
        "courses": courses,
        "paths": c.paths,
        "lessons": lessons,
        "problems": [{
            "id": p["id"], "kind": p["kind"], "title": p["title"], "pattern": p["pattern"],
            "difficulty": p["difficulty"],
        } for p in c.problems],
        "sheets": [_clean(s) for s in c.sheets],
        "assessments": [{
            "id": a["id"], "kind": a["kind"], "path": a.get("path", ""), "title": a.get("title", ""),
            "questions": len(a.get("questions") or []), "coding": len(a.get("coding") or []),
            **({"pass_rule": a["pass_rule"]} if a.get("pass_rule") else {}),
        } for a in c.assessments],
        "projects": [{
            "id": p["id"], "title": p["title"], "category": p["category"], "capstone": bool(p.get("capstone")),
            "level": p.get("level", ""), "est_hours": p.get("est_hours"), "summary": p["summary"],
            "skills": p["skills"], "milestones": [m["id"] for m in p["milestones"]],
            "rubric": [{"id": r["id"], "criterion": r["criterion"], "skill": r["skill"]} for r in p["rubric"]],
        } for p in c.projects],
    })


def _inline(text: Any) -> str:
    """Inline Markdown (code, emphasis, links) for short fields; raw HTML stays escaped."""
    return _md.renderInline(str(text or ""))


INLINE_FIELDS = ("real_world", "guided_exercise", "independent_exercise", "assignment", "completion", "visual_caption")


def build_lesson(le: dict[str, Any]) -> dict[str, Any]:
    out = _clean(le)
    out.pop("explanation_md", None)
    out["explanation_html"] = _md_to_html(le.get("explanation_md"))
    out["objectives_html"] = [_inline(o) for o in le.get("objectives") or []]
    for key in INLINE_FIELDS:
        if le.get(key):
            out[f"{key}_html"] = _inline(le[key])
    for q in out.get("quiz") or []:
        q["stem_html"] = _inline(q.get("stem"))
        q["options_html"] = [_inline(o) for o in q.get("options") or []]
        if q.get("explanation"):
            q["explanation_html"] = _inline(q["explanation"])
    return out


def build_assessment(a: dict[str, Any]) -> dict[str, Any]:
    out = _clean(a)
    if out.get("intro"):
        out["intro_html"] = _inline(out["intro"])
    for q in out.get("questions") or []:
        q["stem_html"] = _inline(q.get("stem"))
        q["options_html"] = [_inline(o) for o in q.get("options") or []]
        if q.get("explanation"):
            q["explanation_html"] = _inline(q["explanation"])
    for x in out.get("coding") or []:
        x["prompt_html"] = _inline(x.get("prompt"))
        x["solved_when_html"] = _inline(x.get("solved_when"))
    return out


def build_problem(p: dict[str, Any]) -> dict[str, Any]:
    """Everything the app needs, minus the reference solution."""
    out = _clean(p)
    out.pop("reference", None)
    out["statement_html"] = _md_to_html(p.get("statement"))
    out["hints_html"] = [_inline(h) for h in p.get("hints") or []]
    out["visible_tests"] = [t for t in p.get("tests") or [] if t.get("visible")]
    out["hidden_test_count"] = sum(1 for t in p.get("tests") or [] if not t.get("visible"))
    out.pop("tests", None)
    # The downloadable test file contains every case (hidden ones too): in this browser-only version tests are
    # for self-practice, not tamper-proof grading (docs/CODE_EXECUTION_SECURITY.md §2).
    # All cases, for in-browser Check (M5a). Hidden cases are shown only as pass/fail in the app.
    out["check_tests"] = [{"args": t["args"], "expected": t["expected"], "visible": bool(t.get("visible"))}
                          for t in p.get("tests") or []]
    out["test_file_name"] = problem_test_filename(p)
    out["test_file"] = runner_source(p)
    return out


def build_search(c: Content) -> list[dict[str, str]]:
    docs = []
    for le in c.lessons:
        text = " ".join([le.get("explanation_md", ""), " ".join(le.get("objectives") or []),
                         " ".join(le.get("topics") or [])])
        docs.append({"id": le["id"], "kind": "lesson", "title": le["title"], "text": text,
                     "href": f"#/lessons/{le['id']}"})
    for r in c.resources:
        docs.append({"id": r["id"], "kind": "resource", "title": r["title"],
                     "text": f"{r.get('subject', '')} {r.get('provider', '')} {r.get('language', '')}",
                     "href": r["url"]})
    for t in c.tracks:
        docs.append({"id": f"track:{t['id']}", "kind": "topic", "title": t["title"],
                     "text": " ".join(t.get("topics") or []), "href": f"#/topics/{t['id']}"})
    for pr in c.problems:
        docs.append({"id": pr["id"], "kind": "problem", "title": pr["title"],
                     "text": f"{pr.get('pattern', '')} {pr.get('statement', '')}", "href": f"#/practice/{pr['id']}"})
    for pj in c.projects:
        docs.append({"id": pj["id"], "kind": "project", "title": pj["title"],
                     "text": " ".join([pj.get("category", ""), pj.get("summary", ""),
                                       " ".join(pj.get("skills") or [])]),
                     "href": f"#/projects/{pj['id']}"})
    for p in c.paths:
        docs.append({"id": p["id"], "kind": "path", "title": p["title"], "text": p.get("summary", ""),
                     "href": f"#/paths/{p['id']}"})
    return docs


def build_project(p: dict[str, Any]) -> dict[str, Any]:
    """The full project page: brief as Markdown, short fields as inline Markdown (raw HTML stays escaped)."""
    out = _clean(p)
    out["brief_html"] = _md_to_html(p.get("brief"))
    out["summary_html"] = _inline(p.get("summary"))
    for m in out["milestones"]:
        m["title_html"] = _inline(m.get("title"))
        m["tasks_html"] = [_inline(t) for t in m.get("tasks") or []]
        m["done_when_html"] = _inline(m.get("done_when"))
    for r in out["rubric"]:
        r["levels_html"] = {k: _inline(v) for k, v in (r.get("levels") or {}).items()}
    out["stretch_html"] = [_inline(s) for s in p.get("stretch") or []]
    return out


def compile_content(c: Content, out: Path | str) -> dict[str, int]:
    validate(c)
    out = Path(out)
    if out.exists():
        shutil.rmtree(out)
    (out / "lessons").mkdir(parents=True)
    (out / "assessments").mkdir()
    (out / "playlists").mkdir()
    (out / "problems").mkdir()
    (out / "projects").mkdir()

    def write(path: Path, data: Any) -> None:
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    write(out / "catalog.json", build_catalog(c))
    for le in c.lessons:
        write(out / "lessons" / f"{le['id']}.json", build_lesson(le))
    for a in c.assessments:
        write(out / "assessments" / f"{a['id']}.json", build_assessment(a))
    for p in c.problems:
        write(out / "problems" / f"{p['id']}.json", build_problem(p))
    for p in c.projects:
        write(out / "projects" / f"{p['id']}.json", build_project(p))
    # The same helper code the downloadable test files use, for the in-browser runner.
    (out / "harness.py").write_text(HELPER_SOURCE, encoding="utf-8")
    for rid, pl in c.playlists.items():
        write(out / "playlists" / f"{rid}.json", _clean(pl))
    search = build_search(c)
    write(out / "search.json", search)
    return {"lessons": len(c.lessons), "resources": len(c.resources), "paths": len(c.paths),
            "assessments": len(c.assessments), "problems": len(c.problems), "projects": len(c.projects),
            "search_docs": len(search)}
