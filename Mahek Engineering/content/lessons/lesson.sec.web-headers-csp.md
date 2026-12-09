---
id: lesson.sec.web-headers-csp
title: Security headers and Content Security Policy
type: text
track: backend
topics: [Web security]
est_min: 45
objectives:
  - Explain what Content-Security-Policy, X-Content-Type-Options, Referrer-Policy, Strict-Transport-Security and frame-ancestors each protect against.
  - Add the headers to every FastAPI response, including error responses, with one middleware.
  - Write a nonce-based CSP that lets your own inline script run while an injected one is blocked, and test the headers with pytest.
prerequisites: [lesson.sec.web-cors-csrf]
real_world: >
  Response headers are cheap, server-wide defences. A good Content Security Policy turns many cross-site
  scripting bugs from "attacker runs code in your users' browsers" into "nothing happens", and the other
  headers stop clickjacking, content sniffing and leaking full URLs to other sites. Security reviews and
  scanners check for them first, and they are easy to lose in a refactor unless a test checks them.
visual: |
  every response ── middleware adds ──►
    Content-Security-Policy:  default-src 'self'; script-src 'self' 'nonce-R4nd0m';
                              object-src 'none'; base-uri 'none'; frame-ancestors 'none'
    X-Content-Type-Options:   nosniff
    Referrer-Policy:          strict-origin-when-cross-origin
    Strict-Transport-Security: max-age=31536000; includeSubDomains

  in the page:  <script nonce="R4nd0m">…</script>   ✓ runs (nonce matches this response)
                <script>…injected…</script>          ✗ blocked by the browser
visual_alt: >
  A middleware adds four headers to every response: a Content-Security-Policy that allows scripts only from
  the site itself or carrying this response's random nonce, and allows no plugins, no base tag changes and
  no framing; X-Content-Type-Options nosniff; Referrer-Policy strict-origin-when-cross-origin; and
  Strict-Transport-Security for one year. In the page, a script tag carrying the matching nonce runs, while
  an injected script tag without it is blocked by the browser.
visual_caption: Headers tell the browser what the page is allowed to do. The nonce marks the scripts you wrote.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Content Security Policy Cheat Sheet' and the cheat sheet on HTTP security response headers."}
  - {resource: portswigger-academy, role: secondary, note: "Read the 'Clickjacking' topic and the Content Security Policy pages inside 'Cross-site scripting'."}
  - {resource: fastapi-tutorial, role: secondary, note: "Read the 'Middleware' page."}
walkthrough: |
  # Install: pip install fastapi uvicorn httpx2 pytest
  # Put every file below in one folder.

  # headers_app.py
  import secrets

  from fastapi import FastAPI, Request
  from fastapi.responses import HTMLResponse

  app = FastAPI()

  @app.middleware("http")
  async def security_headers(request: Request, call_next):
      request.state.nonce = secrets.token_urlsafe(16)     # new for every response
      response = await call_next(request)
      response.headers["Content-Security-Policy"] = (
          "default-src 'self'; "
          f"script-src 'self' 'nonce-{request.state.nonce}'; "
          "object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
      )
      response.headers["X-Content-Type-Options"] = "nosniff"
      response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
      response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
      return response

  @app.get("/", response_class=HTMLResponse)
  def home(request: Request):
      nonce = request.state.nonce
      return f"""<!doctype html><title>demo</title>
  <p id="a">nonce script did not run</p>
  <p id="b">injected script did not run</p>
  <script nonce="{nonce}">document.getElementById("a").textContent = "nonce script ran";</script>
  <script>document.getElementById("b").textContent = "injected script ran";</script>"""

  # try_it.py   (run with: python try_it.py)
  from fastapi.testclient import TestClient
  from headers_app import app

  client = TestClient(app)
  for path in ["/", "/no-such-page"]:
      r = client.get(path)
      print(path, r.status_code, r.headers["x-content-type-options"], r.headers["referrer-policy"])
  print(client.get("/").headers["content-security-policy"])
  print(client.get("/").headers["content-security-policy"])

  # Output (your nonces differ):
  # / 200 nosniff strict-origin-when-cross-origin
  # /no-such-page 404 nosniff strict-origin-when-cross-origin    <- errors get the headers too
  # default-src 'self'; script-src 'self' 'nonce-csJc2wZqcmcRVQ7qJCRxnQ'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
  # default-src 'self'; script-src 'self' 'nonce-SJujWNcUEG3pW1wiN3vLrQ'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'

  # test_headers.py   (run with: pytest -q   ->  4 passed)
  import re

  import pytest
  from fastapi.testclient import TestClient

  from headers_app import app

  client = TestClient(app)

  @pytest.mark.parametrize("path", ["/", "/no-such-page"])
  def test_every_response_has_the_headers(path):
      h = client.get(path).headers
      assert h["x-content-type-options"] == "nosniff"
      assert "frame-ancestors 'none'" in h["content-security-policy"]
      assert h["strict-transport-security"].startswith("max-age=")

  def test_csp_never_allows_inline_script_wholesale():
      csp = client.get("/").headers["content-security-policy"]
      assert "'unsafe-inline'" not in csp and "*" not in csp

  def test_nonce_in_page_matches_header_and_changes():
      r1, r2 = client.get("/"), client.get("/")
      nonce = re.search(r"'nonce-([^']+)'", r1.headers["content-security-policy"]).group(1)
      assert f'nonce="{nonce}"' in r1.text
      assert nonce not in r2.headers["content-security-policy"]

  # See it in a real browser (optional). Start the app:  uvicorn headers_app:app --port 8765
  # Then, with Chrome or Chromium installed (add --no-sandbox only if you run as root):
  #   google-chrome --headless=new --dump-dom http://127.0.0.1:8765/
  # The dumped page shows:
  #   <p id="a">nonce script ran</p>
  #   <p id="b">injected script did not run</p>
  # Without the Content-Security-Policy line both scripts run.
