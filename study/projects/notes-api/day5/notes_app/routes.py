"""routes.py — the URLs. No try/except and no 404 code here: errors are handled in main.py."""
from fastapi import APIRouter, Query

from . import storage
from .models import Note

router = APIRouter(prefix="/notes", tags=["notes"])


def _out(note_id: int, note: Note) -> dict:
    return {"id": note_id, **note.model_dump()}


@router.post("", status_code=201)
def create_note(note: Note) -> dict:
    return _out(storage.add(note), note)


@router.get("")
def list_notes(q: str | None = None, limit: int = Query(default=10, ge=1, le=100)) -> list[dict]:
    found = [_out(i, n) for i, n in storage.all_notes().items()]
    if q:
        found = [n for n in found if q.lower() in (n["title"] + " " + n["body"]).lower()]
    return found[:limit]


@router.get("/{note_id}")
def get_note(note_id: int) -> dict:
    return _out(note_id, storage.get(note_id))


@router.put("/{note_id}")
def update_note(note_id: int, note: Note) -> dict:
    storage.replace(note_id, note)
    return _out(note_id, note)


@router.delete("/{note_id}", status_code=204)
def delete_note(note_id: int) -> None:
    storage.remove(note_id)
