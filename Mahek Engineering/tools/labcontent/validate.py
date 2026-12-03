"""Validation rules. Every rule returns human-readable messages naming the file and the ID."""

from __future__ import annotations

from collections import Counter
from datetime import date
from typing import Any

from .load import Content

FREE_STATUS = {"free", "free_account", "free_audit", "freemium", "paid"}
LANGUAGES = {"en", "hi"}
RESOURCE_TYPES = {"playlist", "video", "doc", "course", "book", "lab", "repo"}
LESSON_TYPES = {"video", "text", "note", "exercise"}
STAGE_ITEM_TYPES = {"lesson", "course", "chapter"}
LESSON_REQUIRED = ("id", "title", "type", "track", "objectives", "completion")


class ValidationError(Exception):
    def __init__(self, errors: list[str]):
        super().__init__(f"{len(errors)} content error(s):\n" + "\n".join(f"  - {e}" for e in errors))
        self.errors = errors


def _ids(items: list[dict[str, Any]], kind: str, errors: list[str]) -> list[str]:
    out = []
    for i, item in enumerate(items):
        item_id = item.get("id")
        if not item_id:
            where = item.get("_file") or f"{kind} #{i + 1}"
            errors.append(f"{where}: {kind} is missing an 'id'")
            continue
        out.append(str(item_id))
    return out


def _find_cycle(graph: dict[str, list[str]]) -> list[str] | None:
    """Return one cycle in a directed graph as a list of nodes, or None."""
    WHITE, GREY, BLACK = 0, 1, 2
    colour = {n: WHITE for n in graph}
    stack: list[str] = []

    def visit(node: str) -> list[str] | None:
        colour[node] = GREY
        stack.append(node)
        for nxt in graph.get(node, []):
            if colour.get(nxt, BLACK) == GREY:
                return stack[stack.index(nxt):] + [nxt]
            if colour.get(nxt) == WHITE:
                found = visit(nxt)
                if found:
                    return found
        stack.pop()
        colour[node] = BLACK
        return None

    for n in graph:
        if colour[n] == WHITE:
            found = visit(n)
            if found:
                return found
    return None


