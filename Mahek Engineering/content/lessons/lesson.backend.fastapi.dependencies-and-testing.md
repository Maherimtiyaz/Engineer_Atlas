---
id: lesson.backend.fastapi.dependencies-and-testing
title: Dependencies and testing with TestClient
type: text
track: backend
topics: [FastAPI, API testing]
est_min: 50
objectives:
  - Share setup such as a database session or the current user with `Depends`.
  - Test endpoints with `TestClient` and pytest, without starting a server.
  - Swap a dependency for a fake in tests with `app.dependency_overrides`.
prerequisites: [lesson.backend.fastapi.rest-and-errors]
real_world: >
  Real endpoints need a database session, settings and the signed-in user. Dependencies give each endpoint
  those things in one line, and let a test hand in a fake instead, so tests stay fast and never touch
  production data.
visual: |
  request ──► FastAPI ──► get_store()  ──► endpoint(store=…)
                              ▲
  in tests:  app.dependency_overrides[get_store] = lambda: FakeStore()

  test ──► TestClient(app).get("/notes/1") ──► the app in-process (no network, no server)
visual_alt: >
  A request goes to FastAPI, which calls the dependency get_store and passes its result to the endpoint. In
  tests, app.dependency_overrides replaces get_store with a function returning a fake store. A test calls
  TestClient(app).get("/notes/1"), which runs the app in the same process without a network or a server.
visual_caption: Dependencies are the seam where tests swap real resources for fakes.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read 'Dependencies' and 'Testing'."}
  - {resource: pytest-docs, role: secondary, note: "Read 'How to use fixtures'."}
walkthrough: |
  # main.py
  from fastapi import Depends, FastAPI, HTTPException

  app = FastAPI()

  class Store:
      def __init__(self) -> None:
          self.notes = {1: "TCP is reliable."}

  _store = Store()

  def get_store() -> Store:            # a dependency: any callable
      return _store

  @app.get("/notes/{note_id}")
  def read_note(note_id: int, store: Store = Depends(get_store)):
      if note_id not in store.notes:
          raise HTTPException(status_code=404, detail="Note not found.")
      return {"id": note_id, "body": store.notes[note_id]}

  # test_main.py   (run with: pytest)
  from fastapi.testclient import TestClient
  from main import Store, app, get_store

  client = TestClient(app)

  def test_reads_a_note():
      r = client.get("/notes/1")
      assert r.status_code == 200 and r.json() == {"id": 1, "body": "TCP is reliable."}

  def test_missing_note_is_404_with_a_fake_store():
      empty = Store(); empty.notes = {}
      app.dependency_overrides[get_store] = lambda: empty
      try:
          assert client.get("/notes/1").status_code == 404
      finally:
          app.dependency_overrides.clear()
guided_exercise: >
  Put the two files in one folder, install `fastapi` and `pytest`, and run `pytest -q`. Then break
  `read_note` on purpose (return 200 for a missing note) and watch the second test fail.
independent_exercise: >
  Add a test for `GET /notes/abc` that checks the 422 status and that the error mentions `note_id`. Then turn
  the override into a pytest fixture that clears `dependency_overrides` after each test.
quiz:
  - id: q.fastapi.7
    stem: What does `TestClient(app).get("/notes/1")` do?
    options: ["Sends a request over the internet to the deployed app", "Calls the app in the same process and returns a response object, with no server running", "Only checks that the route exists", "Starts uvicorn in the background"]
    answer: 1
    explanation: TestClient drives the app directly, so tests are fast and need no server or port.
  - id: q.fastapi.8
    stem: Why replace a dependency with `app.dependency_overrides` in a test?
    options: ["To make the endpoint faster in production", "To hand the endpoint a fake, such as an empty store or a test user, without changing its code", "Because Depends does not work in tests", "To skip validation"]
    answer: 1
    explanation: Overrides swap the real resource for a controlled one only while the test runs. Clear them afterwards.
  - id: q.fastapi.9
    stem: "`def read(store: Store = Depends(get_store))`. When is `get_store` called?"
    options: ["Once, when the app starts", "For each request to this endpoint, before the endpoint runs", "Only when the client sends a store header", "Never; it only documents the type"]
    answer: 1
    explanation: FastAPI resolves dependencies for every request and passes the result in as the argument.
assignment: >
  Write tests for every endpoint of your bookmarks API: the success case and each error code. Use a
  dependency for the store and an override for a fresh, empty store in each test.
completion: "quiz >= 80% and independent exercise done"
review_by: 2027-06-01
---
## Dependencies

`Depends(get_store)` tells FastAPI: "before calling this endpoint, call `get_store` and pass me what it
returns." A dependency is any callable, and it can take parameters and dependencies of its own. Typical uses
are a database session per request, loaded settings, and the current user worked out from a token. A
dependency that `yield`s can clean up after the response, for example by closing the session.

## Testing without a server

`TestClient(app)` runs your app in the same process. `client.get(...)`, `client.post(..., json=...)` and so
on return a response with `.status_code` and `.json()`. Test the success case and each error code your
endpoint promises: those codes are the contract clients rely on.

## Overrides

`app.dependency_overrides[real] = fake` makes FastAPI call `fake` wherever `real` is used. Tests can then use
an in-memory store or a fixed user. Always clear the overrides afterwards, ideally in a fixture, so one test
cannot leak into the next.
