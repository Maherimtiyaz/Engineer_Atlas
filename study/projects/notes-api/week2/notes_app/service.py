"""service.py — YOUR CODE. The business rules of the Notes API.

Routes call only these functions. These functions call storage and raise errors from errors.py.
They know nothing about the web: no framework imports, no HTTP errors or codes.
Replace each `raise NotImplementedError` with your code, then run `pytest -v`.
"""
from . import storage
from .config import settings
from .errors import NoteConflict, NoteNotFound
from .models import Note


def create_note(note: Note) -> int:
    """Save a new note and return its id.
    Raise NoteConflict if storage already holds settings.max_notes notes,
    or if another note has the same title (ignore upper/lower case)."""
    raise NotImplementedError


def list_notes(q: str | None = None, limit: int = 10) -> list[tuple[int, Note]]:
    """Return up to `limit` (id, note) pairs, in id order.
    If q is given, keep only notes whose title or body contains q (ignore case)."""
    raise NotImplementedError


def get_note(note_id: int) -> Note:
    """Return the note, or raise NoteNotFound(note_id)."""
    raise NotImplementedError


def update_note(note_id: int, note: Note) -> None:
    """Replace the note. Raise NoteNotFound if it is missing,
    NoteConflict if ANOTHER note already has this title."""
    raise NotImplementedError


def delete_note(note_id: int) -> None:
    """Delete the note, or raise NoteNotFound(note_id)."""
    raise NotImplementedError
