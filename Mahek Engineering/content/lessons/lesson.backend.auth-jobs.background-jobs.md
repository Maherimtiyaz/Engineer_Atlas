---
id: lesson.backend.auth-jobs.background-jobs
title: Background jobs with BackgroundTasks and a Redis queue
type: text
track: backend
topics: [Background jobs, Redis]
est_min: 55
objectives:
  - Move slow side effects out of the request with FastAPI `BackgroundTasks`, and know its limits.
  - Build a small Redis-backed job queue with a separate worker process.
  - Make jobs idempotent with a done-key and retry failures a fixed number of times before parking them in a failed list.
prerequisites: [lesson.backend.fastapi.dependencies-and-testing]
real_world: >
  Sign-up should answer in milliseconds even when the email provider takes seconds or is down. Real
  backends hand that work to a job queue; a worker does it later, retries when it fails, and makes sure a job
  that runs twice does not send two emails or charge a card twice.
visual: |
  1) BackgroundTasks (same process)
     POST /signup ──► response 201 sent ──► then send_welcome_email() runs in the web process

  2) Redis queue (separate worker)
     web app ── LPUSH ──► [ "jobs" list in Redis ] ── BRPOP ──► worker process
                                                                 │
                                    done:welcome:ada exists? ── yes ─► skip (idempotent)
                                                                 │ no
                                                            run handler
                                          ok ─► SET done:welcome:ada      fail ─► attempts += 1
                                                                          < 3 ─► LPUSH back to "jobs"
                                                                          = 3 ─► LPUSH to "jobs:failed"
visual_alt: >
  Two designs. First, BackgroundTasks: POST /signup sends its 201 response and then runs
  send_welcome_email in the same web process. Second, a Redis queue: the web app pushes a job onto a Redis
  list called jobs, and a separate worker process pops it. The worker skips the job if a done key for it
  already exists. Otherwise it runs the handler; on success it sets the done key, and on failure it adds one
  to the attempt count and pushes the job back onto jobs, or onto jobs:failed after the third attempt.
visual_caption: BackgroundTasks for small, losable work; a queue and a worker for work that must happen.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read 'Background Tasks'."}
  - {resource: redis-learn, role: secondary, note: "Redis developer hub. Look up the list commands (LPUSH, BRPOP) and SET with an expiry."}
  - {resource: pytest-docs, role: secondary, note: "Read 'How to monkeypatch/mock modules and environments'."}
