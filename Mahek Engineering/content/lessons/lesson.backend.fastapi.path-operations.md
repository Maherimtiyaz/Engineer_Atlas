---
id: lesson.backend.fastapi.path-operations
title: Your first endpoints - paths, parameters and models
type: text
track: backend
topics: [FastAPI, REST APIs]
est_min: 45
objectives:
  - Declare path operations with `@app.get` and `@app.post`.
  - Read path parameters, query parameters and a JSON body, each with a type.
  - Explain where FastAPI's 422 response comes from.
prerequisites: [lesson.cs.networks.http-and-https]
real_world: >
  Almost every backend job starts with "add an endpoint that takes X and returns Y". With FastAPI the type
  hints you already write are the contract: they validate the request, convert it, and document it.
visual: |
  GET /notes/7?full=true                    POST /notes   {"title": "TCP", "body": "..."}
       │      │                                   │
       │      └─ query parameter  full: bool       └─ JSON body   note: NoteIn   (a Pydantic model)
       └──────── path parameter   note_id: int
  wrong type ("/notes/abc")  →  422 Unprocessable Content, with the field that failed
visual_alt: >
  Two requests. In GET /notes/7?full=true, 7 is the path parameter note_id of type int, and full=true is the
  query parameter full of type bool. In POST /notes the JSON body is read into a Pydantic model NoteIn. A note
  says that a wrong type, such as /notes/abc, gets a 422 response naming the field that failed.
visual_caption: Where each part of a request goes, and what happens when its type is wrong.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read 'First Steps', 'Path Parameters', 'Query Parameters' and 'Request Body'."}
walkthrough: |
  from fastapi import FastAPI
  from pydantic import BaseModel

  app = FastAPI()
  NOTES: dict[int, dict] = {1: {"title": "TCP", "body": "Reliable, ordered bytes."}}

  class NoteIn(BaseModel):
      title: str
      body: str = ""

  @app.get("/notes/{note_id}")
  def read_note(note_id: int, full: bool = False):      # note_id: path, full: query (optional)
      note = NOTES[note_id]
      return note if full else {"title": note["title"]}

  @app.post("/notes", status_code=201)
  def create_note(note: NoteIn):                          # a model parameter is read from the JSON body
      new_id = max(NOTES) + 1
      NOTES[new_id] = note.model_dump()
      return {"id": new_id, **NOTES[new_id]}

  # Run it:  pip install "fastapi[standard]"  then  fastapi dev main.py  and open http://127.0.0.1:8000/docs
guided_exercise: >
  Run the walkthrough and use the /docs page to call `GET /notes/1`, then `GET /notes/1?full=true`, then
  `GET /notes/abc`. Read the 422 response and find the field name in it. Then `POST /notes` a body with no
  title and read that 422 too.
independent_exercise: >
  Add `GET /notes` that takes optional query parameters `limit: int = 10` and `q: str | None = None`, and
  returns at most `limit` notes whose title contains `q` (all notes when `q` is missing).
quiz:
  - id: q.fastapi.1
    stem: "In `@app.get(\"/items/{item_id}\")` with `def read(item_id: int, page: int = 1)`, where does FastAPI read `page` from?"
    options: ["The path", "The query string, for example `?page=2`", "The JSON body", "A header"]
    answer: 1
    explanation: A parameter that is not in the path and is a simple type is a query parameter. Its default makes it optional.
  - id: q.fastapi.2
    stem: A client calls `GET /items/abc` and `item_id` is declared as `int`. What does FastAPI return?
    options: ["500, because int('abc') fails in your code", "422, with an error that names item_id", "404", "200 with item_id set to 0"]
    answer: 1
    explanation: Validation happens before your function runs. A value that cannot be an int gets a 422 that says which field failed and why.
  - id: q.fastapi.3
    stem: "How does FastAPI know that a `note: NoteIn` parameter should be read from the JSON body?"
    options: ["Because the method is POST", "Because NoteIn is a Pydantic model", "Because the parameter is called note", "It must be marked with a comment"]
    answer: 1
    explanation: Parameters whose type is a Pydantic model are read from the request body, whatever the method.
assignment: >
  Build a tiny "bookmarks" API in memory: create, read one, list with `limit` and a search query. Keep it;
  the next two lessons extend it.
completion: "quiz >= 80% and independent exercise done"
review_by: 2027-06-01
---
## A path operation is a function with a route

`@app.get("/notes/{note_id}")` registers the function below it for `GET` requests to that path. FastAPI
calls it with arguments taken from the request and turns the return value (a dict, a list or a model) into
JSON.

## Where each parameter comes from

- A name that appears in the path, such as `{note_id}`, is a **path parameter**.
- Any other simple parameter (`int`, `str`, `bool`, ...) is a **query parameter**. Give it a default to make
  it optional; without a default the client must send it.
- A parameter whose type is a **Pydantic model** is read from the **JSON body**.

The type hint does real work. FastAPI converts the text `"7"` to the int `7`, and `"true"` to `True`. If
conversion or validation fails it never calls your function: the client gets **422** with a list of errors,
each naming the location and field.

## Free documentation

Every app serves interactive docs at `/docs`, generated from the same type hints. It is the quickest way to
try an endpoint while you build it.
