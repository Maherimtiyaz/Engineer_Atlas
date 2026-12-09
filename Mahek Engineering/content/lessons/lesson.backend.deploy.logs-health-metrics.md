---
id: lesson.backend.deploy.logs-health-metrics
title: Structured logs, request ids, health checks and metrics
type: text
track: devops
topics: [Logging, Monitoring]
est_min: 60
objectives:
  - Write one JSON log line per event with the standard `logging` module, so log tools can search by field.
  - Give every request an id, return it in the `X-Request-ID` header and attach it to every log line of that request.
  - Separate liveness (`/health`) from readiness (`/ready`, which checks the database) and return 503 when not ready.
  - Expose request counts and durations at `/metrics` with `prometheus_client`, labelled by route template.
prerequisites: [lesson.backend.deploy.containerise-fastapi, lesson.backend.data.sqlalchemy-in-fastapi]
real_world: >
  When a user reports "my request failed at 10:42", the request id in the error response leads straight to
  every log line of that request. Readiness checks keep a load balancer from sending traffic to an instance
  whose database is unreachable, and request-rate and latency metrics are what dashboards and alerts are
  built on.
visual: |
  request ──► middleware: request_id = X-Request-ID header or a new uuid
                 │
                 ├──► endpoint ── log.info(...) ──► {"message": "note read", "request_id": "abc123", ...}
                 │
                 ├──► response + header X-Request-ID: abc123
                 ├──► metrics: http_requests_total{path="/notes/{note_id}", status="200"} += 1
                 └──► log: {"message": "request finished", "request_id": "abc123", "status": 200, "ms": 4.9}

  /health  ── process alive?           ──► 200                  (liveness: restart me if this fails)
  /ready   ── database answers SELECT 1? ──► 200, or 503 if not (readiness: send me traffic?)
  /metrics ── Prometheus text format   ──► scraped every few seconds by a monitoring system
visual_alt: >
  A request enters a middleware that takes the request id from the X-Request-ID header or creates a new
  uuid. The endpoint logs a JSON line that includes that request id. The response carries the id back in the
  X-Request-ID header, a request counter labelled with the route template and status is incremented, and a
  final JSON log line records the status and duration. Below, three endpoints: /health answers 200 while the
  process is alive, /ready answers 200 only if the database answers SELECT 1 and 503 otherwise, and /metrics
  returns Prometheus text that a monitoring system scrapes.
visual_caption: Logs say what happened to one request; metrics say how the service is doing overall.
references:
  - {resource: prometheus-overview, role: primary, note: "Read the overview for what metrics, labels and scraping are."}
  - {resource: fastapi-tutorial, role: secondary, note: "Read 'Middleware'."}
