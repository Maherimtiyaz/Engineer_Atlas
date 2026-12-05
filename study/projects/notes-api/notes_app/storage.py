"""storage.py — where notes are kept. Only this file knows it is a dict.

Later (week 2) you swap this file for SQLite and routes.py does not change.
"""
from .models import Note

_notes: dict[int, Note] = {}
_next_id = 1


def add(note: Note) -> int:
    global _next_id
    note_id = _next_id
    _notes[note_id] = note
    _next_id += 1
    return note_id


def all_notes() -> dict[int, Note]:
    return dict(_notes)


def get(note_id: int) -> Note | None:
    return _notes.get(note_id)


def replace(note_id: int, note: Note) -> bool:
    if note_id not in _notes:
        return False
    _notes[note_id] = note
    return True


def remove(note_id: int) -> bool:
    return _notes.pop(note_id, None) is not None
