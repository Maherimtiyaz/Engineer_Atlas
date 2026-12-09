"""storage.py — a plain store (a "repository"). No business rules live here.

It only saves, finds and deletes. Rules (duplicate titles, the note limit) live in service.py.
In Week 3 this file becomes SQL, and nothing above it should need to change.
"""
from .models import Note

_notes: dict[int, Note] = {}
_next_id = 1


def insert(note: Note) -> int:
    global _next_id
    note_id = _next_id
    _notes[note_id] = note
    _next_id += 1
    return note_id


def all_notes() -> dict[int, Note]:
    return dict(_notes)


def find(note_id: int) -> Note | None:
    return _notes.get(note_id)


def save(note_id: int, note: Note) -> None:
    _notes[note_id] = note


def delete(note_id: int) -> None:
    _notes.pop(note_id, None)


def count() -> int:
    return len(_notes)


def reset() -> None:
    """Used by tests only."""
    global _next_id
    _notes.clear()
    _next_id = 1
