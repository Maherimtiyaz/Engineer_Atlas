---
id: lesson.devops.log-aggregation
title: "Log aggregation: collect, search and protect logs from many services"
type: text
track: devops
topics: [Logging]
est_min: 45
objectives:
  - Describe the path of a log line from a container's stdout through a collector to a central store you can search.
  - Search collected logs by field (level, service, request id) and follow one request across two services.
  - Redact secrets in a `logging.Filter` before anything is written, and know where that filter can miss.
  - Choose log levels, retention and sampling so logs stay useful and affordable.
prerequisites: [lesson.backend.deploy.logs-health-metrics]
real_world: >
  A real system has many copies of several services, each writing its own logs on machines that come and go.
  When something fails, nobody can log in to each container and read files. A collector ships every line to
  one store, and you search there - for example every ERROR in the last hour, or every line with one request
  id, across the API and the background worker. A token that reaches that store is readable by everyone with
  log access, for as long as the logs are kept.
visual: |
  api   container ─stdout─┐
  api   container ─stdout─┼─► collector on each machine ─► central log store ─► search:
  worker container ─stdout┘   adds service, host, time     (indexed, kept 14 days)  level=ERROR
                                                                                     request_id=r3
  inside each app, before writing:  Redact filter  "Bearer eyJ…"  ──►  "Bearer [REDACTED]"
visual_alt: >
  Two API containers and one worker container write logs to stdout. A collector on each machine reads them,
  adds the service name, host and time, and sends them to a central log store that indexes them and keeps
  them for 14 days. From there you search by fields such as level equals ERROR or request_id equals r3.
  Inside each app, a redaction filter replaces a bearer token with the text REDACTED before the line is
  written.
visual_caption: Write structured lines to stdout, let a collector ship them, and redact secrets before they leave the process.
references:
  - {resource: python-tutorial, role: primary, note: "The second part of the standard library tour introduces the logging module."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "Search the cheat sheets for logging, for what to log and what never to log."}
walkthrough: |
  # ship_and_query.py: two services write JSON log lines; a tiny "aggregator" collects and queries them.
  import json
  import logging
  import re
  from collections import Counter
  from pathlib import Path

  SECRET = re.compile(r"(Bearer\s+|password=|api_key=)\S+")


  class Redact(logging.Filter):
      """Masks secrets before the line is written. Runs on every record."""
      def filter(self, record: logging.LogRecord) -> bool:
          record.msg = SECRET.sub(r"\1[REDACTED]", str(record.msg))
          return True                                   # keep the record


  class JsonLines(logging.Formatter):
      def __init__(self, service: str):
          super().__init__()
          self.service = service

      def format(self, record: logging.LogRecord) -> str:
          entry = {"service": self.service, "level": record.levelname, "message": record.getMessage()}
          entry.update(getattr(record, "fields", {}))
          return json.dumps(entry)


  def make_logger(service: str, path: Path) -> logging.Logger:
      handler = logging.FileHandler(path, mode="w")     # in a container this would be stdout
      handler.setFormatter(JsonLines(service))
      handler.addFilter(Redact())
      log = logging.getLogger(service)
      log.handlers, log.propagate = [handler], False
      log.setLevel(logging.INFO)
      return log


  api = make_logger("api", Path("api.log"))
  worker = make_logger("worker", Path("worker.log"))

  api.info("request finished", extra={"fields": {"request_id": "r1", "path": "/notes", "status": 201}})
  worker.info("job done", extra={"fields": {"request_id": "r1", "job": "thumbnail"}})
  api.info("login with Bearer eyJhbGciOi.secret.token", extra={"fields": {"request_id": "r2"}})
  api.error("request failed", extra={"fields": {"request_id": "r3", "path": "/notes/{note_id}", "status": 500}})
  worker.error("job failed", extra={"fields": {"request_id": "r3", "job": "thumbnail", "error": "TimeoutError"}})
  api.info("request finished", extra={"fields": {"request_id": "r4", "path": "/notes", "status": 200}})
  logging.shutdown()

  # The aggregator: read every service's lines into one place (real tools tail files or container output).
  events = [json.loads(line) for f in ("api.log", "worker.log") for line in Path(f).read_text().splitlines()]


  def query(**where) -> list[dict]:                   # like a log search: field=value AND field=value
      return [e for e in events if all(e.get(k) == v for k, v in where.items())]


  print(len(events), "events collected")
  print("errors by service:", Counter(e["service"] for e in query(level="ERROR")))
  for e in query(request_id="r3"):                      # one request, followed across both services
      print("r3 ->", e["service"], e["message"], e.get("error", e.get("status")))
  print("redacted:", query(request_id="r2")[0]["message"])

  # $ python3 ship_and_query.py
  # 6 events collected
  # errors by service: Counter({'api': 1, 'worker': 1})
  # r3 -> api request failed 500
  # r3 -> worker job failed TimeoutError
  # redacted: login with Bearer [REDACTED]
  #
  # $ cat api.log     (one JSON object per line; a real formatter also adds the time, as in the earlier lesson)
  # {"service": "api", "level": "INFO", "message": "request finished", "request_id": "r1", "path": "/notes", "status": 201}
  # {"service": "api", "level": "INFO", "message": "login with Bearer [REDACTED]", "request_id": "r2"}
  # {"service": "api", "level": "ERROR", "message": "request failed", "request_id": "r3", "path": "/notes/{note_id}", "status": 500}
  # {"service": "api", "level": "INFO", "message": "request finished", "request_id": "r4", "path": "/notes", "status": 200}
