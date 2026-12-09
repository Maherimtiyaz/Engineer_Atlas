---
id: lesson.sec.web-cookies-sessions
title: Cookies, sessions and login weaknesses
type: text
track: backend
topics: [Web security, Authentication]
est_min: 50
objectives:
  - Explain how a browser stores a cookie and sends it back with every matching request, and what the HttpOnly, Secure, SameSite, Path and Max-Age attributes change.
  - Build a server-side session login in FastAPI that issues a new random session id at every login and really ends the session at logout.
  - Close three common login weaknesses (session fixation, username enumeration and unlimited password guessing) and prove each fix with a test.
prerequisites: [lesson.backend.auth-jobs.passwords-and-tokens, lesson.cs.networks.http-and-https]
real_world: >
  Most web apps that people use in a browser keep you logged in with a cookie. Whoever holds that cookie is
  you, so attackers try to steal it, plant one of their own before you log in, or keep using it after you
  log out. Login forms are also guessed at by bots all day. A few lines of careful code remove these
  attacks, and tests stop them coming back.
visual: |
  browser                                   server
  POST /login  user + password  ──────────► verify hash
                                            new random id  sessions["k3J…"] = {user: ada, expires}
            ◄── Set-Cookie: session=k3J…; HttpOnly; Secure; SameSite=Lax; Max-Age=1800

  GET /me   Cookie: session=k3J…  ─────────► look up "k3J…" ──► {"user": "ada"}

  POST /logout                     ─────────► delete "k3J…" on the server
            ◄── Set-Cookie: session=""; Max-Age=0      (an old copy of k3J… is now useless)
visual_alt: >
  A browser posts a username and password to /login. The server checks the password hash, creates a new
  random session id, stores it with the user and an expiry time, and answers with a Set-Cookie header that
  carries the id and the HttpOnly, Secure, SameSite=Lax and Max-Age attributes. Later the browser sends the
  cookie with GET /me and the server looks the id up to find the user. At logout the server deletes the id
  from its own store and tells the browser to delete the cookie, so a copied id no longer works.
visual_caption: The cookie only holds a random id. Everything it means lives on the server, which can end it at any time.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Session Management Cheat Sheet' and the 'Authentication Cheat Sheet'."}
  - {resource: portswigger-academy, role: secondary, note: "Read the 'Authentication' topic and try its first labs; they are built for practice."}
  - {resource: owasp-top-ten, role: secondary, note: "Read the category on identification and authentication failures."}
