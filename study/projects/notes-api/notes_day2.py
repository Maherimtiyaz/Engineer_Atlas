"""Week 1 Day 2 — Notes API: create, list, get one, update, delete, with 404 for missing notes.

    pip install "fastapi[standard]"
    fastapi dev notes_day2.py        # then open http://localhost:8000/docs
"""
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()


class Note(BaseModel):
    title: str
    body: str


notes: dict[int, Note] = {}   # storage for now: id -> note
next_id = 1


@app.post("/notes", status_code=201)
def create_note(note: Note) -> dict:
    global next_id
    notes[next_id] = note
    next_id += 1
    return {"id": next_id - 1, **note.model_dump()}


@app.get("/notes")
def list_notes() -> list[dict]:
    return [{"id": i, **n.model_dump()} for i, n in notes.items()]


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
