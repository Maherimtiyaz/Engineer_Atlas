---
id: lesson.sec.owasp-xss-misconfiguration
title: "OWASP hands-on: XSS, output encoding and security misconfiguration"
type: text
track: backend
topics: [OWASP Top 10, Web security]
est_min: 50
objectives:
  - Store a script payload in a deliberately vulnerable review page you wrote and see it run in a browser (stored XSS).
  - Fix it by HTML-encoding output with `html.escape` (or an auto-escaping template engine) and prove the fix with a test.
  - Remove three security misconfigurations (tracebacks shown to clients, public API docs and a default secret in production) and test each one.
prerequisites: [lesson.sec.owasp-injection-access-control, lesson.sec.web-headers-csp]
real_world: >
  Cross-site scripting lets an attacker run JavaScript in other users' browsers, on your site, with their
  session. Misconfiguration is the quieter cousin: a debug flag left on, an admin page left open or a
  default key never changed. Both are among the findings most often reported against real web apps, and both
  have small, testable fixes.
visual: |
  POST /reviews  text = <img src=x onerror="document.title='pwned'">

  /unsafe/reviews  f"<li>{t}</li>"
    <li><img src=x onerror="document.title='pwned'"></li>   ──► browser RUNS it   ✗

  /reviews  f"<li>{html.escape(t)}</li>"
    <li>&lt;img src=x onerror=&quot;…&quot;&gt;</li>         ──► browser SHOWS it  ✓

  error in prod:  debug off ──► {"detail": "Internal error.", "error_id": "2d643a08e910"}
                  full traceback ──► server log only
visual_alt: >
  A review containing an image tag with an onerror script is stored. The unsafe page pastes it into the HTML,
  so the browser treats it as markup and runs the script. The fixed page escapes it first, turning angle
  brackets and quotes into entities, so the browser shows the text instead. Below, when an error happens in
  production, the client gets a generic message with an error id and the full traceback goes only to the
  server log.
visual_caption: Store what users send; encode it for the place where you output it.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Cross Site Scripting Prevention Cheat Sheet' and the 'Error Handling Cheat Sheet'."}
  - {resource: portswigger-academy, role: secondary, note: "Do the first stored and reflected labs in the 'Cross-site scripting' topic."}
  - {resource: owasp-top-ten, role: secondary, note: "Read Security Misconfiguration and Injection (which now includes XSS)."}
