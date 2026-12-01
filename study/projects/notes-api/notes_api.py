"""Backend W1D2 — the Notes API: full CRUD, query parameters and validation.

    pip install "fastapi[standard]"
    fastapi dev notes_api.py          # then open http://localhost:8000/docs
"""
from fastapi import FastAPI, HTTPException, Query, Response
from pydantic import BaseModel, Field

app = FastAPI(title="Notes API")


class NoteIn(BaseModel):
    """What the client sends. Pydantic rejects bad input with a 422 before your code runs."""
    title: str = Field(min_length=1, max_length=100)
    body: str = Field(default="", max_length=5000)


class NoteUpdate(BaseModel):
    """For PATCH: every field is optional, so the client sends only what changes."""
    title: str | None = Field(default=None, min_length=1, max_length=100)
    body: str | None = Field(default=None, max_length=5000)


class Note(NoteIn):
    """What the server returns: the input plus the id the server chose."""
    id: int


notes: dict[int, Note] = {}     # our "database" for now (week 4 replaces it with Postgres)
next_id = 1


def get_or_404(note_id: int) -> Note:
    if note_id not in notes:
        raise HTTPException(status_code=404, detail=f"note {note_id} not found")
    return notes[note_id]


@app.post("/notes", status_code=201)
def create_note(data: NoteIn) -> Note:
    global next_id
    note = Note(id=next_id, **data.model_dump())
    notes[note.id] = note
    next_id += 1
    return note


@app.get("/notes")
def list_notes(
    q: str | None = Query(default=None, description="text to search for in title or body"),
    limit: int = Query(default=10, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[Note]:
    found = list(notes.values())
    if q:
        needle = q.lower()
        found = [n for n in found if needle in n.title.lower() or needle in n.body.lower()]
    return found[offset : offset + limit]


@app.get("/notes/{note_id}")
def read_note(note_id: int) -> Note:
    return get_or_404(note_id)


@app.put("/notes/{note_id}")
def replace_note(note_id: int, data: NoteIn) -> Note:
    get_or_404(note_id)
    notes[note_id] = Note(id=note_id, **data.model_dump())
    return notes[note_id]


@app.patch("/notes/{note_id}")
def update_note(note_id: int, data: NoteUpdate) -> Note:
    note = get_or_404(note_id)
    changes = data.model_dump(exclude_unset=True)   # only the fields the client sent
    notes[note_id] = note.model_copy(update=changes)
    return notes[note_id]


@app.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int) -> Response:
    get_or_404(note_id)
    del notes[note_id]
    return Response(status_code=204)
