"""Read the content directory (YAML files and Markdown lessons with YAML front matter)."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml


@dataclass
class Content:
    root: Path
    tracks: list[dict[str, Any]] = field(default_factory=list)
    cs_subjects: list[dict[str, Any]] = field(default_factory=list)
    providers: list[dict[str, Any]] = field(default_factory=list)
    resources: list[dict[str, Any]] = field(default_factory=list)
    courses: list[dict[str, Any]] = field(default_factory=list)
    paths: list[dict[str, Any]] = field(default_factory=list)
    lessons: list[dict[str, Any]] = field(default_factory=list)
    assessments: list[dict[str, Any]] = field(default_factory=list)
    problems: list[dict[str, Any]] = field(default_factory=list)
    sheets: list[dict[str, Any]] = field(default_factory=list)
    projects: list[dict[str, Any]] = field(default_factory=list)
    # Expanded playlists (content/playlists/*.yaml), by resource id.
    playlists: dict[str, dict[str, Any]] = field(default_factory=dict)
    # Results of the last link check (content/link-status.yaml), by resource id.
    link_status: dict[str, dict[str, Any]] = field(default_factory=dict)
    # Problems found while reading files (bad YAML, missing front matter). Reported by validate().
    load_errors: list[str] = field(default_factory=list)


def _read_yaml(path: Path, errors: list[str]) -> Any:
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except yaml.YAMLError as exc:
        errors.append(f"{path.name}: invalid YAML ({exc})")
        return {}


def _read_lesson(path: Path, errors: list[str]) -> dict[str, Any] | None:
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---\n"):
        errors.append(f"{path.name}: lesson must start with YAML front matter ('---')")
        return None
    try:
        _, front, body = text.split("---\n", 2)
    except ValueError:
        errors.append(f"{path.name}: front matter is not closed with '---'")
        return None
    try:
        meta = yaml.safe_load(front) or {}
    except yaml.YAMLError as exc:
        errors.append(f"{path.name}: invalid front matter ({exc})")
        return None
    if not isinstance(meta, dict):
        errors.append(f"{path.name}: front matter must be a mapping")
        return None
    meta["explanation_md"] = body.strip()
    meta["_file"] = path.name
    return meta


def load_content(root: Path | str) -> Content:
    root = Path(root)
    c = Content(root=root)
    errors = c.load_errors

    tracks_file = root / "tracks.yaml"
    if tracks_file.exists():
        data = _read_yaml(tracks_file, errors)
        c.tracks = list(data.get("tracks") or [])
        c.cs_subjects = list(data.get("cs_subjects") or [])

    res_file = root / "resources.yaml"
    if res_file.exists():
        data = _read_yaml(res_file, errors)
        c.providers = list(data.get("providers") or [])
        c.resources = list(data.get("resources") or [])

    status_file = root / "link-status.yaml"
    if status_file.exists():
        c.link_status = dict(_read_yaml(status_file, errors) or {})

    for kind, target in (("problems", c.problems), ("sheets", c.sheets), ("projects", c.projects)):
        for f in sorted((root / kind).glob("*.yaml")):
            data = _read_yaml(f, errors)
            if data:
                data["_file"] = f.name
                target.append(data)

    for f in sorted((root / "playlists").glob("*.yaml")):
        data = _read_yaml(f, errors)
        if data:
            data["_file"] = f.name
            c.playlists[str(data.get("resource"))] = data

    for f in sorted((root / "courses").glob("*.yaml")):
        data = _read_yaml(f, errors)
        if data:
            data["_file"] = f.name
            c.courses.append(data)

    for f in sorted((root / "paths").glob("*.yaml")):
        data = _read_yaml(f, errors)
        if data:
            data["_file"] = f.name
            c.paths.append(data)

    for f in sorted((root / "assessments").glob("*.yaml")):
        data = _read_yaml(f, errors)
        if data:
            data["_file"] = f.name
            c.assessments.append(data)

    for f in sorted((root / "lessons").glob("*.md")):
        lesson = _read_lesson(f, errors)
        if lesson is not None:
            c.lessons.append(lesson)

    return c