walkthrough: |
  # Install: pip install fastapi httpx2 pytest python-multipart
  # Put every file below in one folder.

  # review_app.py   A deliberately vulnerable app. Run it only on your own machine.
  import html
  import logging
  import os
  import uuid

  from fastapi import FastAPI, Form, Request
  from fastapi.responses import HTMLResponse, JSONResponse

  ENV = os.environ.get("APP_ENV", "dev")
  SECRET_KEY = os.environ.get("APP_SECRET_KEY", "dev-only-secret")
  if ENV == "prod" and SECRET_KEY == "dev-only-secret":
      raise RuntimeError("Set APP_SECRET_KEY: refusing to start in prod with the default key.")

  log = logging.getLogger("shop")
  app = FastAPI(
      debug=ENV == "dev",                                      # tracebacks to the browser: dev only
      docs_url=None if ENV == "prod" else "/docs",             # no public API explorer in prod
      redoc_url=None, openapi_url=None if ENV == "prod" else "/openapi.json",
  )
  reviews: list[str] = []

  # ===== Cross-site scripting (an injection bug) =====
  @app.post("/reviews", status_code=201)
  def add_review(text: str = Form()):
      reviews.append(text)                       # store exactly what was sent; encode on output
      return {"count": len(reviews)}

  @app.get("/unsafe/reviews", response_class=HTMLResponse)
  def reviews_unsafe():
      items = "".join(f"<li>{t}</li>" for t in reviews)            # text pasted into HTML
      return f"<!doctype html><title>Reviews</title><ul>{items}</ul>"

  @app.get("/reviews", response_class=HTMLResponse)
  def reviews_page():
      items = "".join(f"<li>{html.escape(t)}</li>" for t in reviews)   # < > & " ' become entities
      return f"<!doctype html><title>Reviews</title><ul>{items}</ul>"

  # ===== Security misconfiguration =====
  @app.get("/report")
  def report():
      return {"average": 10 / len(reviews)}      # a bug: ZeroDivisionError when there are no reviews

  @app.exception_handler(Exception)
  async def unexpected_error(request: Request, exc: Exception):
      error_id = uuid.uuid4().hex[:12]
      log.error("unhandled error id=%s path=%s", error_id, request.url.path, exc_info=exc)
      return JSONResponse(status_code=500, content={"detail": "Internal error.", "error_id": error_id})

  # try_it.py   (run with: python try_it.py)
  import os
  os.environ["APP_ENV"] = "prod"; os.environ["APP_SECRET_KEY"] = "a-long-random-value-from-a-secret-store"
  from fastapi.testclient import TestClient
  from review_app import app

  client = TestClient(app, raise_server_exceptions=False)
  payload = '<img src=x onerror="document.title=\'pwned\'">'
  client.post("/reviews", data={"text": "Great cable"})
  client.post("/reviews", data={"text": payload})
  print(client.get("/unsafe/reviews").text.split("<ul>")[1])
  print(client.get("/reviews").text.split("<ul>")[1])

  # Output:
  # <li>Great cable</li><li><img src=x onerror="document.title='pwned'"></li></ul>
  # <li>Great cable</li><li>&lt;img src=x onerror=&quot;document.title=&#x27;pwned&#x27;&quot;&gt;</li></ul>

  # misconfig.py   (run with: APP_ENV=dev python misconfig.py  and then  APP_ENV=prod APP_SECRET_KEY=x python misconfig.py)
  from fastapi.testclient import TestClient
  from review_app import ENV, app

  client = TestClient(app, raise_server_exceptions=False)
  r = client.get("/report")
  print(ENV, r.status_code, r.headers["content-type"], "Traceback" in r.text, "review_app.py" in r.text)
  print("  body starts:", r.text[:60].replace("\n", " "))
  print("  /docs:", client.get("/docs").status_code)

  # Output, APP_ENV=dev (the path in the traceback is yours):
  # dev 500 text/plain; charset=utf-8 True True
  #   body starts: Traceback (most recent call last):   File "/home/...
  #   /docs: 200
  # Output, APP_ENV=prod:
  # prod 500 application/json False False
  #   body starts: {"detail":"Internal error.","error_id":"2d643a08e910"}
  #   /docs: 404
  # And APP_ENV=prod with no APP_SECRET_KEY stops at import:
  # RuntimeError: Set APP_SECRET_KEY: refusing to start in prod with the default key.

  # test_review_app.py   (run with: pytest -q   ->  6 passed)
  import importlib

  import pytest
  from fastapi.testclient import TestClient

  import review_app

  PAYLOAD = '<img src=x onerror="document.title=\'pwned\'">'

  def load(monkeypatch, env, key="a-long-random-test-key"):
      monkeypatch.setenv("APP_ENV", env)
      monkeypatch.setenv("APP_SECRET_KEY", key)
      return importlib.reload(review_app)       # re-run the module with these settings

  @pytest.fixture
  def prod(monkeypatch):
      return TestClient(load(monkeypatch, "prod").app, raise_server_exceptions=False)

  def test_unsafe_page_contains_live_markup(prod):     # documents the bug
      prod.post("/reviews", data={"text": PAYLOAD})
      assert PAYLOAD in prod.get("/unsafe/reviews").text

  def test_reviews_are_html_encoded(prod):
      prod.post("/reviews", data={"text": PAYLOAD})
      page = prod.get("/reviews").text
      assert "<img" not in page and "&lt;img src=x onerror=&quot;" in page

  def test_prod_error_has_no_traceback(prod):
      r = prod.get("/report")
      assert r.status_code == 500 and "Traceback" not in r.text
      assert r.json()["detail"] == "Internal error." and len(r.json()["error_id"]) == 12

  def test_prod_hides_api_docs(prod):
      assert prod.get("/docs").status_code == 404 and prod.get("/openapi.json").status_code == 404

  def test_prod_refuses_the_default_secret(monkeypatch):
      with pytest.raises(RuntimeError):
          load(monkeypatch, "prod", key="dev-only-secret")

  def test_dev_shows_traceback(monkeypatch):           # fine on your laptop, never in prod
      client = TestClient(load(monkeypatch, "dev").app, raise_server_exceptions=False)
      assert "Traceback" in client.get("/report").text

  # See it in a browser (optional):  uvicorn review_app:app --port 8767
  # Add the payload:  curl -X POST --data-urlencode 'text=<img src=x onerror="document.title='"'"'pwned'"'"'">' http://127.0.0.1:8767/reviews
  # Open /unsafe/reviews: the tab title changes to "pwned". Open /reviews: the title stays "Reviews"
  # and the payload is shown as text.
