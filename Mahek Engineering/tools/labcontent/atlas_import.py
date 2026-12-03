"""One-off importer: Engineer's Atlas topics -> a review file (never published directly).

Reads the DATA object embedded in the Atlas `index.html` (read-only) and writes a YAML file in which every
Atlas topic becomes a *proposed* lesson with `decision: pending`. A person reviews each entry and copies
accepted ones into content/lessons/. Every link starts as `verify_status: unverified`.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import yaml

# Atlas chapter id -> Lab track or CS subject. None = no matching area (out of scope or needs a decision).
CHAPTER_TRACK: dict[str, str | None] = {
    "found": "python", "practice": "devops", "net": "networks", "server": "backend", "data": "databases",
    "sec": None, "shipearly": "devops", "design": "lld", "scale": "system-design", "arch": "system-design",
    "llmcore": "ai-ml", "apps": "ai-engineering", "agent_eng": "ai-engineering", "product": "projects",
    "deploy": "devops", "ops": "ai-engineering", "growth": None, "next": "system-design", "career": "dsa",
    "sysdeep": None, "math": "ai-ml", "classic": "ai-ml", "nn": "ai-ml", "seqvis": "ai-ml", "llmdeep": "ai-ml",
    "media": "ai-ml", "gen": "ai-ml", "rl": "ai-ml", "interp": "ai-ml",
}

# Topic-level corrections where a chapter mixes subjects.
TOPIC_TRACK: dict[str, str] = {
    "howcomp": "os", "dsa": "dsa", "os": "os", "concur": "python", "cli": "devops", "lang": "python",
    "apis": "backend", "realtime": "backend", "pyml": "ai-ml", "datasql": "databases",
    "authn": "backend", "authz": "backend",
}

UNMAPPED_NOTE = {
    "sec": "Security has no Popular Topics category; candidate for the AI Security Engineer path.",
    "growth": "Go-to-market and distribution are outside the Lab's scope.",
    "sysdeep": "Deep systems topics (compilers, CUDA, build-your-own) are reference reading only.",
}


def read_atlas_data(index_html: Path | str) -> dict[str, Any]:
    html = Path(index_html).read_text(encoding="utf-8")
    m = re.search(r"const DATA=(.*?);\nconst CONFIG=", html, re.S)
    if not m:
        raise ValueError("Could not find the DATA object in the Atlas index.html")
    return json.loads(m.group(1))


def _links(items: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [{"kind": kind, "title": r.get("t", ""), "url": r.get("u", ""), "by": r.get("by", ""),
             "verify_status": "unverified"} for r in items]


def _repo_links(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"kind": "repo", "title": r.get("r", ""), "url": f"https://github.com/{r.get('r', '')}", "by": "",
             "note": r.get("d", ""), "verify_status": "unverified"} for r in items]


def build_review(data: dict[str, Any]) -> dict[str, Any]:
    entries = []
    for ch in data["chapters"]:
        for t in ch["topics"]:
            track = TOPIC_TRACK.get(t["id"], CHAPTER_TRACK.get(ch["id"]))
            how = "topic override" if t["id"] in TOPIC_TRACK else ("chapter" if track else "unmapped")
            entry: dict[str, Any] = {
                "atlas_id": t["id"],
                "atlas_chapter": ch["title"],
                "atlas_phase": ch.get("phase"),
                "title": t["title"],
                "proposed_lesson_id": f"lesson.atlas.{t['id']}",
                "proposed_track": track,
                "track_source": how,
                "level": t.get("level"),
                "est_min": t.get("mins"),
                "objectives": list(t.get("ideas") or []),
                "real_world": t.get("why", ""),
                "prerequisites": [f"lesson.atlas.{p}" for p in t.get("pre") or []],
                "candidate_resources": (_links(t.get("lectures") or [], "lecture")
                                        + _links(t.get("papers") or [], "paper")
                                        + _links(t.get("reads") or [], "read")
                                        + _repo_links(t.get("repos") or [])),
                "project_ideas": [{"title": p.get("n", ""), "level": p.get("l", ""), "brief": p.get("d", "")}
                                  for p in t.get("projects") or []],
                "decision": "pending",
            }
            if not track:
                entry["note"] = UNMAPPED_NOTE.get(ch["id"], "No matching area; decide where it belongs.")
            entries.append(entry)
    mapped = sum(1 for e in entries if e["proposed_track"])
    return {
        "source": "Engineer's Atlas index.html (DATA object)",
        "status": "REVIEW ONLY - not compiled. Set decision to accept, merge:<lesson-id> or reject for each entry.",
        "summary": {"topics": len(entries), "mapped": mapped, "unmapped": len(entries) - mapped,
                    "candidate_links": sum(len(e["candidate_resources"]) for e in entries)},
        "topics": entries,
    }


def write_review(index_html: Path | str, out: Path | str) -> dict[str, int]:
    review = build_review(read_atlas_data(index_html))
    header = ("# Generated by `labcontent atlas-import`. Review file: nothing here is published.\n"
              "# Links are copied as-is and must be verified before use (see docs/RESOURCE_CATALOGUE.md).\n")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(header + yaml.safe_dump(review, sort_keys=False, allow_unicode=True, width=110),
                         encoding="utf-8")
    return review["summary"]
