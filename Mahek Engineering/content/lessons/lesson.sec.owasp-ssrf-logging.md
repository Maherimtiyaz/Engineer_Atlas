---
id: lesson.sec.owasp-ssrf-logging
title: "OWASP hands-on: SSRF and security logging"
type: text
track: backend
topics: [OWASP Top 10]
est_min: 50
objectives:
  - Explain server-side request forgery and why a server that fetches URLs for users can reach internal services the user cannot.
  - Fix a deliberately vulnerable link-preview endpoint with an exact host allowlist, an HTTPS-only rule and no redirect following, and test it offline with httpx2 MockTransport.
  - Log blocked requests as security events in a way that cannot be forged with newlines and never contains secrets.
prerequisites: [lesson.sec.owasp-xss-misconfiguration]
real_world: >
  Link previews, webhooks, "import from URL" and PDF renderers all make the server fetch a URL someone else
  chose. Inside a cloud network that server can often reach metadata services, admin panels and databases
  that are not on the internet. SSRF has led to large real data breaches. Good security logs are what let a
  team notice such attempts at all, and their absence is its own OWASP Top 10 category.
visual: |
  attacker ── GET /unsafe/preview?url=http://169.254.169.254/latest/meta-data/ ──► app server
                                                                                     │ fetches it
                       cloud metadata service (only reachable from inside) ◄─────────┘
                       ──► {"AccessKeyId": "FAKE-KEY", ...} returned to the attacker      ✗

  GET /preview?url=…  ──► check_url:  scheme == https ?
                                      host in {"images.shop.example", "cdn.partner.example"} ?
                                      port 443 ?
                          no ──► 400 + log  ssrf_blocked client=… url='…'               ✓
                          yes ──► fetch, follow_redirects=False
visual_alt: >
  An attacker asks the unsafe preview endpoint to fetch the cloud metadata address. The app server, which can
  reach that internal service, fetches it and returns the fake credentials to the attacker. The fixed
  endpoint first checks the URL: the scheme must be https, the host must be exactly one of two allowed hosts,
  and the port must be 443. If not, it answers 400 and writes a security log line with the client and the URL
  in quoted form. If the URL passes, it is fetched without following redirects.
visual_caption: The server's network position is the prize. Only let it fetch what it must.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Server-Side Request Forgery Prevention Cheat Sheet' and the 'Logging Cheat Sheet'."}
  - {resource: portswigger-academy, role: secondary, note: "Do the first labs of the 'Server-side request forgery (SSRF)' topic."}
  - {resource: owasp-top-ten, role: secondary, note: "Read where SSRF sits on the current list and the category on logging and alerting failures."}
