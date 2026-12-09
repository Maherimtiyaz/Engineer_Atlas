from __future__ import annotations

from pathlib import Path

import pytest

from labcontent import ValidationError, load_content, validate
from labcontent.validate import collect_errors

from .conftest import lesson


def errors_for(path: Path) -> list[str]:
    return collect_errors(load_content(path))


def test_valid_tree_has_no_errors(content_dir: Path) -> None:
    assert errors_for(content_dir) == []


def test_missing_id_is_rejected(content_dir: Path) -> None:
    text = (content_dir / "lessons" / "lesson.a.md").read_text().replace("id: lesson.a\n", "", 1)
    (content_dir / "lessons" / "lesson.a.md").write_text(text)
    errs = errors_for(content_dir)
    assert any("lesson.a.md: lesson is missing an 'id'" in e for e in errs), errs


def test_prerequisite_cycle_is_rejected(content_dir: Path) -> None:
    # a -> b and b -> a
    (content_dir / "lessons" / "lesson.a.md").write_text(lesson("lesson.a", ["lesson.b"]))
    errs = errors_for(content_dir)
    assert any(e.startswith("prerequisite cycle:") for e in errs), errs


def test_missing_url_is_rejected(content_dir: Path) -> None:
    text = (content_dir / "resources.yaml").read_text().replace('    url: "https://example.org/a"\n', "")
    (content_dir / "resources.yaml").write_text(text)
    errs = errors_for(content_dir)
    assert "resource 'r1': missing 'url'" in errs


def test_non_https_url_is_rejected(content_dir: Path) -> None:
    text = (content_dir / "resources.yaml").read_text().replace("https://example.org/a", "http://example.org/a")
    (content_dir / "resources.yaml").write_text(text)
    assert any("must start with https://" in e for e in errors_for(content_dir))


def test_duplicate_id_is_rejected(content_dir: Path) -> None:
    (content_dir / "lessons" / "lesson.c.md").write_text(lesson("lesson.a"))
    assert any("duplicate id 'lesson.a'" in e for e in errors_for(content_dir))


def test_unknown_references_are_rejected(content_dir: Path) -> None:
    text = (content_dir / "paths" / "p.yaml").read_text().replace("ref: lesson.b", "ref: lesson.zzz")
    (content_dir / "paths" / "p.yaml").write_text(text)
    assert "path 'path.p': unknown lesson 'lesson.zzz'" in errors_for(content_dir)


def test_quiz_answer_out_of_range_is_rejected(content_dir: Path) -> None:
    text = (content_dir / "lessons" / "lesson.a.md").read_text().replace("answer: 1", "answer: 5")
    (content_dir / "lessons" / "lesson.a.md").write_text(text)
    assert any("answer index is out of range" in e for e in errors_for(content_dir))


def test_validate_raises_with_all_errors(content_dir: Path) -> None:
    (content_dir / "lessons" / "lesson.a.md").write_text(lesson("lesson.a", ["lesson.b"]))
    with pytest.raises(ValidationError) as info:
        validate(load_content(content_dir))
    assert info.value.errors


def test_template_part_must_be_filled_or_marked_not_applicable(content_dir: Path) -> None:
    f = content_dir / "lessons" / "lesson.a.md"
    f.write_text(f.read_text().replace("not_applicable: [real_world, visual,", "not_applicable: [visual,"))
    assert "lesson 'lesson.a': template part 'real_world' is missing (fill it or list it in not_applicable)" \
        in errors_for(content_dir)


def test_required_parts_cannot_be_marked_not_applicable(content_dir: Path) -> None:
    f = content_dir / "lessons" / "lesson.a.md"
    f.write_text(f.read_text().replace("not_applicable: [real_world,", "not_applicable: [objectives, real_world,"))
    assert "lesson 'lesson.a': 'objectives' cannot be marked not_applicable" in errors_for(content_dir)


def test_visual_needs_a_text_alternative(content_dir: Path) -> None:
    f = content_dir / "lessons" / "lesson.a.md"
    new = 'visual: "A -> B"\nnot_applicable: [real_world,'
    f.write_text(f.read_text().replace("not_applicable: [real_world, visual,", new))
    assert any("needs 'visual_alt'" in e for e in errors_for(content_dir))


def test_objective_parsed_as_a_mapping_is_rejected(content_dir: Path) -> None:
    f = content_dir / "lessons" / "lesson.a.md"
    f.write_text(f.read_text().replace("objectives: [Learn it]", "objectives:\n  - Clean data: drop duplicates"))
    assert any("every item in 'objectives' must be text" in e for e in errors_for(content_dir))


def test_unknown_course_level_is_rejected(content_dir: Path) -> None:
    f = content_dir / "courses" / "c.yaml"
    f.write_text(f.read_text().replace("id: course.c\n", "id: course.c\nlevel: expert\n"))
    assert any("level must be one of" in e for e in errors_for(content_dir))