guided_exercise: >
  Put the three files in one folder, run `python try_it.py` and `pytest -q` (4 passed). Start the app with
  `uvicorn headers_app:app --port 8765`, open http://127.0.0.1:8765/ in a browser and open the developer
  console: the page says "nonce script ran" and "injected script did not run", and the console reports that
  executing an inline script violated the Content Security Policy and was blocked. Now add `'unsafe-inline'` after `'self'` in the `script-src` part
  and run `pytest -q`: `test_csp_never_allows_inline_script_wholesale` fails. Remove it again.
independent_exercise: >
  Add a `GET /widget` page meant to be embedded by one partner site, https://partner.example, and nobody
  else. Give that route `frame-ancestors https://partner.example` while every other route keeps
  `frame-ancestors 'none'`, and test both. Then add a `Content-Security-Policy-Report-Only` header with a
  stricter policy you are considering, and explain in two sentences why report-only mode is a safe way to try
  a new policy on a live site.
quiz:
  - id: q.secweb.9
    stem: A page has an XSS bug, and its CSP is `script-src 'self' 'nonce-abc123'` where the nonce changes for every response. The attacker injects `<script>steal()</script>`. What happens in a current browser?
    options: ["It runs, CSP only covers external files", "The browser blocks it, because it has no matching nonce and is not loaded from the site's own origin", "The server removes it", "It runs once and is then blocked"]
    answer: 1
    explanation: Inline scripts run only with the right nonce. The attacker cannot know the nonce of a future response. CSP is a second layer; the encoding fix in the next stage is still needed.
  - id: q.secweb.10
    stem: What does `frame-ancestors 'none'` protect against?
    options: ["SQL injection", "Clickjacking, where another site shows your page in an invisible frame and tricks the user into clicking it", "Slow page loads", "Cookie theft over HTTP"]
    answer: 1
    explanation: It forbids every other page from framing yours. The older X-Frame-Options DENY header does the same job.
  - id: q.secweb.11
    stem: Why use a new nonce for every response instead of one fixed value?
    options: ["Fixed values are not allowed by the CSP syntax", "A fixed nonce can be learned once and then used in every injected script, so it protects nothing", "It makes caching easier", "Browsers ignore repeated nonces"]
    answer: 1
    explanation: The nonce only proves a script came from the server if an attacker cannot predict it.
  - id: q.secweb.12
    stem: "What does `Strict-Transport-Security: max-age=31536000` tell a browser that received it over HTTPS?"
    options: ["Encrypt the cookies", "For the next year, always use HTTPS for this site, even if the user types http://", "Cache the page for a year", "Trust any certificate"]
    answer: 1
    explanation: HSTS removes the first plain-HTTP request that an attacker on the network could intercept. Browsers ignore it when it arrives over plain HTTP.
assignment: >
  Add the security-headers middleware to your bookmarks API (and its HTML pages, if it has any), with a
  test that checks the headers on a normal response and on a 404. If you serve inline scripts, switch them to
  a per-response nonce rather than adding 'unsafe-inline'.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Headers as defence in depth

Security headers do not fix bugs in your code; they limit what a bug can do in the browser.
`X-Content-Type-Options: nosniff` stops the browser guessing a file type, so an uploaded text file is not run
as a script. `Referrer-Policy: strict-origin-when-cross-origin` sends only your origin, not full URLs with
ids or tokens in them, to other sites. `Strict-Transport-Security` keeps the browser on HTTPS.
`frame-ancestors` in the CSP decides who may put your page in a frame.

## Content Security Policy

CSP is an allowlist of where scripts, styles, images and other content may come from. `default-src 'self'` is
the fallback for every type. Inline scripts are the usual XSS payload, so a strict policy blocks them unless
they carry a nonce: a random value made fresh for each response and written both in the header and in the
script tags you trust. Avoid `'unsafe-inline'` and wide wildcards, which switch the protection off. Roll a
new policy out with `Content-Security-Policy-Report-Only` first, which reports what it would block without
blocking it.

## Add them once, test them always

A middleware gives every response the same headers, including 404s and validation errors. Responses that
come from a crash may skip parts of your app, so also set headers at the reverse proxy if you have one.
Then pin them with a test: headers are easy to lose in a refactor, and nobody notices until a scanner or an
attacker does.
