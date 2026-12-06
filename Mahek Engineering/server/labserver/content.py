"""Read-only view of the compiled curriculum (app/public/data) for the tutor.

Retrieval is BM25 over our own content, held in memory: about 200 documents split into a few hundred
chunks. The design (AI_TUTOR_DESIGN.md §3) proposed Postgres full-text search over a mirrored copy; the
content is static, versioned in Git and small, so a mirror adds a sync step without a benefit. Embeddings
(D5b) are added only if the tutor eval shows retrieval misses.

What is never exposed: hidden tests (check_tests, test_file) and reference solutions (never compiled).
"""

from __future__ import annotations

import html
import json
import math
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

_TAG = re.compile(r"<[^>]+>")
_WORD = re.compile(r"[a-z0-9]+(?:[+#][a-z0-9]*)?")
_STOP = frozenset("""a an and are as at be by for from has have how i in is it its of on or that the this to was what
when where which who why will with you your can do does not""".split())


def strip_html(text: str | list | None) -> str:
    if isinstance(text, list):
        return "\n".join(strip_html(t) for t in text)
    text = re.sub(r"</(p|li|h[1-6]|pre|tr)>", "\n", text or "")
    return re.sub(r"[ \t]+", " ", html.unescape(_TAG.sub("", text))).strip()


def tokens(text: str) -> list[str]:
    return [w for w in _WORD.findall(text.lower()) if w not in _STOP]


@dataclass
class Doc:
    id: str
    kind: str  # lesson | resource | problem | path | project
    title: str
    href: str


@dataclass
class Chunk:
    doc_id: str
    heading: str
    text: str
    terms: Counter = field(default_factory=Counter)
    length: int = 0


