---
id: lesson.backend.auth-jobs.authorization
title: Authorization, owner checks and auth tests
type: text
track: backend
topics: [Authorization, API testing]
est_min: 50
objectives:
  - Tell authentication (who are you, 401) apart from authorization (are you allowed, 403 or 404).
  - Stop insecure direct object references (IDOR) with an owner check in a reusable dependency.
  - Test authorization rules by overriding the current-user dependency, plus one end-to-end test with a real token.
prerequisites: [lesson.backend.auth-jobs.passwords-and-tokens]
real_world: >
  Broken access control tops the OWASP Top 10. The usual bug is simple: an endpoint checks that the caller
  is logged in, then loads `/notes/42` without checking whose note 42 is, so any user can read anyone's data
  by changing the number. One owner check, and a test that tries it as another user, prevent it.
visual: |
  GET /notes/7   Authorization: Bearer <token for bob>

  get_current_username ── no / bad token ─────────────────► 401 Unauthorized
          │ "bob"
  get_owned_note(7, "bob")
          ├─ note 7 missing ─────────────────────────────► 404
          ├─ note 7 owned by "ada" ── hide that it exists ► 404
          └─ owned by "bob" ─────────────────────────────► 200 + note

  GET /admin/notes  as "bob" (not in ADMINS) ─────────────► 403 Forbidden
visual_alt: >
  A request for note 7 with Bob's token. First get_current_username runs; a missing or bad token gives 401
  Unauthorized. Then get_owned_note checks note 7 for Bob: if it does not exist the answer is 404, if it
  belongs to Ada the answer is also 404 so its existence is not revealed, and if Bob owns it the answer is
  200 with the note. A separate request to the admin route by Bob, who is not an admin, gets 403 Forbidden.
visual_caption: 401 means "I don't know who you are"; 403 or 404 means "I know, and you may not".
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Authorization Cheat Sheet' and the 'Insecure Direct Object Reference Prevention Cheat Sheet'."}
  - {resource: portswigger-academy, role: secondary, note: "Read the 'Access control' topic, including its page on insecure direct object references."}
  - {resource: owasp-top-ten, role: secondary, note: "Read A01, Broken Access Control."}
walkthrough: |
  # Add this to the end of auth_app.py from the previous lesson.
  from pydantic import BaseModel

  ADMINS = {"root"}
  notes: dict[int, dict] = {}            # note id -> {"id", "owner", "body"}

  class NoteIn(BaseModel):
      body: str

  @app.post("/notes", status_code=201)
  def create_note(data: NoteIn, username: str = Depends(get_current_username)):
      note_id = max(notes, default=0) + 1
      notes[note_id] = {"id": note_id, "owner": username, "body": data.body}
      return notes[note_id]

  def get_owned_note(note_id: int, username: str = Depends(get_current_username)) -> dict:
      note = notes.get(note_id)
      if note is None or note["owner"] != username:      # the owner check
          raise HTTPException(status_code=404, detail="Note not found.")
      return note

  @app.get("/notes/{note_id}")
  def read_note(note: dict = Depends(get_owned_note)):
      return note

  @app.delete("/notes/{note_id}", status_code=204)
  def delete_note(note: dict = Depends(get_owned_note)):
      del notes[note["id"]]

  def require_admin(username: str = Depends(get_current_username)) -> str:
      if username not in ADMINS:
          raise HTTPException(status_code=403, detail="Admins only.")
      return username

  @app.get("/admin/notes")
  def all_notes(admin: str = Depends(require_admin)):
      return list(notes.values())

  # test_notes.py   (run with: pytest -q test_notes.py   ->  5 passed)
  import pytest
  from fastapi.testclient import TestClient

  from auth_app import app, get_current_username, notes, users

  client = TestClient(app)

  def act_as(username: str) -> None:
      app.dependency_overrides[get_current_username] = lambda: username

  @pytest.fixture(autouse=True)
  def clean():
      notes.clear(); users.clear()
      yield
      app.dependency_overrides.clear()

  def test_no_token_is_401():
      assert client.get("/notes/1").status_code == 401

  def test_owner_can_read_and_delete():
      act_as("ada")
      note_id = client.post("/notes", json={"body": "mine"}).json()["id"]
      assert client.get(f"/notes/{note_id}").json()["body"] == "mine"
      assert client.delete(f"/notes/{note_id}").status_code == 204

  def test_other_user_gets_404_not_the_note():
      act_as("ada")
      note_id = client.post("/notes", json={"body": "private"}).json()["id"]
      act_as("bob")
      assert client.get(f"/notes/{note_id}").status_code == 404
      assert client.delete(f"/notes/{note_id}").status_code == 404
      assert note_id in notes                      # still there

  def test_admin_route_is_403_for_normal_users():
      act_as("ada")
      assert client.get("/admin/notes").status_code == 403
      act_as("root")
      assert client.get("/admin/notes").status_code == 200

  def test_real_token_end_to_end():
      client.post("/register", data={"username": "ada", "password": "correct horse"})
      token = client.post("/token", data={"username": "ada", "password": "correct horse"}).json()["access_token"]
      r = client.post("/notes", json={"body": "hi"}, headers={"Authorization": f"Bearer {token}"})
      assert r.status_code == 201 and r.json()["owner"] == "ada"