def collect_errors(c: Content) -> list[str]:
    errors: list[str] = list(c.load_errors)

    track_ids = _ids(c.tracks, "track", errors)
    subject_ids = _ids(c.cs_subjects, "cs subject", errors)
    provider_ids = _ids(c.providers, "provider", errors)
    resource_ids = _ids(c.resources, "resource", errors)
    course_ids = _ids(c.courses, "course", errors)
    path_ids = _ids(c.paths, "path", errors)
    lesson_ids = _ids(c.lessons, "lesson", errors)
    chapter_ids = [str(ch.get("id")) for co in c.courses for ch in co.get("chapters") or [] if ch.get("id")]
    stage_ids = [str(s.get("id")) for p in c.paths for s in p.get("stages") or [] if s.get("id")]

    all_ids = (track_ids + subject_ids + provider_ids + resource_ids + course_ids + path_ids + lesson_ids
               + chapter_ids + stage_ids)
    for dup, n in Counter(all_ids).items():
        if n > 1:
            errors.append(f"duplicate id '{dup}' is used {n} times; ids must be unique across all content")

    tracks, resources, lessons = set(track_ids), set(resource_ids), set(lesson_ids)
    subjects = set(subject_ids)

    # Resources
    for r in c.resources:
        rid = r.get("id", "?")
        url = r.get("url")
        if not url:
            errors.append(f"resource '{rid}': missing 'url'")
        elif not str(url).startswith("https://"):
            errors.append(f"resource '{rid}': url must start with https:// (got {url})")
        if r.get("provider") not in set(provider_ids):
            errors.append(f"resource '{rid}': unknown provider '{r.get('provider')}'")
        if r.get("type") not in RESOURCE_TYPES:
            errors.append(f"resource '{rid}': type must be one of {sorted(RESOURCE_TYPES)}")
        if r.get("free_status") not in FREE_STATUS:
            errors.append(f"resource '{rid}': free_status must be one of {sorted(FREE_STATUS)}")
        if r.get("language") not in LANGUAGES:
            errors.append(f"resource '{rid}': language must be one of {sorted(LANGUAGES)}")
        if not isinstance(r.get("last_verified"), date):
            errors.append(f"resource '{rid}': 'last_verified' must be a date (YYYY-MM-DD)")
        if r.get("subject") not in tracks | subjects:
            errors.append(f"resource '{rid}': subject '{r.get('subject')}' is not a track or CS subject")

    for s in c.cs_subjects:
        for ref in s.get("resources") or []:
            if ref not in resources:
                errors.append(f"cs subject '{s.get('id')}': unknown resource '{ref}'")

    # Lessons
    lesson_in_course: Counter[str] = Counter()
    for co in c.courses:
        if co.get("track") not in tracks:
            errors.append(f"course '{co.get('id')}': unknown track '{co.get('track')}'")
        for ch in co.get("chapters") or []:
            if not ch.get("id"):
                errors.append(f"course '{co.get('id')}': a chapter is missing an 'id'")
            for lid in ch.get("lessons") or []:
                if lid not in lessons:
                    errors.append(f"course '{co.get('id')}': unknown lesson '{lid}'")
                lesson_in_course[lid] += 1

    graph: dict[str, list[str]] = {}
    for le in c.lessons:
        lid = le.get("id", le.get("_file", "?"))
        for key in LESSON_REQUIRED:
            if not le.get(key):
                errors.append(f"lesson '{lid}': missing required field '{key}'")
        if le.get("type") and le.get("type") not in LESSON_TYPES:
            errors.append(f"lesson '{lid}': type must be one of {sorted(LESSON_TYPES)}")
        if le.get("track") and le.get("track") not in tracks:
            errors.append(f"lesson '{lid}': unknown track '{le.get('track')}'")
        if le.get("id") and lesson_in_course[le["id"]] != 1:
            errors.append(f"lesson '{lid}': must belong to exactly one course chapter "
                          f"(found {lesson_in_course[le['id']]})")
        prereqs = [str(p) for p in le.get("prerequisites") or []]
        for p in prereqs:
            if p not in lessons:
                errors.append(f"lesson '{lid}': unknown prerequisite '{p}'")
        graph[str(lid)] = [p for p in prereqs if p in lessons]
        for ref in le.get("references") or []:
            if ref.get("resource") not in resources:
                errors.append(f"lesson '{lid}': unknown resource '{ref.get('resource')}'")
        for q in le.get("quiz") or []:
            opts = q.get("options") or []
            ans = q.get("answer")
            if not q.get("id") or not q.get("stem") or len(opts) < 2:
                errors.append(f"lesson '{lid}': quiz question needs id, stem and at least 2 options")
            elif not isinstance(ans, int) or not 0 <= ans < len(opts):
                errors.append(f"lesson '{lid}': quiz '{q.get('id')}' answer index is out of range")

    cycle = _find_cycle(graph)
    if cycle:
        errors.append("prerequisite cycle: " + " -> ".join(cycle))

    # Paths
    chapters = set(chapter_ids)
    courses = set(course_ids)
    for p in c.paths:
        for st in p.get("stages") or []:
            items = st.get("items") or []
            if not items and not st.get("planned"):
                errors.append(f"path '{p.get('id')}': stage '{st.get('id')}' has no items "
                              "(mark it 'planned: true')")
            for it in items:
                kind, ref = it.get("type"), it.get("ref")
                target = {"lesson": lessons, "course": courses, "chapter": chapters}.get(kind)
                if kind not in STAGE_ITEM_TYPES or target is None:
                    errors.append(f"path '{p.get('id')}': stage item type must be one of "
                                  f"{sorted(STAGE_ITEM_TYPES)}")
                elif ref not in target:
                    errors.append(f"path '{p.get('id')}': unknown {kind} '{ref}'")

    return errors


def validate(c: Content) -> None:
    errors = collect_errors(c)
    if errors:
        raise ValidationError(errors)