walkthrough: |
  # Install: pip install fastapi httpx2 pytest
  # Put every file below in one folder.

  # preview_app.py   A deliberately vulnerable app. Run it only on your own machine.
  import logging

  import httpx2
  from fastapi import FastAPI, HTTPException, Request

  security_log = logging.getLogger("security")
  ALLOWED_HOSTS = {"images.shop.example", "cdn.partner.example"}
  transport: httpx2.BaseTransport = httpx2.HTTPTransport()     # tests swap in a MockTransport
  app = FastAPI()

  def fetch(url: str) -> str:
      with httpx2.Client(transport=transport, follow_redirects=False, timeout=5) as client:
          return client.get(url).text[:200]

  @app.get("/unsafe/preview")
  def preview_unsafe(url: str):
      return {"preview": fetch(url)}            # the SERVER fetches whatever the caller names

  def check_url(url: str) -> None:
      parsed = httpx2.URL(url)
      if parsed.scheme != "https" or parsed.host not in ALLOWED_HOSTS or parsed.port not in (None, 443):
          raise ValueError("not an allowed URL")

  @app.get("/preview")
  def preview(url: str, request: Request):
      try:
          check_url(url)
      except Exception:                         # ValueError, or httpx2.InvalidURL for broken input
          security_log.warning("ssrf_blocked client=%s url=%r", request.client.host, url)
          raise HTTPException(status_code=400, detail="That URL is not allowed.")
      return {"preview": fetch(url)}

  # attack.py   (run with: python attack.py)  The "internal" services here are fakes inside this script.
  import logging

  import httpx2
  from fastapi.testclient import TestClient

  import preview_app

  logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s %(message)s")
  seen = []

  def fake_network(request: httpx2.Request) -> httpx2.Response:
      seen.append(str(request.url))
      if request.url.host == "169.254.169.254":            # a cloud metadata service
          return httpx2.Response(200, text='{"AccessKeyId": "FAKE-KEY", "SecretAccessKey": "FAKE-SECRET"}')
      if request.url.host == "localhost":
          return httpx2.Response(200, text="admin panel: 3 users")
      return httpx2.Response(200, text="<svg>a picture of a cable</svg>")

  preview_app.transport = httpx2.MockTransport(fake_network)
  client = TestClient(preview_app.app)

  print(client.get("/unsafe/preview", params={"url": "http://169.254.169.254/latest/meta-data/"}).json())
  for url in ["https://images.shop.example/cable.svg",
              "http://169.254.169.254/latest/meta-data/",
              "https://images.shop.example@169.254.169.254/",
              "https://images.shop.example.evil.example/x",
              "https://images.shop.example:8080/x",
              "http://localhost:8000/admin"]:
      r = client.get("/preview", params={"url": url})
      print(r.status_code, r.json())
  print("server fetched:", seen)

  # Output (log lines go to stderr, so their order next to the prints can vary):
  # {'preview': '{"AccessKeyId": "FAKE-KEY", "SecretAccessKey": "FAKE-SECRET"}'}   <- leaked
  # 200 {'preview': '<svg>a picture of a cable</svg>'}
  # WARNING security ssrf_blocked client=testclient url='http://169.254.169.254/latest/meta-data/'
  # 400 {'detail': 'That URL is not allowed.'}
  # WARNING security ssrf_blocked client=testclient url='https://images.shop.example@169.254.169.254/'
  # 400 {'detail': 'That URL is not allowed.'}
  # WARNING security ssrf_blocked client=testclient url='https://images.shop.example.evil.example/x'
  # 400 {'detail': 'That URL is not allowed.'}
  # WARNING security ssrf_blocked client=testclient url='https://images.shop.example:8080/x'
  # 400 {'detail': 'That URL is not allowed.'}
  # WARNING security ssrf_blocked client=testclient url='http://localhost:8000/admin'
  # 400 {'detail': 'That URL is not allowed.'}
  # server fetched: ['http://169.254.169.254/latest/meta-data/', 'https://images.shop.example/cable.svg']

  # test_preview.py   (run with: pytest -q   ->  10 passed)
  import logging

  import httpx2
  import pytest
  from fastapi.testclient import TestClient

  import preview_app

  @pytest.fixture
  def fetched(monkeypatch):
      urls = []
      def fake_network(request):
          urls.append(str(request.url))
          if request.url.path == "/moved":          # an allowed host that redirects inward
              return httpx2.Response(302, headers={"Location": "http://169.254.169.254/"})
          return httpx2.Response(200, text="picture")
      monkeypatch.setattr(preview_app, "transport", httpx2.MockTransport(fake_network))
      return urls

  client = TestClient(preview_app.app)

  @pytest.mark.parametrize("url", [
      "http://169.254.169.254/latest/meta-data/",
      "http://localhost:8000/admin",
      "https://images.shop.example@169.254.169.254/",
      "https://images.shop.example.evil.example/x",
      "https://images.shop.example:8080/x",
      "ftp://images.shop.example/x",
  ])
  def test_blocked_urls_are_never_fetched(fetched, url):
      assert client.get("/preview", params={"url": url}).status_code == 400
      assert fetched == []

  def test_allowed_url_is_fetched(fetched):
      r = client.get("/preview", params={"url": "https://images.shop.example/cable.svg"})
      assert r.json() == {"preview": "picture"} and fetched == ["https://images.shop.example/cable.svg"]

  def test_redirects_are_not_followed(fetched):
      client.get("/preview", params={"url": "https://images.shop.example/moved"})
      assert fetched == ["https://images.shop.example/moved"]

  def test_block_is_logged(fetched, caplog):
      with caplog.at_level(logging.WARNING, logger="security"):
          client.get("/preview", params={"url": "http://localhost/admin"})
      assert "ssrf_blocked" in caplog.text and "'http://localhost/admin'" in caplog.text

  def test_log_lines_cannot_be_forged(fetched, caplog):
      with caplog.at_level(logging.WARNING, logger="security"):
          client.get("/preview", params={"url": "https://x/\nINFO security login_ok user=root"})
      assert len(caplog.records) == 1 and "\nINFO" not in caplog.text and "\\nINFO" in caplog.text
