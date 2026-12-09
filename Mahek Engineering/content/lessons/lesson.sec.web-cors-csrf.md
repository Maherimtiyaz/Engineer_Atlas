---
id: lesson.sec.web-cors-csrf
title: Same-origin policy, CORS and CSRF
type: text
track: backend
topics: [Web security]
est_min: 50
objectives:
  - State what an origin is and what the browser's same-origin policy blocks and does not block.
  - Configure CORS in FastAPI with an exact list of origins, and explain why CORS is not access control for your server.
  - Demonstrate cross-site request forgery against a deliberately unsafe endpoint you wrote, then fix it with an Origin check and a CSRF token, and prove the fix with tests.
prerequisites: [lesson.sec.web-cookies-sessions]
real_world: >
  Any page a logged-in user visits can make their browser send requests to your site, and the browser adds
  your cookies when its rules allow. If a state-changing endpoint trusts the cookie alone, another site can
  change a user's email, password or settings without them knowing. CORS settings are also copied between
  projects carelessly; one wrong line lets every website read your users' data through their browsers.
visual: |
  origin = scheme + host + port      https://app.example  ≠  https://evil.example
                                     https://app.example  ≠  http://app.example

  page on https://evil.example
    │  <form action="https://api.app.example/email" method="post">  (auto-submitted)
    ▼
  browser ── POST /email + Cookie: session=… (if SameSite allows) ──► server
    unsafe endpoint: cookie is valid ──► email changed        ✗ CSRF
    fixed endpoint:  Origin is evil.example ──► 403
                     no X-CSRF-Token matching the session ──► 403

  CORS: server says "Access-Control-Allow-Origin: https://app.example"
        ──► only scripts on that origin may READ the response
visual_alt: >
  An origin is the scheme, host and port together, so https app.example differs from https evil.example and
  from http app.example. A page on evil.example auto-submits a form to the API; the browser sends the POST
  with the user's session cookie when SameSite allows it. The unsafe endpoint sees a valid cookie and
  changes the email. The fixed endpoint refuses the request because the Origin header is evil.example, or
  because there is no CSRF token matching the session. Separately, the CORS header names the one origin whose
  scripts may read responses.
visual_caption: The same-origin policy stops other sites reading your responses, not sending you requests.
references:
  - {resource: portswigger-academy, role: primary, note: "Read the 'Cross-site request forgery (CSRF)' and 'CORS' topics, then try their first labs."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "Read the 'Cross-Site Request Forgery Prevention Cheat Sheet'."}
  - {resource: fastapi-tutorial, role: secondary, note: "Read the 'CORS (Cross-Origin Resource Sharing)' page."}
