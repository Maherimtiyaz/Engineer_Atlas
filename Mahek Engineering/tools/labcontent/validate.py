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
COURSE_LEVELS = {"beginner", "intermediate", "advanced"}
STAGE_ITEM_TYPES = {"lesson", "course", "chapter", "project"}
ASSESSMENT_KINDS = {"diagnostic", "stage_gate", "mock"}
# M2 acceptance: every diagnostic has at least this many questions and coding tasks.
DIAGNOSTIC_MIN_QUESTIONS = 12
DIAGNOSTIC_MIN_CODING = 3
PROBLEM_KINDS = {"solve", "debug"}
DIFFICULTIES = {"easy", "medium", "hard"}
# M7 stage gates: a gate with questions needs at least this many, so one lucky guess cannot pass it.
GATE_MIN_QUESTIONS = 5
PASS_RULE_KEYS = {"min_score", "min_problems_solved"}
# M8 projects: every rubric criterion has exactly these four levels, in this order.
RUBRIC_LEVELS = ("Not yet", "Partly", "Meets", "Exceeds")
PROJECT_MIN_MILESTONES = 3
PROJECT_MIN_CRITERIA = 4
PROJECT_REQUIRED = ("id", "title", "category", "summary", "brief", "skills", "milestones", "rubric")


def _question_errors(where: str, q: dict[str, Any]) -> list[str]:
    """A question has either `answer` (one index) or `answers` (several indices: multi-select)."""
    opts = q.get("options") or []
    if not q.get("id") or not q.get("stem") or len(opts) < 2:
        return [f"{where}: question needs id, stem and at least 2 options"]
    single, multi = q.get("answer"), q.get("answers")
    if (single is None) == (multi is None):
        return [f"{where}: question '{q.get('id')}' needs exactly one of 'answer' or 'answers'"]
    picks = [single] if multi is None else multi
    if not picks or not all(isinstance(a, int) and 0 <= a < len(opts) for a in picks) or len(set(picks)) != len(picks):
        return [f"{where}: question '{q.get('id')}' answer index is out of range"]
    return []


def gate_problem_ids(stage: dict[str, Any], problems: list[dict[str, Any]]) -> list[str]:
    """The problems that count towards a stage gate: every 'solve' problem whose pattern is a stage topic."""
    topics = set(stage.get("topics") or [])
    return [str(p["id"]) for p in problems if p.get("kind") == "solve" and p.get("pattern") in topics]


def _gate_errors(aid: str, a: dict[str, Any], stages: list[dict[str, Any]], c: Content) -> list[str]:
    """A stage gate (M7) is used by at least one stage and has a pass rule that can be met."""
    where = f"assessment '{aid}'"
    errs: list[str] = []
    if not stages:
        errs.append(f"{where}: no stage names this gate")
    if a.get("coding"):
        errs.append(f"{where}: a stage gate uses the stage's problems, not self-rated coding tasks")
    questions = a.get("questions") or []
    for q in questions:
        errs.extend(_question_errors(where, q))
    rule = a.get("pass_rule")
    if not isinstance(rule, dict) or not rule or set(rule) - PASS_RULE_KEYS:
        return errs + [f"{where}: pass_rule needs one or both of {sorted(PASS_RULE_KEYS)} and nothing else"]
    if "min_score" in rule:
        ms = rule["min_score"]
        if isinstance(ms, bool) or not isinstance(ms, int | float) or not 0 < ms <= 1:
            errs.append(f"{where}: pass_rule.min_score must be a fraction above 0 and at most 1")
        if len(questions) < GATE_MIN_QUESTIONS:
            errs.append(f"{where}: a gate with min_score needs at least {GATE_MIN_QUESTIONS} questions "
                        f"(has {len(questions)})")
    elif questions:
        errs.append(f"{where}: has questions but no pass_rule.min_score")
    if "min_problems_solved" in rule:
        n = rule["min_problems_solved"]
        if isinstance(n, bool) or not isinstance(n, int) or n < 1:
            errs.append(f"{where}: pass_rule.min_problems_solved must be a whole number of at least 1")
        else:
            for st in stages:
                have = len(gate_problem_ids(st, c.problems))
                if have < n:
                    errs.append(f"{where}: stage '{st.get('id')}' has {have} problems for its topics, fewer than "
                                f"min_problems_solved ({n})")
    return errs