walkthrough: |
  # pip install fastapi uvicorn sqlalchemy "psycopg[binary]" prometheus-client pytest httpx2

  # app/logs.py
  import json
  import logging
  from contextvars import ContextVar

  # Holds the id of the request being handled, separately for each request.
  request_id_var: ContextVar[str] = ContextVar("request_id", default="-")


  class JsonFormatter(logging.Formatter):
      def format(self, record: logging.LogRecord) -> str:
          entry = {
              "time": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
              "level": record.levelname,
              "logger": record.name,
              "message": record.getMessage(),
              "request_id": request_id_var.get(),
          }
          entry.update(getattr(record, "fields", {}))  # extra={"fields": {...}}
          if record.exc_info:
              entry["error"] = self.formatException(record.exc_info)
          return json.dumps(entry)


  def setup_logging(level: str = "INFO") -> None:
      handler = logging.StreamHandler()  # stderr: the platform collects it
      handler.setFormatter(JsonFormatter())
      root = logging.getLogger()
      root.handlers = [handler]
      root.setLevel(level)

  # app/main.py
  import logging
  import os
  import time
  import uuid

  from fastapi import Depends, FastAPI, Request, Response
  from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
  from sqlalchemy import create_engine, text

  from app.logs import request_id_var, setup_logging

  setup_logging(os.environ.get("LOG_LEVEL", "INFO"))
  log = logging.getLogger("app")
  engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)

  REQUESTS = Counter(
      "http_requests_total", "Requests handled", ["method", "path", "status"]
  )
  LATENCY = Histogram("http_request_duration_seconds", "Request time", ["method", "path"])

  app = FastAPI()


  @app.middleware("http")
  async def observe(request: Request, call_next):
      rid = request.headers.get("X-Request-ID") or uuid.uuid4().hex
      token = request_id_var.set(rid)
      start = time.perf_counter()
      status = 500  # stays 500 if the endpoint raises
      try:
          response = await call_next(request)
          status = response.status_code
          response.headers["X-Request-ID"] = rid
          return response
      finally:
          seconds = time.perf_counter() - start
          route = request.scope.get("route")
          # The route template ("/notes/{note_id}"), not the raw URL ("/notes/7").
          path = route.path if route else "unmatched"
          REQUESTS.labels(request.method, path, str(status)).inc()
          LATENCY.labels(request.method, path).observe(seconds)
          fields = {
              "method": request.method,
              "path": path,
              "status": status,
              "ms": round(seconds * 1000, 1),
          }
          log.info("request finished", extra={"fields": fields})
          request_id_var.reset(token)


  def db_is_up() -> bool:
      try:
          with engine.connect() as conn:
              conn.execute(text("SELECT 1"))
          return True
      except Exception:
          log.warning("database check failed", exc_info=True)
          return False


  @app.get("/health")  # liveness: the process is running and can answer
  def health() -> dict[str, str]:
      return {"status": "ok"}


  @app.get("/ready")  # readiness: it can do real work right now
  def ready(response: Response, db_up: bool = Depends(db_is_up)) -> dict[str, str]:
      if not db_up:
          response.status_code = 503
          return {"status": "unavailable", "database": "down"}
      return {"status": "ok", "database": "up"}


  @app.get("/metrics")
  def metrics() -> Response:
      return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


  @app.get("/notes/{note_id}")
  def read_note(note_id: int) -> dict[str, int | str]:
      log.info("note read", extra={"fields": {"note_id": note_id}})
      return {"id": note_id, "body": "TCP is reliable."}

  # Run it (our middleware logs each request, so turn off uvicorn's access log):
  $ export DATABASE_URL=postgresql+psycopg://lab:lab@localhost:5432/lab_deploy
  $ uvicorn app.main:app --port 8001 --no-access-log
  $ curl -s -i localhost:8001/notes/7 -H "X-Request-ID: abc123"
  HTTP/1.1 200 OK
  x-request-id: abc123
  ...
  {"id":7,"body":"TCP is reliable."}

  # The server's output (one JSON object per line; your times will differ):
  {"time": "2026-12-09T11:12:11", "level": "INFO", "logger": "app", "message": "note read", "request_id": "abc123", "note_id": 7}
  {"time": "2026-12-09T11:12:11", "level": "INFO", "logger": "app", "message": "request finished", "request_id": "abc123", "method": "GET", "path": "/notes/{note_id}", "status": 200, "ms": 4.9}

  $ curl -s localhost:8001/metrics | grep ^http_requests_total
  http_requests_total{method="GET",path="/notes/{note_id}",status="200"} 1.0

  # Restart with a database that is not there (port 5999): alive, but not ready.
  $ curl -s -o /dev/null -w "%{http_code}\n" localhost:8001/health
  200
  $ curl -s localhost:8001/ready
  {"status":"unavailable","database":"down"}        (status 503)

  # tests/test_observe.py   (tests/conftest.py sets a DATABASE_URL, as in the CI lesson)
  from fastapi.testclient import TestClient

  from app.main import app, db_is_up

  client = TestClient(app)


  def test_request_id_is_echoed_or_created():
      r = client.get("/health", headers={"X-Request-ID": "abc"})
      assert r.headers["X-Request-ID"] == "abc"
      assert len(client.get("/health").headers["X-Request-ID"]) == 32


  def test_ready_is_503_when_the_database_is_down():
      app.dependency_overrides[db_is_up] = lambda: False
      try:
          r = client.get("/ready")
      finally:
          app.dependency_overrides.clear()
      assert r.status_code == 503 and r.json()["database"] == "down"


  def test_metrics_count_requests_by_route():
      client.get("/notes/41")
      assert 'path="/notes/{note_id}"' in client.get("/metrics").text
