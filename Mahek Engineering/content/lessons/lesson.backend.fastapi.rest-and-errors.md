---
id: lesson.backend.fastapi.rest-and-errors
title: REST design - methods, status codes and errors
type: text
track: backend
topics: [REST APIs, FastAPI]
est_min: 45
objectives:
  - Map create, read, update and delete onto HTTP methods and resource paths.
  - Pick the right status code for success and for the common failures.
  - Return errors with `HTTPException` and hide fields with `response_model`.
prerequisites: [lesson.backend.fastapi.path-operations]
real_world: >
  Clients, front ends and other teams' services all depend on your API behaving predictably. Consistent paths,
  methods and status codes mean they can handle a 404 or a 409 without reading your code.
visual: |
  resource: /notes                      method   path            success   common failures
  ───────────────────────────────────   ──────   ─────────────   ───────   ─────────────────────
  list notes                            GET      /notes          200       -
  create a note                         POST     /notes          201       422 bad body, 409 clash
  read one note                         GET      /notes/{id}     200       404 not found
  replace / update                      PUT/PATCH /notes/{id}    200       404, 422
  delete                                DELETE   /notes/{id}     204       404
visual_alt: >
  A table for the resource /notes. Listing is GET /notes, 200. Creating is POST /notes, 201, failing with 422
  for a bad body or 409 for a clash. Reading one is GET /notes/{id}, 200, or 404. Updating is PUT or PATCH
  /notes/{id}, 200, or 404 or 422. Deleting is DELETE /notes/{id}, 204, or 404.
visual_caption: One resource, five operations; the status code tells the client what happened.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read 'Response Model', 'Response Status Code' and 'Handling Errors'."}
walkthrough: |
  from fastapi import FastAPI, HTTPException, Response
  from pydantic import BaseModel

  app = FastAPI()

  class UserIn(BaseModel):
      email: str
      password: str

  class UserOut(BaseModel):          # what the client is allowed to see
      id: int
      email: str

  USERS: dict[int, dict] = {}

  @app.post("/users", status_code=201, response_model=UserOut)
  def create_user(user: UserIn):
      if any(u["email"] == user.email for u in USERS.values()):
          raise HTTPException(status_code=409, detail="That email is already registered.")
      new_id = len(USERS) + 1
      USERS[new_id] = {"id": new_id, **user.model_dump()}
      return USERS[new_id]           # the password is dropped by response_model

  @app.get("/users/{user_id}", response_model=UserOut)
  def read_user(user_id: int):
      if user_id not in USERS:
          raise HTTPException(status_code=404, detail="User not found.")
      return USERS[user_id]

  @app.delete("/users/{user_id}", status_code=204)
  def delete_user(user_id: int):
      if USERS.pop(user_id, None) is None:
          raise HTTPException(status_code=404, detail="User not found.")
      return Response(status_code=204)  # 204 means "done, and no body"
guided_exercise: >
  Run the walkthrough. Create a user, then create the same email again and read the 409 body
  (`{"detail": "..."}`). Confirm that neither response contains the password. Delete the user twice and
  compare the two status codes.
independent_exercise: >
  Add `PATCH /users/{user_id}` that takes a model with an optional `email` and changes only the fields that
  were sent (hint: `model_dump(exclude_unset=True)`). Return 404 for an unknown id and 409 if the new email
  belongs to someone else.
quiz:
  - id: q.fastapi.4
    stem: A client creates a resource successfully with POST. Which status code fits best?
    options: ["200 OK", "201 Created", "204 No Content", "202 Accepted"]
    answer: 1
    explanation: 201 says a new resource was created. 202 means accepted for later processing, and 204 means success with no body.
  - id: q.fastapi.5
    stem: "What does `response_model=UserOut` do when the function returns a dict that also has a `password` key?"
    options: ["Raises an error", "Returns the password too", "Validates the output and returns only the fields declared on UserOut", "Hashes the password"]
    answer: 2
    explanation: The response model filters and validates the output, which is how you stop internal fields from leaking.
  - id: q.fastapi.6
    stem: Which HTTP methods are idempotent, meaning that repeating the same request leaves the server in the same state? Select all that apply.
    options: ["GET", "PUT", "DELETE", "POST"]
    answers: [0, 1, 2]
    explanation: Repeating GET, PUT or DELETE has the same effect as doing it once. Repeating POST usually creates another resource.
assignment: >
  Extend your bookmarks API with update and delete. Return 404, 409 and 422 where they apply, and add a
  response model that leaves out any internal field.
completion: "quiz >= 80% and independent exercise done"
review_by: 2027-06-01
---
## Resources and methods

REST names **resources** with nouns (`/notes`, `/notes/7`) and uses the **HTTP method** for the action:
GET reads, POST creates, PUT replaces, PATCH changes part, DELETE removes. Avoid verbs in paths such as
`/createNote`: the method already says it.

## Status codes are part of the answer

- **2xx success**: 200 with a body, 201 after creating, 204 for success with no body.
- **4xx the client must change something**: 400 bad request, 401 not signed in, 403 signed in but not allowed,
  404 not found, 409 conflicts with the current state, 422 the body or parameters failed validation.
- **5xx the server failed**: the client did nothing wrong. Never return 500 on purpose for a bad input.

## Errors and output in FastAPI

`raise HTTPException(status_code=404, detail="...")` stops the function and sends that code with a JSON body
`{"detail": "..."}`. Put the success code on the decorator (`status_code=201`). Give each endpoint a
`response_model` so the shape of the output is checked and private fields such as password hashes never leave
the server.