def _project_errors(pr: dict[str, Any], categories: set[str], topics: set[str], resources: set[str],
                    lessons: set[str]) -> list[str]:
    """A project (M8): a brief, milestones and a four-level rubric whose criteria each evidence one skill."""
    pid = pr.get("id", pr.get("_file", "?"))
    where = f"project '{pid}'"
    errs = [f"{where}: missing '{k}'" for k in PROJECT_REQUIRED if not pr.get(k)]
    if errs:
        return errs
    if pr["category"] not in categories:
        errs.append(f"{where}: category '{pr['category']}' is not a topic of the projects track")
    skills = pr.get("skills") or []
    for sk in skills:
        if sk not in topics:
            errs.append(f"{where}: skill '{sk}' is not a known topic")
    for r in pr.get("resources") or []:
        if r not in resources:
            errs.append(f"{where}: unknown resource '{r}'")
    for le in pr.get("prerequisites") or []:
        if le not in lessons:
            errs.append(f"{where}: unknown prerequisite lesson '{le}'")
    if not isinstance(pr.get("est_hours"), int) or pr["est_hours"] < 1:
        errs.append(f"{where}: est_hours must be a whole number of hours")
    milestones = pr["milestones"]
    if len(milestones) < PROJECT_MIN_MILESTONES:
        errs.append(f"{where}: needs at least {PROJECT_MIN_MILESTONES} milestones (has {len(milestones)})")
    for m in milestones:
        if not m.get("id") or not m.get("title") or not m.get("tasks") or not m.get("done_when"):
            errs.append(f"{where}: milestone '{m.get('id')}' needs id, title, tasks and done_when")
    rubric = pr["rubric"]
    if len(rubric) < PROJECT_MIN_CRITERIA:
        errs.append(f"{where}: needs at least {PROJECT_MIN_CRITERIA} rubric criteria (has {len(rubric)})")
    for r in rubric:
        rid = r.get("id")
        if not rid or not r.get("criterion"):
            errs.append(f"{where}: rubric criterion '{rid}' needs id and criterion")
        if r.get("skill") not in skills:
            errs.append(f"{where}: rubric criterion '{rid}' skill '{r.get('skill')}' is not one of the "
                        "project's skills")
        levels = r.get("levels")
        if not isinstance(levels, dict) or tuple(levels) != RUBRIC_LEVELS or not all(levels.values()):
            errs.append(f"{where}: rubric criterion '{rid}' needs the levels {list(RUBRIC_LEVELS)} in that order, "
                        "each described")
    for sk in skills:
        if not any(r.get("skill") == sk for r in rubric):
            errs.append(f"{where}: skill '{sk}' is not assessed by any rubric criterion")
    for label, items in (("milestone", milestones), ("rubric criterion", rubric)):
        for dup, n in Counter(str(x.get("id")) for x in items).items():
            if n > 1:
                errs.append(f"{where}: {label} id '{dup}' is used {n} times")
    return errs


LESSON_REQUIRED = ("id", "title", "type", "track", "objectives", "completion")
# The 12-part lesson template (Phase 0 brief §8). Each part must be present, or named in `not_applicable`.
# `prerequisites` may be an empty list; `explanation` is the Markdown body below the front matter.
TEMPLATE_PARTS = ("objectives", "prerequisites", "explanation", "real_world", "visual", "references", "walkthrough",
                  "guided_exercise", "independent_exercise", "quiz", "assignment", "completion")