guided_exercise: >
  Add the code to `auth_app.py`, save `test_notes.py` next to it and run `pytest -q test_notes.py` (5 passed; plain `pytest -q`
  also runs the previous lesson's tests, 10 passed). Now create
  the IDOR bug on purpose: in `get_owned_note` change the condition to `if note is None:` and run the tests
  again with `pytest -q test_notes.py`. Only `test_other_user_gets_404_not_the_note` fails, because Bob can now read Ada's note. That test
  is your guard against the most common access-control bug. Put the owner check back.
independent_exercise: >
  Add `PATCH /notes/{note_id}` that changes the body, reusing `get_owned_note`, and write tests showing the
  owner can edit and another user gets 404 and leaves the body unchanged. Then let admins read any single
  note through `GET /notes/{note_id}` without weakening the owner check for everyone else, and add a test
  for it.
quiz:
  - id: q.authjobs.5
    stem: A request to `GET /admin/notes` carries a valid token for a normal user. Which status fits best?
    options: ["401 Unauthorized", "403 Forbidden", "400 Bad Request", "500 Internal Server Error"]
    answer: 1
    explanation: The server knows who the caller is (authenticated), but that user is not allowed (not authorised). 401 is for a missing or invalid token.
  - id: q.authjobs.6
    stem: "`GET /invoices/{id}` checks the token, then returns `db.get(Invoice, id)`. What is the bug?"
    options: ["None; the token check is enough", "An insecure direct object reference: any logged-in user can read any invoice by changing the id", "The id should be a string", "It should return 403 for every request"]
    answer: 1
    explanation: Being logged in says nothing about owning invoice `id`. Compare the invoice's owner with the current user before returning it.
  - id: q.authjobs.7
    stem: Why does `get_owned_note` answer 404, not 403, when the note belongs to someone else?
    options: ["404 is faster to send", "So a caller cannot learn which note ids exist for other users", "403 is only for admins", "FastAPI cannot send 403 from a dependency"]
    answer: 1
    explanation: A 403 would confirm the note exists. 404 for both "missing" and "not yours" leaks nothing. 403 is fine when existence is not secret, as for the admin route.
  - id: q.authjobs.8
    stem: 'Why do most tests use `app.dependency_overrides[get_current_username] = lambda: "bob"` instead of logging in?'
    options: ["Overrides test the password hashing better", "They make each test short and focused on the rule under test; one end-to-end test still checks the real token path", "Logging in is impossible in tests", "Overrides are required by pytest"]
    answer: 1
    explanation: Overriding the user dependency lets a test switch users in one line. Keep at least one test that goes through the real login so the wiring is covered too.
assignment: >
  Give every bookmark an owner in your bookmarks API. Make listing return only the caller's bookmarks, and
  make read, update and delete go through one owner-check dependency. Write a test for each endpoint that
  acts as a second user and expects 404, and one end-to-end test that logs in for real.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Authentication versus authorization

Authentication answers "who are you?": no token, a forged token or an expired one means 401 Unauthorized
(the name is historical; it means unauthenticated). Authorization answers "may you do this?": a known user
asking for something they are not allowed gets 403 Forbidden, or 404 when you do not want to reveal that the
thing exists. Check authorization on the server for every request; hiding a button in the UI is not a check.

## Owner checks against IDOR

An insecure direct object reference happens when an endpoint trusts an id from the URL. Put the check in one
dependency, such as `get_owned_note`, that loads the object and compares its owner with the current user.
Every endpoint that touches one note depends on it, so a new endpoint cannot forget the check. With a
database, filter in the query itself: `WHERE id = :id AND owner_id = :user_id`.

## Testing access rules

Test each rule from the outside: no token gives 401, the owner gets 200, another user gets 404, a normal user
on an admin route gets 403. `dependency_overrides` lets each test pick the current user in one line; clear it
after every test in a fixture. Keep one end-to-end test that registers, logs in and uses the real token, so
the override never hides a broken login.