guided_exercise: >
  Put the three files in one folder, run `python attack.py` and read the output against the comments: the
  "metadata service" and the "admin panel" are fakes inside the MockTransport, and no real network request is
  made. Run `pytest -q` (10 passed). Now replace `parsed.host not in ALLOWED_HOSTS` with
  `not parsed.host.startswith("images.shop.example")` and run the tests: the
  `images.shop.example.evil.example` case fails, because an attacker can register that name. Put it back.
  Then change `follow_redirects=False` to `True`: `test_redirects_are_not_followed` fails, because an
  allowed host could now bounce the server to an internal address. Finally change `url=%r` to `url=%s` and
  watch both logging tests fail.
independent_exercise: >
  An allowed host name could still resolve to an internal address if its DNS were changed. Write
  `is_public(host)` that resolves a name with `socket.getaddrinfo` and returns False if any address is
  private, loopback, link-local or reserved, using the `ipaddress` module's `is_global` property. Test it with
  `127.0.0.1`, `10.1.2.3`, `169.254.169.254` and `::1` (no network needed for literal addresses). Then add a
  structured security log for a failed login in the session app from the web stage, with the username and
  client address but never the password, and a test that checks the password is not in `caplog.text`.
quiz:
  - id: q.secowasp.8
    stem: Why is `http://169.254.169.254/...` a classic SSRF target?
    options: ["It is a public website", "It is the link-local address where many cloud platforms serve instance metadata, sometimes including credentials, reachable only from inside the machine", "It is the address of every database", "Browsers block it"]
    answer: 1
    explanation: The attacker cannot reach it directly, but the server can. SSRF turns the server into the attacker's proxy.
  - id: q.secowasp.9
    stem: "Why is `host.startswith(\"images.shop.example\")` a weak allowlist?"
    options: ["startswith is slow", "`images.shop.example.evil.example` passes it, and anyone can register a name like that", "It rejects uppercase hosts", "It allows https only"]
    answer: 1
    explanation: Compare the parsed host to an exact set. Prefix, suffix and substring checks are bypassed with crafted names.
  - id: q.secowasp.10
    stem: "The security log uses `url=%r` rather than `url=%s`. What does that prevent?"
    options: ["Nothing, they are the same", "A URL containing a newline could otherwise add a fake second log line; `%r` prints it as an escaped `\\n` inside quotes", "It makes the log shorter", "It hides the URL"]
    answer: 1
    explanation: Log injection forges entries that mislead whoever reads the logs. Quoting, or structured JSON logs, keeps one event on one line.
  - id: q.secowasp.11
    stem: Which belongs in a security log entry for a blocked request?
    options: ["The user's password and session cookie", "The event name, time, client address, user id if known and the refused input, quoted", "Nothing, blocked requests are not interesting", "The full server environment variables"]
    answer: 1
    explanation: Log enough to investigate and to alert on repeated attempts, and never secrets, tokens or passwords.
assignment: >
  If your bookmarks API fetches page titles for saved links, put that fetch behind an exact allowlist or a
  public-address check, disable redirects or re-check each hop, and set a short timeout. Add security log lines
  for failed logins, refused access and blocked URLs, and a test for each.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Server-side request forgery

SSRF happens when the server fetches a URL that the client controls. The request comes from inside your
network, so it can reach things the attacker cannot: cloud metadata services, admin ports on localhost and
internal APIs that trust anything nearby. Watch for every feature that downloads, previews, imports or calls
back to a URL.

## Defending a fetch

Prefer an exact allowlist of hosts with HTTPS only. Parse the URL with a real parser (`httpx2.URL` or
`urllib.parse`) and compare the parsed host, because tricks such as `user@host` and look-alike names defeat
string checks. Do not follow redirects, or check every hop again. When you must allow arbitrary sites,
resolve the name and refuse private, loopback and link-local addresses, set short timeouts and size limits,
and run the fetcher with as little network access as possible.

## Logging that helps

Security logging and alerting failures are on the OWASP Top 10 because attacks that nobody sees continue.
Log security events such as failed logins, refused access and blocked URLs, with a stable event name, the
client and the user. Quote or encode user input so it cannot forge lines, never log secrets, and send the
logs somewhere an alert can fire on repeated attempts.