walkthrough: |
  # Install: pip install fastapi httpx2 pytest python-multipart
  # Put every file below in one folder.

  # csrf_app.py
  import secrets

  from fastapi import Cookie, Depends, FastAPI, Form, Header, HTTPException, Response
  from fastapi.middleware.cors import CORSMiddleware

  SITE = "https://app.example"          # where our own front end is served
  app = FastAPI()
  app.add_middleware(
      CORSMiddleware,
      allow_origins=[SITE],             # an exact list, never "*" together with credentials
      allow_credentials=True,
      allow_methods=["GET", "POST"],
      allow_headers=["Content-Type", "X-CSRF-Token"],
  )
  sessions: dict[str, dict] = {}        # session id -> {"user", "email", "csrf"}

  @app.post("/login")                   # demo login: no password, so we can focus on CSRF
  def login(response: Response, username: str = Form()):
      sid = secrets.token_urlsafe(32)
      sessions[sid] = {"user": username, "email": f"{username}@mail.example",
                       "csrf": secrets.token_urlsafe(32)}
      response.set_cookie("session", sid, httponly=True, secure=True, samesite="lax")
      return {"csrf_token": sessions[sid]["csrf"]}    # the page keeps it and sends it back

  def session_data(session: str | None = Cookie(default=None)) -> dict:
      data = sessions.get(session or "")
      if data is None:
          raise HTTPException(status_code=401, detail="Not logged in.")
      return data

  @app.get("/account")
  def account(data: dict = Depends(session_data)):
      return {"user": data["user"], "email": data["email"]}

  @app.post("/email-unsafe")            # VULNERABLE: the cookie alone authorises the change
  def change_email_unsafe(email: str = Form(), data: dict = Depends(session_data)):
      data["email"] = email
      return {"email": email}

  def csrf_protect(data: dict = Depends(session_data),
                   origin: str | None = Header(default=None),
                   x_csrf_token: str = Header(default="")) -> dict:
      if origin is not None and origin != SITE:                    # 1. who sent it?
          raise HTTPException(status_code=403, detail="Cross-site request refused.")
      if not secrets.compare_digest(x_csrf_token, data["csrf"]):   # 2. does it know the secret?
          raise HTTPException(status_code=403, detail="Missing or wrong CSRF token.")
      return data

  @app.post("/email")                   # FIXED
  def change_email(email: str = Form(), data: dict = Depends(csrf_protect)):
      data["email"] = email
      return {"email": email}

  # try_it.py   (run with: python try_it.py)
  from fastapi.testclient import TestClient
  from csrf_app import SITE, app

  client = TestClient(app, base_url="https://api.app.example")
  token = client.post("/login", data={"username": "ada"}).json()["csrf_token"]

  # A form on https://evil.example posts here. The browser attaches Ada's cookie
  # whenever SameSite allows it (and in browsers that ignore SameSite).
  evil = {"Origin": "https://evil.example"}
  r = client.post("/email-unsafe", data={"email": "attacker@evil.example"}, headers=evil)
  print("unsafe:", r.status_code, client.get("/account").json()["email"])
  r = client.post("/email", data={"email": "attacker@evil.example"}, headers=evil)
  print("fixed, evil origin:", r.status_code, r.json())
  r = client.post("/email", data={"email": "ada@new.example"}, headers={"Origin": SITE})
  print("fixed, no token:", r.status_code, r.json())
  r = client.post("/email", data={"email": "ada@new.example"},
                  headers={"Origin": SITE, "X-CSRF-Token": token})
  print("fixed, our page:", r.status_code, r.json())

  # CORS: the browser asks first (preflight) before a script sends a custom header.
  for origin in [SITE, "https://evil.example"]:
      r = client.options("/email", headers={"Origin": origin,
                                            "Access-Control-Request-Method": "POST",
                                            "Access-Control-Request-Headers": "x-csrf-token"})
      print("preflight", origin, r.status_code, r.headers.get("access-control-allow-origin"))
  r = client.get("/account", headers=evil)
  print("simple GET from evil:", r.status_code, r.headers.get("access-control-allow-origin"))

  # Output:
  # unsafe: 200 attacker@evil.example          <- the forged form changed Ada's email
  # fixed, evil origin: 403 {'detail': 'Cross-site request refused.'}
  # fixed, no token: 403 {'detail': 'Missing or wrong CSRF token.'}
  # fixed, our page: 200 {'email': 'ada@new.example'}
  # preflight https://app.example 200 https://app.example
  # preflight https://evil.example 400 None
  # simple GET from evil: 200 None             <- the server still answered; only the browser hides it

  # test_csrf.py   (run with: pytest -q   ->  6 passed)
  import pytest
  from fastapi.testclient import TestClient

  from csrf_app import SITE, app, sessions

  @pytest.fixture
  def client():
      sessions.clear()
      c = TestClient(app, base_url="https://api.app.example")
      c.token = c.post("/login", data={"username": "ada"}).json()["csrf_token"]
      return c

  def change(client, headers):
      return client.post("/email", data={"email": "attacker@evil.example"}, headers=headers)

  def email(client):
      return client.get("/account").json()["email"]

  def test_cross_site_post_is_refused(client):
      assert change(client, {"Origin": "https://evil.example", "X-CSRF-Token": client.token}).status_code == 403
      assert email(client) == "ada@mail.example"

  @pytest.mark.parametrize("token", [None, "", "guessed-token"])
  def test_missing_or_wrong_token_is_refused(client, token):
      headers = {"Origin": SITE} | ({"X-CSRF-Token": token} if token is not None else {})
      assert change(client, headers).status_code == 403
      assert email(client) == "ada@mail.example"

  def test_own_page_with_token_works(client):
      assert change(client, {"Origin": SITE, "X-CSRF-Token": client.token}).status_code == 200

  def test_cors_does_not_trust_other_origins(client):
      r = client.get("/account", headers={"Origin": "https://evil.example"})
      assert "access-control-allow-origin" not in r.headers
      r = client.get("/account", headers={"Origin": SITE})
      assert r.headers["access-control-allow-origin"] == SITE