guided_exercise: >
  Build the app and the tests, and run `pytest -q` (all pass). Start uvicorn against your local PostgreSQL,
  call `/notes/7` with and without an `X-Request-ID` header, and match each response header to the
  `request_id` in the server's log lines. Then restart with a wrong port in `DATABASE_URL`: `/health` still
  answers 200, `/ready` answers 503, and a WARNING line with an `error` field appears. Finally change the
  middleware to use `path = request.url.path` and run the tests: `test_metrics_count_requests_by_route`
  fails, because the label is now `/notes/41`. Put the route template back.
independent_exercise: >
  Add an endpoint that raises an exception on purpose. Check that the log shows a "request finished" line
  with status 500 and the request id, and that `/metrics` counts it under status "500". Then add a
  `LOG_LEVEL=WARNING` run and confirm the INFO lines disappear while the WARNING from `/ready` remains.
quiz:
  - id: q.deploy.8
    stem: 'Why log JSON lines such as `{"message": "note read", "request_id": "abc123", "note_id": 7}` instead of plain sentences?'
    options: ["Log tools can filter and group by field, for example every line with request_id abc123 or every status 500", "JSON lines are shorter", "Python can only write JSON to stderr", "Plain text logs are not allowed in containers"]
    answer: 0
    explanation: Structured fields turn logs into data you can search. A sentence must be parsed with fragile patterns first.
  - id: q.deploy.9
    stem: "The database is down. What should `/health` (liveness) and `/ready` (readiness) return?"
    options: ["Both 503", "/health 503 and /ready 200", "/health 200, because the process is fine and restarting it will not fix the database; /ready 503, so traffic goes elsewhere", "Both 200, so nobody is alerted"]
    answer: 2
    explanation: A failed liveness check means "restart me"; a failed readiness check means "do not send me requests yet". Mixing them up causes needless restarts.
  - id: q.deploy.10
    stem: Why does the middleware label metrics with the route template (`/notes/{note_id}`) and not the URL (`/notes/7`)?
    options: ["Prometheus rejects numbers in labels", "The URL is not available in middleware", "It makes requests faster", "Every distinct label value creates a new time series; raw URLs would create one per note id and grow without limit"]
    answer: 3
    explanation: Keep label values to a small, fixed set such as routes, methods and status codes. Ids belong in logs, not in metric labels.
assignment: >
  Add observability to your bookmarks API: JSON logs with a request id on every line, the `X-Request-ID`
  response header, `/health` and a `/ready` that checks the database, and `/metrics` with a request counter
  and a latency histogram labelled by route. Include tests for the request id, the 503 readiness case and
  the metrics label.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Logs you can search

In a container, write logs to stdout or stderr and let the platform collect them. Format each event as one
JSON object with fixed fields (time, level, logger, message) plus event fields such as `note_id` or
`status`. Use the standard `logging` module and a custom `Formatter`; pass extra fields with `extra=`. Log
exceptions with `exc_info=True` so the traceback travels with the line. Never log passwords, tokens or full
request bodies.

## One id per request

A middleware runs around every request. It reuses the caller's `X-Request-ID` (so ids can follow a request
across services) or creates one, stores it in a `ContextVar` so every log line of that request picks it up,
and sends it back in the response header. When a user reports an error, that id finds all the related lines.

## Health, readiness and metrics

`/health` answers "is the process alive?" and must stay cheap. `/ready` answers "can I serve real
requests?", so it checks dependencies such as the database and returns 503 when they fail. `/metrics`
exposes counters (requests by route and status) and histograms (request durations) in the Prometheus text
format; a monitoring system scrapes it and draws the dashboards and alerts. Label by route template, method
and status, never by ids.