walkthrough: |
  # Install: pip install fastapi uvicorn httpx2 pytest "redis==8.2.0"
  # (httpx2 is the HTTP client used by time_it.py and by FastAPI's TestClient.)
  # Start Redis locally first (redis-server, or the Redis image in Docker) on port 6379.

  # == Part 1: BackgroundTasks ==
  # bg_app.py   (run with: uvicorn bg_app:app)
  import time
  from fastapi import BackgroundTasks, FastAPI

  app = FastAPI()
  outbox: list[str] = []          # stands in for an email provider

  def send_welcome_email(email: str) -> None:
      time.sleep(2)               # a slow call to another service
      outbox.append(email)

  @app.post("/signup", status_code=201)
  def signup(email: str, background_tasks: BackgroundTasks):
      background_tasks.add_task(send_welcome_email, email)   # runs after the response is sent
      return {"email": email}

  # time_it.py   (run while uvicorn serves bg_app on port 8000)
  import time, httpx2
  start = time.perf_counter()
  r = httpx2.post("http://127.0.0.1:8000/signup", params={"email": "ada@example.com"})
  print(r.status_code, f"in {time.perf_counter() - start:.2f}s")   # 201 in 0.21s (yours differs), not 2s

  # == Part 2: a Redis queue and a worker ==
  # jobs.py   (run the worker with: python jobs.py)
  import json
  import os
  import uuid

  import redis

  QUEUE, FAILED = "jobs", "jobs:failed"
  MAX_ATTEMPTS = 3

  def get_redis() -> redis.Redis:
      return redis.Redis.from_url(os.environ.get("REDIS_URL", "redis://localhost:6379/0"),
                                  decode_responses=True)

  def enqueue(r: redis.Redis, kind: str, key: str, **args) -> str:
      """Add a job. `key` names the piece of work, so a duplicate is done only once."""
      job = {"id": str(uuid.uuid4()), "kind": kind, "key": key, "args": args, "attempts": 0}
      r.lpush(QUEUE, json.dumps(job))
      return job["id"]

  outbox: list[str] = []                       # stands in for an email provider
  calls = {"n": 0}

  def send_welcome_email(email: str) -> None:
      calls["n"] += 1
      if calls["n"] == 1:
          raise ConnectionError("email provider timed out")   # fail once, to show a retry
      outbox.append(email)

  HANDLERS = {"send_welcome_email": send_welcome_email}

  def process_one(r: redis.Redis, timeout: int = 1) -> bool:
      """Take one job and run it. Returns False when the queue stayed empty."""
      item = r.brpop([QUEUE], timeout=timeout)     # blocks until a job arrives
      if item is None:
          return False
      job = json.loads(item[1])
      done_key = f"done:{job['key']}"
      if r.exists(done_key):                       # idempotency: already done, skip
          print("skip duplicate", job["key"])
          return True
      try:
          HANDLERS[job["kind"]](**job["args"])
      except Exception as exc:                     # retry, then give up into FAILED
          job["attempts"] += 1
          job["error"] = repr(exc)
          target = QUEUE if job["attempts"] < MAX_ATTEMPTS else FAILED
          r.lpush(target, json.dumps(job))
          print(f"attempt {job['attempts']} failed: {exc!r} -> {target}")
          return True
      r.set(done_key, "1", ex=7 * 24 * 3600)       # remember success for a week
      print("done", job["key"])
      return True

  if __name__ == "__main__":                       # python jobs.py  -> a worker process
      r = get_redis()
      print("worker waiting for jobs ...")
      while True:
          process_one(r, timeout=5)

  # queue_app.py   (run with: uvicorn queue_app:app, while python jobs.py runs in another terminal)
  import redis
  from fastapi import Depends, FastAPI

  from jobs import enqueue, get_redis

  app = FastAPI()

  @app.post("/signup", status_code=201)
  def signup(email: str, r: redis.Redis = Depends(get_redis)):
      enqueue(r, "send_welcome_email", key=f"welcome:{email}", email=email)
      return {"email": email, "welcome_email": "queued"}

  # Posting the same sign-up twice prints this in the worker terminal:
  #   worker waiting for jobs ...
  #   attempt 1 failed: ConnectionError('email provider timed out') -> jobs
  #   done welcome:ada@example.com
  #   skip duplicate welcome:ada@example.com
  # The first attempt failed and the job went back onto the queue. The next job to run sent
  # the email and set the done-key, so the other copy was skipped: one email, not two.

  # test_jobs.py   (needs a running Redis; uses database 15 so it never touches real data)
  import json

  import pytest
  import redis

  import jobs

  @pytest.fixture
  def r():
      client = redis.Redis(db=15, decode_responses=True)
      client.flushdb()
      yield client
      client.flushdb()

  def drain(r):
      while jobs.process_one(r, timeout=1):
          pass

  def test_always_failing_job_ends_in_failed_after_3_attempts(r, monkeypatch):
      def broken(email):
          raise ConnectionError("down")
      monkeypatch.setitem(jobs.HANDLERS, "send_welcome_email", broken)
      jobs.enqueue(r, "send_welcome_email", key="welcome:bob", email="bob@example.com")
      drain(r)
      failed = [json.loads(x) for x in r.lrange(jobs.FAILED, 0, -1)]
      assert len(failed) == 1 and failed[0]["attempts"] == 3
      assert not r.exists("done:welcome:bob")

  def test_duplicate_jobs_run_once(r, monkeypatch):
      sent = []
      monkeypatch.setitem(jobs.HANDLERS, "send_welcome_email", lambda email: sent.append(email))
      for _ in range(3):
          jobs.enqueue(r, "send_welcome_email", key="welcome:ada", email="ada@example.com")
      drain(r)
      assert sent == ["ada@example.com"]