guided_exercise: >
  Put the four files in one folder and run `python try_it.py`, then `APP_ENV=dev python misconfig.py`,
  `APP_ENV=prod APP_SECRET_KEY=x python misconfig.py` and `APP_ENV=prod python misconfig.py`, and compare the
  outputs. Run `pytest -q` (6 passed). Now remove `html.escape(...)` from `reviews_page`, leaving `{t}`, and
  run `pytest -q`: `test_reviews_are_html_encoded` fails. Put it back, then change `debug=ENV == "dev",` to
  `debug=True,` and run again: `test_prod_error_has_no_traceback` fails, because Starlette's debug mode
  answers errors with the traceback even though you wrote a handler. Put it back.
independent_exercise: >
  Add a `GET /search` HTML page that echoes the search term inside an attribute,
  `<input name="q" value="...">`. Show with a test that a term containing `"` and `>` cannot close the
  attribute once you use `html.escape(term, quote=True)`, and explain why encoding must match the place the
  text lands (HTML body, attribute, URL or JavaScript). Then rewrite the review page with Jinja2 templates
  (auto-escaping on) and keep all tests passing.
quiz:
  - id: q.secowasp.5
    stem: Where should HTML encoding happen to stop stored XSS?
    options: ["Only when the review is saved", "When the text is written into the HTML response, for the context it lands in", "In the browser, after the page loads", "Nowhere, a CSP is enough"]
    answer: 1
    explanation: The same data may go to HTML, JSON or a CSV; each output needs its own encoding. Encoding on output also covers data that arrived through other paths.
  - id: q.secowasp.6
    stem: "What does `html.escape('<b onclick=\"x\">')` return?"
    options: ["`<b onclick=\"x\">`", "`&lt;b onclick=&quot;x&quot;&gt;`", "`b onclick x`", "An empty string"]
    answer: 1
    explanation: "With the default `quote=True`, `<`, `>`, `&`, `\"` and `'` become entities, so the browser displays the characters instead of parsing them."
  - id: q.secowasp.7
    stem: A production API answers a crash with a full Python traceback. Why is that a security problem?
    options: ["It is not, it helps users", "It shows file paths, code, library versions and sometimes data or secrets that help an attacker plan the next step", "Tracebacks are too large for HTTP", "It slows the server down"]
    answer: 1
    explanation: Log the details on the server with an error id, and give the client only the id and a generic message.
assignment: >
  Search your bookmarks API for any HTML built with f-strings and switch it to escaped output or Jinja2
  templates. Add a production settings check that refuses to start with a default secret or with debug on,
  and an exception handler that returns an error id. Test all three.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Cross-site scripting

XSS is injection into HTML. If user text is pasted into a page, a `<script>` tag or an `onerror` attribute in
it becomes code that runs on your origin, with the victim's cookies and permissions. Stored XSS is saved and
shown to everyone; reflected XSS comes back from a link the victim clicked. The fix is output encoding:
`html.escape` turns the markup characters into entities. Template engines such as Jinja2 do this
automatically when auto-escaping is on, and the CSP from the previous stage is a second layer.

## Misconfiguration

Secure code can still be deployed insecurely. Typical findings: debug mode on, verbose errors, sample or admin
pages left reachable, default keys and passwords, missing security headers and over-wide CORS. Make the safe
setting the default, read the environment from configuration, and make the app refuse to start when a
production setting is unsafe, so a mistake fails loudly at deploy time.

## Errors without leaks

Catch unexpected exceptions in one handler. Log the full details on the server with a short random error id,
and return only the id and a generic message. A user can report the id, and you can find the exact log line,
without the client ever seeing your code.
