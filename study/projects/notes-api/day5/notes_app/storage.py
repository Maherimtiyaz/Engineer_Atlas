"""storage.py — where notes are kept. It raises errors; it knows nothing about HTTP."""
from .config import settings
from .errors import NoteConflict, NoteNotFound
from .models import Note

_notes: dict[int, Note] = {}
_next_id = 1


def _check_title_free(title: str, skip_id: int | None = None) -> None:
    for i, n in _notes.items():
        if i != skip_id and n.title.lower() == title.lower():
            raise NoteConflict(f"A note titled '{title}' already exists")


def add(note: Note) -> int:
    global _next_id
    if len(_notes) >= settings.max_notes:
        raise NoteConflict(f"Note limit reached ({settings.max_notes})")
    _check_title_free(note.title)
    note_id = _next_id
    _notes[note_id] = note
    _next_id += 1
    return note_id


def all_notes() -> dict[int, Note]:
    return dict(_notes)


def get(note_id: int) -> Note:
    if note_id not in _notes:
        raise NoteNotFound(note_id)
    return _notes[note_id]


def replace(note_id: int, note: Note) -> None:
    get(note_id)                          # raises NoteNotFound if missing
    _check_title_free(note.title, skip_id=note_id)
    _notes[note_id] = note


def remove(note_id: int) -> None:
    get(note_id)
    del _notes[note_id]