walkthrough: |
  # Install: pip install fastapi httpx2 pytest python-multipart "pwdlib[argon2]==0.4.2"
  # Put every file below in one folder.

  # session_app.py
  import secrets
  import time

  from fastapi import Cookie, FastAPI, Form, HTTPException, Response
  from pwdlib import PasswordHash

  password_hash = PasswordHash.recommended()
  DUMMY_HASH = password_hash.hash("dummy-password")
  users = {"ada": password_hash.hash("correct horse")}   # username -> Argon2 hash
  sessions: dict[str, dict] = {}                         # session id -> {"user", "expires"}
  failures: dict[str, list[float]] = {}                  # username -> times of recent failed logins

  SESSION_SECONDS = 30 * 60
  MAX_FAILURES, WINDOW = 5, 15 * 60

  app = FastAPI()

  def too_many_failures(username: str) -> bool:
      now = time.time()
      recent = [t for t in failures.get(username, []) if now - t < WINDOW]
      failures[username] = recent
      return len(recent) >= MAX_FAILURES

  @app.post("/login")
  def login(response: Response, username: str = Form(), password: str = Form(),
            session: str | None = Cookie(default=None)):
      if too_many_failures(username):
          raise HTTPException(status_code=429, detail="Too many attempts. Try again later.")
      stored = users.get(username)
      ok = password_hash.verify(password, stored or DUMMY_HASH)
      if stored is None or not ok:
          failures.setdefault(username, []).append(time.time())
          # Same message for "no such user" and "wrong password": no username enumeration.
          raise HTTPException(status_code=401, detail="Wrong username or password.")
      failures.pop(username, None)
      sessions.pop(session or "", None)          # drop any session the browser already had
      sid = secrets.token_urlsafe(32)            # a NEW random id at every login (no fixation)
      sessions[sid] = {"user": username, "expires": time.time() + SESSION_SECONDS}
      response.set_cookie("session", sid, max_age=SESSION_SECONDS, path="/",
                          httponly=True, secure=True, samesite="lax")
      return {"user": username}

  def current_user(session: str | None) -> str:
      data = sessions.get(session or "")
      if data is None or data["expires"] < time.time():
          raise HTTPException(status_code=401, detail="Not logged in.")
      return data["user"]

  @app.get("/me")
  def me(session: str | None = Cookie(default=None)):
      return {"user": current_user(session)}

  @app.post("/logout")
  def logout(response: Response, session: str | None = Cookie(default=None)):
      sessions.pop(session or "", None)          # the old id stops working on the server
      response.delete_cookie("session", path="/", httponly=True, secure=True, samesite="lax")
      return {"ok": True}

  # try_it.py   (run with: python try_it.py)
  from fastapi.testclient import TestClient
  from session_app import app

  client = TestClient(app, base_url="https://testserver")   # https, so the Secure cookie is sent back
  r = client.post("/login", data={"username": "ada", "password": "correct horse"})
  print(r.status_code, r.headers["set-cookie"].split(";", 1)[1].strip())
  print(client.get("/me").json())
  old_sid = client.cookies["session"]
  client.post("/logout")
  print(client.get("/me").status_code)
  client.cookies.set("session", old_sid)       # replay the old cookie
  print(client.get("/me").status_code)
  print(client.post("/login", data={"username": "nobody", "password": "x"}).json())
  print(client.post("/login", data={"username": "ada", "password": "x"}).json())

  # Output (the cookie value itself is random and not printed):
  # 200 HttpOnly; Max-Age=1800; Path=/; SameSite=lax; Secure
  # {'user': 'ada'}
  # 401
  # 401                                   <- the old id is dead on the server too
  # {'detail': 'Wrong username or password.'}
  # {'detail': 'Wrong username or password.'}   <- same answer: no hint which part was wrong

  # test_sessions.py   (run with: pytest -q   ->  5 passed)
  import pytest
  from fastapi.testclient import TestClient

  from session_app import app, failures, sessions

  @pytest.fixture
  def client():
      sessions.clear(); failures.clear()
      return TestClient(app, base_url="https://testserver")

  def login(client, password="correct horse"):
      return client.post("/login", data={"username": "ada", "password": password})

  def test_cookie_flags(client):
      cookie = login(client).headers["set-cookie"].lower()
      assert "httponly" in cookie and "secure" in cookie and "samesite=lax" in cookie

  def test_login_issues_a_new_session_id(client):
      client.cookies.set("session", "planted-by-attacker")   # an id the attacker chose
      r = login(client)
      assert r.cookies["session"] != "planted-by-attacker"
      assert "planted-by-attacker" not in sessions

  def test_logout_kills_the_session_on_the_server(client):
      old = login(client).cookies["session"]
      client.post("/logout")
      client.cookies.set("session", old)                    # replay the old cookie
      assert client.get("/me").status_code == 401

  def test_same_message_for_unknown_user_and_wrong_password(client):
      a = client.post("/login", data={"username": "nobody", "password": "x"})
      b = login(client, password="x")
      assert a.status_code == b.status_code == 401 and a.json() == b.json()

  def test_sixth_bad_password_is_429_even_if_correct(client):
      for _ in range(5):
          assert login(client, password="guess").status_code == 401
      assert login(client).status_code == 429
guided_exercise: >
  Put the three files in one folder, install the packages, run `python try_it.py` and then `pytest -q`
  (5 passed). Now plant the fixation bug on purpose: in `login` change the line that makes the id to
  `sid = session or secrets.token_urlsafe(32)`, so a browser that already has a session id keeps it. Run
  `pytest -q`: only `test_login_issues_a_new_session_id` fails, because an id the attacker chose before login
  now becomes a logged-in session. Put the line back. Then delete the `sessions.pop(...)` line in `logout`
  (replace it with `pass`) and run the tests: `test_logout_kills_the_session_on_the_server` fails, because
  a copied cookie still works after logout. Put it back.
