"""Week 1 Day 3 — Notes API with validation rules and search/limit in the URL.

    pip install "fastapi[standard]"
    fastapi dev notes_day3.py        # then open http://localhost:8000/docs
"""
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

app = FastAPI()


class Note(BaseModel):
    title: str = Field(min_length=1, max_length=100)   # empty or too long -> 422
    body: str = Field(default="", max_length=5000)


notes: dict[int, Note] = {}
next_id = 1


@app.post("/notes", status_code=201)
def create_note(note: Note) -> dict:
    global next_id
    notes[next_id] = note
    next_id += 1
    return {"id": next_id - 1, **note.model_dump()}


@app.get("/notes")
def list_notes(
    q: str | None = None,                       # /notes?q=sql   -> search
    limit: int = Query(default=10, ge=1, le=100),  # /notes?limit=5 -> at most 5
) -> list[dict]:
    found = [{"id": i, **n.model_dump()} for i, n in notes.items()]
    if q:
        found = [n for n in found if q.lower() in (n["title"] + " " + n["body"]).lower()]
    return found[:limit]


@app.get("/notes/{note_id}")
def get_note(note_id: int) -> dict:
    if note_id not in notes:
        raise HTTPException(status_code=404, detail="Note not found")
    return {"id": note_id, **notes[note_id].model_dump()}


@app.put("/notes/{note_id}")
def update_note(note_id: int, note: Note) -> dict:
    if note_id not in notes:
        raise HTTPException(status_code=404, detail="Note not found")
    notes[note_id] = note
    return {"id": note_id, **note.model_dump()}


@app.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int) -> None:
    if note_id not in notes:
        raise HTTPException(status_code=404, detail="Note not found")
    del notes[note_id]
