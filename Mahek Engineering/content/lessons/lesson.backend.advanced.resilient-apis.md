---
id: lesson.backend.advanced.resilient-apis
title: Resilient APIs - idempotency keys, the outbox and rate limits
type: text
track: backend
topics: [REST APIs, PostgreSQL, Redis, Reliability]
est_min: 70
objectives:
  - Make a POST endpoint safe to retry with an Idempotency-Key header stored in PostgreSQL, including two copies of the same request arriving at once.
  - Publish events reliably with the transactional outbox pattern and a relay that uses FOR UPDATE SKIP LOCKED, and explain why consumers must still deduplicate.
  - Rate limit an endpoint with a Redis counter, return 429 with Retry-After, and decide whether the limiter fails open or closed.
prerequisites: [lesson.backend.auth-jobs.background-jobs, lesson.backend.fastapi.rest-and-errors, lesson.backend.advanced.transactions-concurrency]
real_world: >
  Networks drop responses, mobile apps retry, users double-click, and load balancers resend requests after a
  timeout. A payment API that is not safe to retry charges people twice. A service that writes to its database
  and then publishes an event will, on the day the broker is down, have orders that nothing downstream ever
  hears about. And one misbehaving client can use up the capacity every other client needs. Idempotency keys,
  the outbox and rate limiting are the standard answers, and payment providers such as Stripe expose the
  first one directly in their public APIs.
visual: |
  client ── POST /payments  Idempotency-Key: order-1001-pay ──►  rate_limit (Redis INCR)  ── over? ─► 429
                                                                     │ ok
                                                   ┌─────────── one PostgreSQL transaction ───────────┐
                                                   │ INSERT idempotency_keys ... ON CONFLICT DO NOTHING│
                                                   │   new key  → INSERT payments                      │
                                                   │              INSERT outbox (payment.created)      │
                                                   │              UPDATE idempotency_keys SET body     │
                                                   │   seen key → return the stored response (replay)  │
                                                   └───────────────────────────────────────────────────┘
  relay (own process):  SELECT ... FROM outbox WHERE published_at IS NULL FOR UPDATE SKIP LOCKED
                        XADD events ...  →  UPDATE outbox SET published_at = now()  →  COMMIT
visual_alt: >
  A client sends POST /payments with an Idempotency-Key header. A Redis counter rejects it with 429 if the
  client is over its limit. Otherwise one PostgreSQL transaction claims the key; for a new key it inserts the
  payment, inserts an event into the outbox table and stores the response under the key; for a key it has seen
  it returns the stored response. A separate relay process locks unpublished outbox rows with FOR UPDATE SKIP
  LOCKED, adds them to a Redis stream and marks them published.
visual_caption: The key, the payment and the event commit together; publishing happens later and may repeat, so consumers deduplicate.
references:
  - {resource: owasp-cheat-sheets, role: supporting, note: "The cheat sheets on REST security and denial of service cover rate limiting and limiting resource use."}
  - {resource: redis-learn, role: primary, note: "Covers Redis data types used here: counters with INCR and EXPIRE, and streams with XADD and XRANGE."}
  - {resource: postgresql-tutorial, role: supporting, note: "The manual's SELECT reference documents FOR UPDATE and SKIP LOCKED, and the INSERT reference documents ON CONFLICT."}
  - {resource: yt-gauravsen-system-design, role: optional, note: "Background on message queues, retries and reliability in distributed systems."}