OPTIONAL_PARTS = {"visual", "walkthrough", "guided_exercise", "independent_exercise", "assignment", "quiz",
                  "references", "real_world"}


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
    assessment_ids = _ids(c.assessments, "assessment", errors)
    problem_ids = _ids(c.problems, "problem", errors)
    sheet_ids = _ids(c.sheets, "sheet", errors)
    project_ids = _ids(c.projects, "project", errors)
    chapter_ids = [str(ch.get("id")) for co in c.courses for ch in co.get("chapters") or [] if ch.get("id")]
    stage_ids = [str(s.get("id")) for p in c.paths for s in p.get("stages") or [] if s.get("id")]

    question_ids = [str(q.get("id")) for le in c.lessons for q in le.get("quiz") or [] if q.get("id")]
    question_ids += [str(q.get("id")) for a in c.assessments for q in a.get("questions") or [] if q.get("id")]
    coding_ids = [str(x.get("id")) for a in c.assessments for x in a.get("coding") or [] if x.get("id")]
    all_ids = (track_ids + subject_ids + provider_ids + resource_ids + course_ids + path_ids + lesson_ids
               + chapter_ids + stage_ids + assessment_ids + question_ids + coding_ids + problem_ids + sheet_ids
               + project_ids)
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
        if not isinstance(r.get("free_confirmed"), bool):
            errors.append(f"resource '{rid}': 'free_confirmed' must be true or false")
        if not r.get("quality_note"):
            errors.append(f"resource '{rid}': missing 'quality_note' (why this resource is worth the time)")
        if r.get("free_status") in {"free_account", "free_audit", "freemium"} and not r.get("access_caveats"):
            errors.append(f"resource '{rid}': free_status '{r.get('free_status')}' needs 'access_caveats'")
        if r.get("subject") not in tracks | subjects:
            errors.append(f"resource '{rid}': subject '{r.get('subject')}' is not a track or CS subject")

    for rid, pl in c.playlists.items():
        res = next((r for r in c.resources if r.get("id") == rid), None)
        where = pl.get("_file", rid)
        if res is None or res.get("type") != "playlist":
            errors.append(f"{where}: '{rid}' is not a playlist resource")
            continue
        items = pl.get("items") or []
        positions = [it.get("position") for it in items]
        if positions != list(range(1, len(items) + 1)):
            errors.append(f"{where}: positions must run 1..{len(items)} in order")
        vids = [it.get("video_id") for it in items]
        if len(set(vids)) != len(vids):
            errors.append(f"{where}: a video appears more than once")
        if pl.get("item_count") != len(items):
            errors.append(f"{where}: item_count {pl.get('item_count')} does not match {len(items)} items")

    for s in c.cs_subjects:
        if s.get("course") and s["course"] not in set(course_ids):
            errors.append(f"cs subject '{s.get('id')}': unknown course '{s['course']}'")
        for ref in s.get("resources") or []:
            if ref not in resources:
                errors.append(f"cs subject '{s.get('id')}': unknown resource '{ref}'")

    # Lessons
    lesson_in_course: Counter[str] = Counter()
    for co in c.courses:
        if co.get("track") not in tracks | subjects:
            errors.append(f"course '{co.get('id')}': unknown track '{co.get('track')}'")
        if co.get("level") is not None and co.get("level") not in COURSE_LEVELS:
            errors.append(f"course '{co.get('id')}': level must be one of {sorted(COURSE_LEVELS)}")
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
        na = set(le.get("not_applicable") or [])
        for bad in sorted(na - OPTIONAL_PARTS):
            errors.append(f"lesson '{lid}': '{bad}' cannot be marked not_applicable")
        for part in TEMPLATE_PARTS:
            present = ("prerequisites" in le) if part == "prerequisites" else bool(
                le.get("explanation_md") if part == "explanation" else le.get(part))
            if present and part in na:
                errors.append(f"lesson '{lid}': '{part}' is filled in but also marked not_applicable")
            elif not present and part not in na:
                errors.append(f"lesson '{lid}': template part '{part}' is missing "
                              "(fill it or list it in not_applicable)")
        for key in ("objectives", "topics"):
            if any(not isinstance(x, str) for x in le.get(key) or []):
                errors.append(f"lesson '{lid}': every item in '{key}' must be text "
                              "(quote an item that contains ': ')")
        if le.get("visual") and not le.get("visual_alt"):
            errors.append(f"lesson '{lid}': a 'visual' needs 'visual_alt' (a text description for screen readers)")
        if le.get("type") and le.get("type") not in LESSON_TYPES:
            errors.append(f"lesson '{lid}': type must be one of {sorted(LESSON_TYPES)}")
        if le.get("track") and le.get("track") not in tracks | subjects:
            errors.append(f"lesson '{lid}': unknown track '{le.get('track')}'")
        if le.get("id") and lesson_in_course[le["id"]] != 1:
            errors.append(f"lesson '{lid}': must belong to exactly one course chapter "
                          f"(found {lesson_in_course[le['id']]})")
        for topic in le.get("topics") or []:
            if topic not in {t for tr in c.tracks + c.cs_subjects for t in tr.get("topics") or []}:
                errors.append(f"lesson '{lid}': unknown topic '{topic}'")
        prereqs = [str(p) for p in le.get("prerequisites") or []]
        for p in prereqs:
            if p not in lessons:
                errors.append(f"lesson '{lid}': unknown prerequisite '{p}'")
        graph[str(lid)] = [p for p in prereqs if p in lessons]
        for ref in le.get("references") or []:
            if ref.get("resource") not in resources:
                errors.append(f"lesson '{lid}': unknown resource '{ref.get('resource')}'")
        for q in le.get("quiz") or []:
            errors.extend(_question_errors(f"lesson '{lid}'", q))

    cycle = _find_cycle(graph)
    if cycle:
        errors.append("prerequisite cycle: " + " -> ".join(cycle))

    # Paths
    chapters = set(chapter_ids)
    courses = set(course_ids)
    known_topics = {t for tr in c.tracks + c.cs_subjects for t in tr.get("topics") or []}
    assessments = set(assessment_ids)
    assessment_kind = {str(a.get("id")): a.get("kind") for a in c.assessments}
    gate_stages: dict[str, list[dict[str, Any]]] = {}
    for p in c.paths:
        if p.get("diagnostic") and p["diagnostic"] not in assessments:
            errors.append(f"path '{p.get('id')}': unknown diagnostic '{p['diagnostic']}'")
        for st in p.get("stages") or []:
            gate = st.get("gate")
            if gate is not None:
                if gate not in assessments:
                    errors.append(f"path '{p.get('id')}': stage '{st.get('id')}' names unknown gate '{gate}'")
                elif assessment_kind.get(gate) != "stage_gate":
                    errors.append(f"path '{p.get('id')}': stage '{st.get('id')}' gate '{gate}' is not a stage_gate")
                else:
                    gate_stages.setdefault(gate, []).append(st)
            for topic in st.get("topics") or []:
                if topic not in known_topics:
                    errors.append(f"path '{p.get('id')}': stage '{st.get('id')}' names unknown topic '{topic}'")
            items = st.get("items") or []
            if not items and not st.get("planned"):
                errors.append(f"path '{p.get('id')}': stage '{st.get('id')}' has no items "
                              "(mark it 'planned: true')")
            for it in items:
                kind, ref = it.get("type"), it.get("ref")
                target = {"lesson": lessons, "course": courses, "chapter": chapters,
                          "project": set(project_ids)}.get(kind)
                if kind not in STAGE_ITEM_TYPES or target is None:
                    errors.append(f"path '{p.get('id')}': stage item type must be one of "
                                  f"{sorted(STAGE_ITEM_TYPES)}")
                elif ref not in target:
                    errors.append(f"path '{p.get('id')}': unknown {kind} '{ref}'")

    # Assessments
    path_stages = {str(p.get("id")): {str(s.get("id")) for s in p.get("stages") or []} for p in c.paths}
    for a in c.assessments:
        aid = a.get("id", a.get("_file", "?"))
        if a.get("kind") not in ASSESSMENT_KINDS:
            errors.append(f"assessment '{aid}': kind must be one of {sorted(ASSESSMENT_KINDS)}")
        questions = a.get("questions") or []
        coding = a.get("coding") or []
        if a.get("kind") == "stage_gate":
            errors.extend(_gate_errors(str(aid), a, gate_stages.get(str(aid), []), c))
            continue
        stages = path_stages.get(str(a.get("path")))
        if stages is None:
            errors.append(f"assessment '{aid}': unknown path '{a.get('path')}'")
            stages = set()
        for q in questions:
            errors.extend(_question_errors(f"assessment '{aid}'", q))
            if q.get("stage") not in stages:
                errors.append(f"assessment '{aid}': question '{q.get('id')}' names a stage not in its path")
        for x in coding:
            if not x.get("id") or not x.get("prompt") or not x.get("solved_when"):
                errors.append(f"assessment '{aid}': coding task needs id, prompt and solved_when")
            if x.get("stage") not in stages:
                errors.append(f"assessment '{aid}': coding task '{x.get('id')}' names a stage not in its path")
        if a.get("kind") == "diagnostic":
            if len(questions) < DIAGNOSTIC_MIN_QUESTIONS:
                errors.append(f"assessment '{aid}': a diagnostic needs at least {DIAGNOSTIC_MIN_QUESTIONS} "
                              f"questions (has {len(questions)})")
            if len(coding) < DIAGNOSTIC_MIN_CODING:
                errors.append(f"assessment '{aid}': a diagnostic needs at least {DIAGNOSTIC_MIN_CODING} "
                              f"coding tasks (has {len(coding)})")

    # Problems and sheets
    from .harness import COMPARE_MODES, HELPERS
    dsa_topics = {t for tr in c.tracks if tr.get("id") == "dsa" for t in tr.get("topics") or []}
    for pr in c.problems:
        pid = pr.get("id", pr.get("_file", "?"))
        for key in ("title", "statement", "function", "starter", "reference", "complexity"):
            if not pr.get(key):
                errors.append(f"problem '{pid}': missing '{key}'")
        if pr.get("kind") not in PROBLEM_KINDS:
            errors.append(f"problem '{pid}': kind must be one of {sorted(PROBLEM_KINDS)}")
        if pr.get("difficulty") not in DIFFICULTIES:
            errors.append(f"problem '{pid}': difficulty must be one of {sorted(DIFFICULTIES)}")
        if pr.get("pattern") not in dsa_topics:
            errors.append(f"problem '{pid}': pattern '{pr.get('pattern')}' is not a DSA topic")
        if pr.get("compare", "exact") not in COMPARE_MODES:
            errors.append(f"problem '{pid}': compare must be one of {sorted(COMPARE_MODES)}")
        if pr.get("helpers") and pr["helpers"] not in HELPERS:
            errors.append(f"problem '{pid}': helpers must be one of {sorted(HELPERS)}")
        tests = pr.get("tests") or []
        if not any(tc.get("visible") for tc in tests) or all(tc.get("visible") for tc in tests):
            errors.append(f"problem '{pid}': needs at least one visible and one hidden test")
        for i, tc in enumerate(tests):
            if not isinstance(tc.get("args"), list) or "expected" not in tc:
                errors.append(f"problem '{pid}': test {i + 1} needs 'args' (a list) and 'expected'")
        if pr.get("function") and f"def {pr['function']}(" not in (pr.get("starter") or ""):
            errors.append(f"problem '{pid}': starter code must define {pr['function']}()")
        if not pr.get("hints"):
            errors.append(f"problem '{pid}': needs at least one hint")
    problems = set(problem_ids)
    for sh in c.sheets:
        for ref in sh.get("problems") or []:
            if ref not in problems:
                errors.append(f"sheet '{sh.get('id')}': unknown problem '{ref}'")
        if not sh.get("problems"):
            errors.append(f"sheet '{sh.get('id')}': has no problems")


    # Projects (M8)
    project_topics = {t for tr in c.tracks if tr.get("id") == "projects" for t in tr.get("topics") or []}
    for pr in c.projects:
        errors.extend(_project_errors(pr, project_topics, known_topics, resources, lessons))
    return errors


def validate(c: Content) -> None:
    errors = collect_errors(c)
    if errors:
        raise ValidationError(errors)