guided_exercise: >
  Run the script and read `api.log` and `worker.log`. Then (1) add `worker.setLevel(logging.WARNING)` on the
  line after the worker logger is created and run again: the "job done" line disappears and the count of
  events drops to 5. (2) Write `query(status=500)` and `query(service="worker", job="thumbnail")` and check
  that each returns the one failing line you expect. (3) Try `api.info("auth header %s", "Bearer abc.def")`: the token is
  written in full, because the filter only looked at the message template, not the arguments.
independent_exercise: >
  Fix the leak from the guided exercise: make the filter redact the final message (from
  `record.getMessage()`) and also any field in `record.fields` whose name contains "token", "password" or
  "secret". Write three pytest tests that log a secret in the message, in an argument and in a field, and
  assert that the file never contains it.
quiz:
  - id: q.devmon.5
    stem: Where should an app running in a container write its logs?
    options: ["To a file inside the container that you copy out later", "Directly into the production database", "To stdout or stderr, so the platform's collector can ship them", "Nowhere; metrics replace logs"]
    answer: 2
    explanation: Containers are replaced often and their files disappear with them. The platform collects stdout and stderr from every container.
  - id: q.devmon.6
    stem: A request fails in the API and its background job fails in the worker. What lets you find both log lines quickly?
    options: ["The same request id stored as a field in both services' log lines", "Searching for the word error", "Matching timestamps by eye", "Reading the worker's logs first"]
    answer: 0
    explanation: Pass the request id along with the job, and log it as a field. One search then returns the whole story across services.
  - id: q.devmon.7
    stem: "A redaction filter rewrites `record.msg`. Which call can still leak a token?"
    options: ["`log.info(\"token is Bearer abc\")`", "`log.warning(\"Bearer abc\")`", "None; the filter catches all of them", "`log.info(\"auth header %s\", token)`"]
    answer: 3
    explanation: With %-style arguments the token is in `record.args`, not `record.msg`. Redact the final message from `getMessage()` instead.
  - id: q.devmon.8
    stem: Log storage costs are growing fast. Which step cuts cost while keeping what matters for incidents?
    options: ["Turn off ERROR logs", "Keep ERROR and WARNING lines, sample or drop noisy DEBUG and successful health-check lines, and set a retention period", "Log every request body in full", "Delete all logs every day"]
    answer: 1
    explanation: Volume usually comes from a few noisy, low-value lines. Levels, sampling and retention keep the useful ones affordable.
assignment: >
  Run your notes API and its worker with Docker Compose (or in two terminals), both writing JSON lines to
  stdout with a shared request id. Collect the output of both into one file (with Compose,
  `docker compose logs --no-log-prefix > all.log`) and write a
  small Python script that answers three questions from it: errors per service, the slowest five requests,
  and every line for one request id.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## From stdout to a search box

Each app writes one JSON object per line to stdout. On every machine a collector (an agent such as Fluent
Bit, Vector or the provider's own) reads those streams, adds context such as the service, container and
host, and sends them to a central store such as Loki, Elasticsearch or the provider's log service. There you
search by field, count errors over time and keep saved searches. Because the fields are already structured,
nothing has to parse sentences with fragile patterns.

## Follow one request

Give each request an id at the edge and pass it on: in headers to other services and inside job payloads to
workers. Log it as a field on every line. A user's error report then leads, with one search, to every line
that request caused in every service, in order. That is the same idea that tracing tools take further.

## Keep logs safe and affordable

Redact before writing: tokens, passwords, keys and personal data should never leave the process. A
`logging.Filter` on the handler runs for every record and can rewrite it; test that it catches arguments and
extra fields, not only the message. Use levels on purpose (DEBUG off in production, INFO for business events,
WARNING for recoverable problems, ERROR for failures someone should look at), sample very noisy lines, and set
a retention period, because storage is billed by volume and old logs are a privacy risk.