class ContentIndex:
    K1, B = 1.4, 0.75

    def __init__(self, data_dir: Path):
        self.dir = Path(data_dir)
        catalog_path = self.dir / "catalog.json"
        if not catalog_path.exists():
            raise FileNotFoundError(f"{catalog_path} not found: run `npm run content` in app/ first")
        self.catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        self.docs: dict[str, Doc] = {}
        self.chunks: list[Chunk] = []
        self.lessons: dict[str, dict] = {}
        self.problems: dict[str, dict] = {}
        self.projects: dict[str, dict] = {}
        self.resources = {r["id"]: r for r in self.catalog.get("resources", [])}
        self._build()

    # ---- building -----------------------------------------------------------------------------------
    def _add(self, doc_id: str, heading: str, text: str) -> None:
        text = text.strip()
        if not text:
            return
        terms = Counter(tokens(f"{heading} {text}"))
        self.chunks.append(Chunk(doc_id, heading, text, terms, sum(terms.values())))

    def _build(self) -> None:
        for meta in self.catalog.get("lessons", []):
            path = self.dir / "lessons" / f"{meta['id']}.json"
            if not path.exists():
                continue
            lesson = json.loads(path.read_text(encoding="utf-8"))
            self.lessons[lesson["id"]] = lesson
            self.docs[lesson["id"]] = Doc(lesson["id"], "lesson", lesson["title"], f"#/lessons/{lesson['id']}")
            topics = ", ".join(lesson.get("topics") or [])
            self._add(lesson["id"], lesson["title"], f"{topics}\n{strip_html(lesson.get('objectives_html', ''))}")
            for heading, body in _sections(lesson.get("explanation_html", "")):
                self._add(lesson["id"], f"{lesson['title']}: {heading}", body)
            self._add(lesson["id"], f"{lesson['title']}: real-world use", strip_html(lesson.get("real_world_html", "")))
        for meta in self.catalog.get("problems", []):
            path = self.dir / "problems" / f"{meta['id']}.json"
            if not path.exists():
                continue
            problem = json.loads(path.read_text(encoding="utf-8"))
            self.problems[problem["id"]] = problem
            self.docs[problem["id"]] = Doc(problem["id"], "problem", problem["title"], f"#/practice/{problem['id']}")
            self._add(problem["id"], problem["title"], f"{problem.get('pattern', '')}\n{problem.get('statement', '')}")
        for meta in self.catalog.get("projects", []):
            path = self.dir / "projects" / f"{meta['id']}.json"
            if not path.exists():
                continue
            project = json.loads(path.read_text(encoding="utf-8"))
            self.projects[project["id"]] = project
            self.docs[project["id"]] = Doc(project["id"], "project", project["title"], f"#/projects/{project['id']}")
            skills = ", ".join(project.get("skills") or [])
            summary = project.get("summary", "")
            self._add(project["id"], project["title"], f"{project.get('category', '')}; {skills}\n{summary}")
            self._add(project["id"], f"{project['title']}: brief", strip_html(project.get("brief_html", "")))
        for r in self.resources.values():
            self.docs[r["id"]] = Doc(r["id"], "resource", r["title"], r["url"])
            self._add(r["id"], r["title"], " ".join(str(r.get(k) or "") for k in
                      ("provider", "type", "subject", "difficulty", "quality_note", "access_caveats")))
        for p in self.catalog.get("paths", []):
            self.docs[p["id"]] = Doc(p["id"], "path", p["title"], f"#/paths/{p['id']}")
            stages = "; ".join(s.get("title", "") for s in p.get("stages", []))
            self._add(p["id"], p["title"], f"{p.get('summary', '')}\n{stages}")
        self._df = Counter(t for c in self.chunks for t in c.terms)
        self._avg = sum(c.length for c in self.chunks) / max(1, len(self.chunks))

    # ---- search -------------------------------------------------------------------------------------
    def search(self, query: str, kind: str | None = None, limit: int = 5) -> list[dict]:
        q = tokens(query)
        n = len(self.chunks)
        best: dict[str, tuple[float, Chunk]] = {}
        for c in self.chunks:
            if kind and self.docs[c.doc_id].kind != kind:
                continue
            score = 0.0
            for t in q:
                f = c.terms.get(t, 0)
                if not f:
                    continue
                idf = math.log(1 + (n - self._df[t] + 0.5) / (self._df[t] + 0.5))
                score += idf * f * (self.K1 + 1) / (f + self.K1 * (1 - self.B + self.B * c.length / self._avg))
            if score > 0 and score > best.get(c.doc_id, (0.0, c))[0]:
                best[c.doc_id] = (score, c)
        ranked = sorted(best.items(), key=lambda kv: -kv[1][0])[:limit]
        return [{"id": doc_id, "kind": self.docs[doc_id].kind, "title": self.docs[doc_id].title,
                 "section": chunk.heading, "snippet": chunk.text[:600]} for doc_id, (_, chunk) in ranked]

    # ---- tool views ---------------------------------------------------------------------------------
    def lesson_view(self, lesson_id: str) -> dict | None:
        lesson = self.lessons.get(lesson_id)
        if lesson is None:
            return None
        refs = []
        for ref in lesson.get("references") or []:
            r = self.resources.get(ref.get("resource"))
            if r:
                refs.append({"id": r["id"], "title": r["title"], "role": ref.get("role"), "note": ref.get("note")})
        return {
            "id": lesson["id"], "title": lesson["title"], "track": lesson.get("track"),
            "prerequisites": lesson.get("prerequisites") or [],
            "objectives": strip_html(lesson.get("objectives_html", "")),
            "explanation": strip_html(lesson.get("explanation_html", ""))[:12000],
            "real_world": strip_html(lesson.get("real_world_html", "")),
            "references": refs,
        }

    def problem_view(self, problem_id: str) -> dict | None:
        """Only what the learner already sees on the page: never hidden tests or the full test file."""
        p = self.problems.get(problem_id)
        if p is None:
            return None
        return {
            "id": p["id"], "title": p["title"], "pattern": p.get("pattern"), "difficulty": p.get("difficulty"),
            "kind": p.get("kind"), "function": p.get("function"), "statement": p.get("statement"),
            "starter": p.get("starter"), "complexity": p.get("complexity"), "authored_hints": p.get("hints") or [],
            "visible_tests": p.get("visible_tests") or [],
        }

    def project_view(self, project_id: str) -> dict | None:
        """The brief, milestones and rubric, as the learner sees them on the project page."""
        p = self.projects.get(project_id)
        if p is None:
            return None
        return {
            "id": p["id"], "title": p["title"], "category": p.get("category"), "level": p.get("level"),
            "skills": p.get("skills") or [], "summary": p.get("summary"),
            "brief": strip_html(p.get("brief_html", ""))[:8000],
            "milestones": [{"id": m["id"], "title": m.get("title"), "tasks": m.get("tasks") or [],
                            "done_when": m.get("done_when")} for m in p.get("milestones") or []],
            "rubric": [{"id": r["id"], "criterion": r.get("criterion"), "skill": r.get("skill"),
                        "levels": r.get("levels") or {}} for r in p.get("rubric") or []],
            "stretch": p.get("stretch") or [],
        }

    def title(self, doc_id: str) -> str | None:
        d = self.docs.get(doc_id)
        return d.title if d else None


def _sections(explanation_html: str) -> list[tuple[str, str]]:
    parts = re.split(r"<h[23][^>]*>(.*?)</h[23]>", explanation_html or "")
    out = [("overview", strip_html(parts[0]))] if parts and strip_html(parts[0]) else []
    for i in range(1, len(parts) - 1, 2):
        out.append((strip_html(parts[i]), strip_html(parts[i + 1])))
    return out
