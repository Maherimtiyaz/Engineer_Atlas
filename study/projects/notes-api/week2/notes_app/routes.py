"""routes.py — thin: read the request, call the service, shape the response. No rules here."""
from fastapi import APIRouter, Query

from . import service
from .models import Note

router = APIRouter(prefix="/notes", tags=["notes"])


def _out(note_id: int, note: Note) -> dict:
    return {"id": note_id, **note.model_dump()}


@router.post("", status_code=201)
def create_note(note: Note) -> dict:
    return _out(service.create_note(note), note)


@router.get("")
def list_notes(q: str | None = None, limit: int = Query(default=10, ge=1, le=100)) -> list[dict]:
    return [_out(i, n) for i, n in service.list_notes(q, limit)]


@router.get("/{note_id}")
def get_note(note_id: int) -> dict:
    return _out(note_id, service.get_note(note_id))


@router.put("/{note_id}")
def update_note(note_id: int, note: Note) -> dict:
    service.update_note(note_id, note)
    return _out(note_id, note)


@router.delete("/{note_id}", status_code=204)
def delete_note(note_id: int) -> None:
    service.delete_note(note_id)