guided_exercise: >
  Put the three files in one folder, run `python try_it.py`, then `pytest -q` (6 passed). Now make the most
  common CORS mistake on purpose: in `csrf_app.py` replace `allow_origins=[SITE],` with
  `allow_origin_regex=".*",`. Run `pytest -q`: `test_cors_does_not_trust_other_origins` fails. Check the
  headers of a GET to `/account` with `Origin: https://evil.example`: the server now answers
  `access-control-allow-origin: https://evil.example` and `access-control-allow-credentials: true`, so a
  script on any website could read a logged-in user's account through their browser. Put the line back.
independent_exercise: >
  Add `POST /password` protected by the same `csrf_protect` dependency, and a test for each refusal case.
  Then rotate the CSRF token at login (it already changes, because each login makes a new session) and add a
  test showing that a token from a previous session is refused. Finally, write two sentences explaining why
  `SameSite=Lax` alone stops the form attack in current browsers, but a token is still worth having.
quiz:
  - id: q.secweb.5
    stem: "Which pair has the SAME origin?"
    options: ["https://app.example and http://app.example", "https://app.example and https://app.example:443/settings", "https://app.example and https://api.app.example", "https://app.example:8443 and https://app.example"]
    answer: 1
    explanation: Origin is scheme, host and port. 443 is the default port for https, and the path does not count.
  - id: q.secweb.6
    stem: 'A script on https://evil.example calls `fetch("https://api.app.example/account", {credentials: "include"})`, and the API sends no CORS headers. What happens?'
    options: ["The browser never sends the request", "The request may reach the server, but the browser refuses to let the script read the response", "The server returns 403 automatically", "The script reads the response normally"]
    answer: 1
    explanation: The same-origin policy blocks reading, not sending. That is why a server must refuse unwanted state changes itself, as the CSRF checks do.
  - id: q.secweb.7
    stem: Why is a CSRF token in a custom header or form field effective?
    options: ["Attackers cannot send headers", "The attacker's page cannot read the token, because it is only given to pages on our own origin, so a forged request cannot include it", "It encrypts the cookie", "It makes the request slower"]
    answer: 1
    explanation: The cookie is sent automatically, but the token must be added by our own page. A request without the right token is refused.
  - id: q.secweb.8
    stem: "Which CORS setup is dangerous for an API that uses cookies?"
    options: ["allow_origins=['https://app.example'] with allow_credentials=True", "Reflecting any request Origin back in Access-Control-Allow-Origin with allow_credentials=True", "No CORS middleware at all", "allow_methods=['GET']"]
    answer: 1
    explanation: Reflecting every origin with credentials lets any site read logged-in users' responses. Browsers refuse a literal `*` with credentials, which is why careless setups reflect the origin instead.
assignment: >
  If your bookmarks API has a browser front end, add CORS with an exact list of your front end's origins,
  and add an Origin check and a CSRF token to every POST, PATCH and DELETE that uses cookie sessions. Add tests
  that send a cross-site request and a request without a token, and expect 403.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The same-origin policy

An origin is scheme, host and port. A browser lets a page read responses only from its own origin. It does
not stop the page from sending requests elsewhere: forms, images and scripts have always been able to send
requests to any site, and the browser attaches that site's cookies when the cookie rules allow. So the
policy protects confidentiality (other sites cannot read your data) but not intent (other sites can ask
your server to do things).

## CORS loosens the policy, on purpose

CORS lets a server say "scripts from these origins may read my responses". For requests with custom headers
or methods the browser first sends an `OPTIONS` preflight and only continues if the answer allows it. Use an
exact list of origins. Never reflect whatever `Origin` arrives together with `allow_credentials=True`. And
remember that CORS is enforced by browsers only: curl and scripts ignore it, and the server still ran the
request. Authentication and authorization still decide what is allowed.

## Stopping CSRF

Cross-site request forgery is another site causing a logged-in browser to send a state-changing request. The
layers are: never change state on GET; use `SameSite=Lax` or `Strict` cookies; check the `Origin` header on
state-changing requests; and require a secret CSRF token, tied to the session and compared with
`secrets.compare_digest`, that only your own pages know. APIs that take a bearer token in the
`Authorization` header are not exposed to CSRF in the same way, because browsers never add that header by
themselves.