guided_exercise: >
  Run `uvicorn bg_app:app` and `python time_it.py`: the 201 arrives well under the 2 seconds the task sleeps.
  Then start Redis, run `python jobs.py` in one terminal and `uvicorn queue_app:app` in another, post the same
  sign-up twice, and read the worker's four lines. Finally run `pytest -q test_jobs.py` (2 passed), delete
  the three lines of the `if r.exists(done_key):` block in `process_one`, and run it again:
  `test_duplicate_jobs_run_once` fails because the email is sent three times. Put the block back.
independent_exercise: >
  Add a second job kind, `make_thumbnail`, with its own handler and key, and a test that it is retried.
  Then add a small `requeue_failed(r)` function that moves every job from `jobs:failed` back to `jobs` with
  `attempts` reset to 0, and test it. Write two sentences on what happens to a job if the worker process is
  killed right after `BRPOP` returns it, and how a "processing" list could prevent that loss.
quiz:
  - id: q.authjobs.9
    stem: What is the main weakness of FastAPI `BackgroundTasks` for sending important emails?
    options: ["The response waits for the task to finish", "The task runs inside the web process, so it is lost if that process restarts, and there are no retries", "It cannot call other services", "It only works with async endpoints"]
    answer: 1
    explanation: BackgroundTasks run after the response in the same process. That is fine for small, losable work; anything that must happen belongs in a queue with retries.
  - id: q.authjobs.10
    stem: A job "charge order 17" may be delivered twice. What makes running it twice safe?
    options: ["Running the worker faster", "Making the job idempotent: record that order 17 was charged and skip the work if that record already exists", "Using LPUSH instead of RPUSH", "Retrying it more times"]
    answer: 1
    explanation: Queues usually promise at-least-once delivery. An idempotency key such as `done:charge:17` turns a duplicate into a no-op.
  - id: q.authjobs.11
    stem: Why does the worker move a job to `jobs:failed` after 3 attempts instead of retrying forever?
    options: ["Redis lists hold only three items", "A job that always fails would loop for ever and crowd out good jobs; parking it lets a person inspect and requeue it", "Retries are not allowed in Redis", "So the done-key is set"]
    answer: 1
    explanation: A failed (dead-letter) list stops poison jobs from blocking the queue and keeps the error for debugging.
assignment: >
  In your bookmarks API, when a bookmark is created, enqueue a job that fetches the page title and stores it
  on the bookmark. Run the worker as its own process, make the job idempotent by bookmark id, retry up to
  three times, and write tests for success, a duplicate job and a job that always fails.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Work after the response

Some work does not need to finish before the client gets an answer: emails, thumbnails, webhooks. FastAPI's
`BackgroundTasks` runs a function after the response is sent, in the same process. It is simple and good for
small jobs you can afford to lose, but it has no retries, and a restart or crash drops whatever was pending.
`TestClient` waits for background tasks, so in tests they have already run when the call returns.

## A queue and a worker

For work that must happen, the web app only *records* the job, here a JSON message pushed onto a Redis list,
and returns. A separate worker process blocks on `BRPOP`, takes one job at a time and runs it. You can run
several workers, restart the web app freely, and see the backlog with `LLEN jobs`. Libraries such as RQ,
Celery or arq add scheduling and monitoring on top of the same idea.

## Idempotency and retries

Queues deliver at least once: a job can arrive twice, for example after a retry or a double click. Give each
piece of work a key (`welcome:ada@example.com`) and record success under it, so a second run is a no-op.
Retry failures a fixed number of times, keep the attempt count and last error in the job, and then park it in
a failed list. This simple worker still loses a job if it dies between `BRPOP` and finishing; reliable queues
move the job to a "processing" list with `BLMOVE` first, which is a topic for later.