walkthrough: |
  # payments_app.py   (pip install fastapi httpx2 "psycopg[binary]" "redis==8.2.0")
  import hashlib
  import json
  import logging
  import os
  import time
  import uuid

  import psycopg
  import redis
  from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
  from psycopg.types.json import Jsonb
  from pydantic import BaseModel, Field

  DSN = os.environ.get("DATABASE_URL", "postgresql://lab:lab@localhost:5432/lab_advanced")
  r = redis.Redis.from_url(os.environ.get("REDIS_URL", "redis://localhost:6379/0"), decode_responses=True)
  log = logging.getLogger("payments")

  SCHEMA = """
  DROP TABLE IF EXISTS idempotency_keys, payments, outbox;
  CREATE TABLE payments (
      id           uuid PRIMARY KEY,
      account_id   int NOT NULL,
      amount_cents int NOT NULL CHECK (amount_cents > 0)
  );
  CREATE TABLE idempotency_keys (
      key          text PRIMARY KEY,
      request_hash text NOT NULL,
      status_code  int,
      body         jsonb,
      created_at   timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE outbox (
      id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      event_id     uuid NOT NULL UNIQUE,
      topic        text NOT NULL,
      payload      jsonb NOT NULL,
      published_at timestamptz
  );
  CREATE INDEX outbox_unpublished_idx ON outbox (id) WHERE published_at IS NULL;
  """


  class PaymentIn(BaseModel):
      account_id: int
      amount_cents: int = Field(gt=0)


  app = FastAPI()


  # == Rate limiting: a fixed window counter in Redis ==
  LIMIT, WINDOW = 5, 60          # 5 requests per account per 60 seconds


  def rate_limit(request: Request, response: Response) -> None:
      who = request.headers.get("X-Account", "anonymous")
      window = int(time.time() // WINDOW)
      key = f"ratelimit:{who}:{window}"
      try:
          pipe = r.pipeline()                  # MULTI/EXEC: both commands run together
          pipe.incr(key)
          pipe.expire(key, WINDOW, nx=True)    # set the expiry only on the first hit
          count, _ = pipe.execute()
      except redis.ConnectionError:
          log.warning("rate limiter unavailable; allowing request")   # fail open
          return
      response.headers["X-RateLimit-Remaining"] = str(max(LIMIT - count, 0))
      if count > LIMIT:
          retry_after = WINDOW - int(time.time()) % WINDOW
          raise HTTPException(429, "Too many requests", headers={"Retry-After": str(retry_after)})


  # == Idempotent POST that writes the payment and its event in one transaction ==
  @app.post("/payments", status_code=201, dependencies=[Depends(rate_limit)])
  def create_payment(data: PaymentIn, response: Response,
                     idempotency_key: str = Header(min_length=8, max_length=100)):
      request_hash = hashlib.sha256(data.model_dump_json().encode()).hexdigest()
      with psycopg.connect(DSN) as conn, conn.transaction():
          # A second request with the same key blocks here until the first one commits or rolls back.
          claimed = conn.execute(
              "INSERT INTO idempotency_keys (key, request_hash) VALUES (%s, %s) "
              "ON CONFLICT (key) DO NOTHING RETURNING key", (idempotency_key, request_hash)).fetchone()
          if claimed is None:
              stored_hash, status, body = conn.execute(
                  "SELECT request_hash, status_code, body FROM idempotency_keys WHERE key = %s",
                  (idempotency_key,)).fetchone()
              if stored_hash != request_hash:
                  raise HTTPException(422, "Idempotency-Key was already used with a different request")
              response.status_code = status
              response.headers["Idempotent-Replayed"] = "true"
              return body

          payment_id = uuid.uuid4()
          conn.execute("INSERT INTO payments (id, account_id, amount_cents) VALUES (%s, %s, %s)",
                       (payment_id, data.account_id, data.amount_cents))
          body = {"id": str(payment_id), "account_id": data.account_id, "amount_cents": data.amount_cents}
          conn.execute("INSERT INTO outbox (event_id, topic, payload) VALUES (%s, %s, %s)",
                       (uuid.uuid4(), "payment.created", Jsonb(body)))
          conn.execute("UPDATE idempotency_keys SET status_code = 201, body = %s WHERE key = %s",
                       (Jsonb(body), idempotency_key))
          return body


  # == The outbox relay: run it in a loop in its own process ==
  def relay_once(batch: int = 100) -> int:
      """Publish unpublished events to a Redis stream; safe to run in several processes at once."""
      with psycopg.connect(DSN) as conn, conn.transaction():
          rows = conn.execute(
              "SELECT id, event_id, topic, payload FROM outbox WHERE published_at IS NULL "
              "ORDER BY id LIMIT %s FOR UPDATE SKIP LOCKED", (batch,)).fetchall()
          for row_id, event_id, topic, payload in rows:
              r.xadd("events", {"event_id": str(event_id), "topic": topic, "payload": json.dumps(payload)})
              conn.execute("UPDATE outbox SET published_at = now() WHERE id = %s", (row_id,))
      return len(rows)

  # demo.py   (run with: python demo.py; needs PostgreSQL and Redis running)
  import threading

  import psycopg
  from fastapi.testclient import TestClient

  from payments_app import DSN, SCHEMA, app, r, relay_once

  with psycopg.connect(DSN) as conn:
      conn.execute(SCHEMA)
  r.delete("events", *r.keys("ratelimit:*"))
  client = TestClient(app)
  body = {"account_id": 7, "amount_cents": 1500}

  # 1. The same key twice: one payment, the same answer both times.
  for _ in range(2):
      res = client.post("/payments", json=body, headers={"Idempotency-Key": "order-1001-pay", "X-Account": "7"})
      print(res.status_code, res.headers.get("Idempotent-Replayed"), res.json()["id"][:8])

  # 2. The same key with a different body is a client bug, not a retry.
  res = client.post("/payments", json={**body, "amount_cents": 9999},
                    headers={"Idempotency-Key": "order-1001-pay", "X-Account": "7"})
  print(res.status_code, res.json()["detail"])

  # 3. Two copies of one request at the same moment (a double click): still one payment.
  codes = []
  def send():
      codes.append(client.post("/payments", json=body,
                               headers={"Idempotency-Key": "order-1002-pay", "X-Account": "8"}).status_code)
  threads = [threading.Thread(target=send) for _ in range(2)]
  for t in threads:
      t.start()
  for t in threads:
      t.join()
  with psycopg.connect(DSN) as conn:
      print("codes", sorted(codes), "payments in table:",          # 1 from step 1 + 1 from here
            conn.execute("SELECT count(*) FROM payments").fetchone()[0])

  # 4. The outbox: events wait in PostgreSQL until the relay publishes them.
  print("published", relay_once(), "then", relay_once(), "| stream length", r.xlen("events"))

  # 5. Rate limiting: account 9 sends 7 requests with fresh keys.
  codes = [client.post("/payments", json=body,
                       headers={"Idempotency-Key": f"acct9-{i:04d}", "X-Account": "9"}).status_code
           for i in range(7)]
  last = client.post("/payments", json=body, headers={"Idempotency-Key": "acct9-0099", "X-Account": "9"})
  print(codes, "Retry-After:", last.headers.get("Retry-After"))


  # Output from one run with PostgreSQL 16 and Redis 7 (ids are random; Retry-After is the seconds left in
  # the current minute; if the minute ends during step 5 you may see fewer 429s):
  # 201 None 3d4b0627
  # 201 true 3d4b0627
  # 422 Idempotency-Key was already used with a different request
  # codes [201, 201] payments in table: 2
  # published 2 then 0 | stream length 2
  # [201, 201, 201, 201, 201, 429, 429] Retry-After: 31
guided_exercise: >
  Run demo.py against an empty scratch database and a local Redis. Look at the published events with
  `redis-cli XRANGE events - +`. Now simulate a relay that crashes after publishing but before it commits:
  in a copy of demo.py, replace `r.xadd` with a function that calls the real one and then raises
  `SystemExit`, call `relay_once()`, restore `r.xadd` and call `relay_once()` again. The stream now holds the
  same event_id twice, because the outbox row was never marked published. Finally set `REDIS_URL` to a port
  where nothing listens and send one request: it still succeeds and logs "rate limiter unavailable", because
  this limiter fails open.
independent_exercise: >
  Write a consumer for the `events` stream that reads with `XREAD`, processes each payment.created event
  (print it), and skips any event_id it has already handled, recording handled ids with
  `SET seen:<event_id> 1 NX EX 604800`. Feed it the duplicated stream from the guided exercise and show the
  event is processed once. Then write a cleanup query that deletes idempotency keys older than 24 hours and
  published outbox rows older than 7 days, and explain what a client retrying after 25 hours would now get.
quiz:
  - id: q.pbeadv.9
    stem: A client sends POST /payments with Idempotency-Key k1, the server commits, and the response is lost. The client retries with k1 and the same body. What should happen?
    options: ["A second payment is created", "The server returns 409 because the key exists", "The server returns the stored response from the first attempt and creates nothing new", "The server returns 500 so the client gives up"]
    answer: 2
    explanation: That is the whole point of the key. The retry is answered from the stored response, so the client gets the payment id it missed and no one is charged twice.
  - id: q.pbeadv.10
    stem: Why does the walkthrough write the event into an outbox table instead of calling `r.xadd` inside the request?
    options: ["So the event commits or rolls back together with the payment; a direct publish can succeed for a payment that rolls back, or be lost when Redis is down after the commit", "Redis cannot store JSON", "Outbox tables are faster than Redis", "FastAPI forbids network calls inside endpoints"]
    answer: 0
    explanation: A database and a broker cannot share one transaction. The outbox turns publishing into a database write in the same transaction, and a relay delivers it later, at least once.
  - id: q.pbeadv.11
    stem: Two relay processes run `SELECT ... FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED` at the same time. What happens?
    options: ["The second waits until the first commits", "Both get the same 100 rows", "Each gets a different set of rows, because rows locked by one are skipped by the other", "The second gets a deadlock error"]
    answer: 2
    explanation: SKIP LOCKED lets several workers share a queue table without blocking each other or processing the same row twice at the same time.
  - id: q.pbeadv.12
    stem: A fixed-window limiter allows 100 requests per minute per client. What is its known weakness?
    options: ["It needs one Redis key per request", "It cannot return Retry-After", "It only works with one API server", "A client can send 100 requests at the end of one minute and 100 more at the start of the next, so 200 in a few seconds"]
    answer: 3
    explanation: Windows reset on the clock. Sliding-window or token-bucket limiters smooth this out at the cost of more Redis work per request.
assignment: >
  Add idempotency keys to the POST endpoints of your bookmarks API, with a test that sends the same request
  twice in parallel and asserts one row was created. Add an outbox row for each new bookmark and a relay
  command that publishes them, and a per-user rate limit with a test for the 429 and its Retry-After header.
  Write one paragraph in your README on whether your limiter fails open or closed and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Idempotency keys

The client generates a unique key for each logical operation and sends it with every retry of that
operation. The server claims the key with `INSERT ... ON CONFLICT DO NOTHING` in the same transaction as the
work and stores the response under it. A retry finds the key and gets the stored response, marked as a
replay. A second copy arriving while the first is still running blocks on the key's unique index until the
first commits, then replays; if the first rolls back, the second does the work. Store a hash of the request
too, and reject a key reused with a different body. Keys live for a fixed time, commonly a day, and a cleanup
job deletes older ones. If the work includes a slow external call, commit the key first with an
"in progress" state and answer concurrent copies with 409 instead of holding a transaction open.

## The transactional outbox

You cannot commit to PostgreSQL and publish to Redis or Kafka atomically. Publishing after the commit loses
events when the broker or process fails in between; publishing before it announces things that then roll
back. Instead, insert the event into an `outbox` table in the same transaction as the business change. A
relay process reads unpublished rows with `FOR UPDATE SKIP LOCKED`, so several relays can run without
blocking each other, publishes them and marks them published. If it crashes after publishing but before
committing, the event is published again, so delivery is at least once and consumers must deduplicate by
event id. A partial index on unpublished rows keeps the relay's query cheap as the table grows.

## Rate limiting with Redis

A fixed-window limiter increments a key such as `ratelimit:<client>:<minute>` and sets its expiry on the
first hit; both commands go in one `MULTI` pipeline so the key never lives without an expiry. Above the
limit, return 429 with `Retry-After`. Fixed windows allow a burst of twice the limit around a window
boundary; sliding windows or token buckets, usually written as a short Lua script, avoid that. Decide what
happens when Redis is down: failing open keeps the API up but unprotected, failing closed protects the
database but turns a Redis outage into an API outage. Limit by authenticated account where you can, since IP
addresses are shared behind NAT and easy to rotate.