independent_exercise: >
  Add an idle timeout: store `last_seen` in each session, refresh it on every `/me` call, and reject a
  session that has been idle for more than 10 minutes even if its 30-minute lifetime has not ended. Test it
  by changing the stored time in the test instead of sleeping. Then add `POST /change-password` that
  checks the old password, stores the new hash and deletes every other session of that user, and write a
  test showing that a second logged-in client is logged out.
quiz:
  - id: q.secweb.1
    stem: What does the `HttpOnly` attribute on a session cookie stop?
    options: ["The cookie being sent over plain HTTP", "JavaScript on the page reading the cookie through `document.cookie`, so an XSS bug cannot simply copy it", "The cookie being sent to other sites", "The server from changing the cookie"]
    answer: 1
    explanation: HttpOnly hides the cookie from scripts. `Secure` is the attribute that keeps it off plain HTTP, and `SameSite` controls cross-site sending.
  - id: q.secweb.2
    stem: An attacker gets a victim's browser to use a session id the attacker already knows, then waits for the victim to log in. Which fix stops this?
    options: ["Make the cookie HttpOnly", "Create a new random session id at login and discard any id the browser had before", "Hash the session id", "Make the password longer"]
    answer: 1
    explanation: This is session fixation. If the id changes at the moment of login, the id the attacker knows never becomes a logged-in session.
  - id: q.secweb.3
    stem: Why does the login answer "Wrong username or password." for both an unknown user and a wrong password?
    options: ["It is shorter", "Different messages would let anyone find out which usernames exist, which helps targeted guessing and phishing", "HTTP only allows one 401 message", "FastAPI requires it"]
    answer: 1
    explanation: Different messages, or very different response times, leak which accounts exist. The dummy hash check in the code keeps the timing similar too.
  - id: q.secweb.4
    stem: Logout only sends `Set-Cookie` with `Max-Age=0`, but does not touch the server's session store. What is the risk?
    options: ["None, the browser deletes the cookie", "Anyone who copied the cookie earlier can keep using it until it expires", "The user cannot log in again", "The cookie becomes readable by JavaScript"]
    answer: 1
    explanation: The browser obeys, but a stolen copy does not. Deleting the session on the server is what actually ends it.
assignment: >
  Add cookie-based sessions to your bookmarks API next to the bearer tokens you already have: a login that
  sets an HttpOnly, Secure, SameSite=Lax cookie with a fresh id, a logout that deletes the session on the
  server, and a limit on failed logins. Write one test per weakness from this lesson and keep them in CI.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Cookies are just headers

HTTP has no memory between requests. A server remembers you by sending `Set-Cookie: name=value; ...` once;
from then on the browser adds `Cookie: name=value` to every request for that site, automatically. The
attributes decide where it goes: `Secure` means HTTPS only, `HttpOnly` hides it from JavaScript,
`SameSite=Lax` keeps it off most cross-site requests (more in the next lesson), `Path` and `Domain` limit the
URLs, and `Max-Age` sets the lifetime. Because the browser sends the cookie on its own, whoever holds the
value is logged in.

## Server-side sessions

The safest cookie holds nothing but a long random id, made with `secrets.token_urlsafe(32)`, never with
`random` and never from the username or a counter. The meaning (who, until when) stays in a server store:
a dict here, Redis or a database table in a real app. That lets the server end a session at once: at
logout, after a password change, or when an admin locks an account. The signed tokens from the earlier
lesson cannot be withdrawn this way before they expire, which is one reason browser apps often prefer
sessions.

## Login weaknesses to close

Issue a new id at every login (no fixation). Give one message for every failed login (no enumeration). Count
failures per account and per client and slow them down or refuse them for a while (no unlimited guessing),
and in production keep those counts in a shared store such as Redis so every server process sees them.
Expire sessions after a fixed lifetime and after a period of inactivity. Each of these is a few lines, and
each deserves a test.
