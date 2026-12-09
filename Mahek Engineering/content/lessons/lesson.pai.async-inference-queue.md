---
id: lesson.pai.async-inference-queue
title: "Async inference with a job queue: workers, backpressure, retries and dead letters"
type: text
track: ai-engineering
topics: [Model serving, Message queues]
est_min: 65
objectives:
  - Accept slow inference work as jobs, refuse new jobs when the queue is full, and tell the client when to come back.
  - Run a pool of workers that claim jobs with a lease, so a job whose worker dies is found and run again.
  - Retry transient failures with exponential backoff and jitter, and move jobs that keep failing to a dead-letter list you can inspect and replay.
  - Read queue depth, the age of the oldest job and running jobs as autoscaling signals, and size a worker pool with Little's law.
prerequisites: [lesson.pai.batching-and-concurrency, lesson.pai.timeouts-limits-budgets, lesson.backend.deploy.containerise-fastapi]
real_world: >
  Many AI tasks take longer than a user, a load balancer or an HTTP timeout will wait: transcribing an hour
  of audio, summarising a 300-page document, running a batch of embeddings, or calling a model that is
  rate-limited. Production systems answer 202 Accepted with a job id, run the work on workers that scale on
  their own, and survive crashes, retries and inputs that can never succeed. The failures in this lesson
  (lost jobs, endless retry loops, duplicate work, queues that grow until memory runs out) are the ones that
  page people at night.
visual: |
  client ─► API ─ submit ─► [ADMIT: depth < 20?] ── no ──► 503 Retry-After
                                   │ yes
                                   ▼
                            q:ready (list) ◄──────────── backoff over ─── q:delayed (sorted set by time)
                                   │ CLAIM (atomic)                                  ▲
                                   ▼                                                 │ retry (attempts < 3)
                            q:leases (sorted set by deadline) ─► worker ─ fails ─────┤
                                   │ lease expired (worker died)          │ succeeds │ attempts used up
                                   └──► back to q:ready                   ▼          ▼
                                                                   job:<id> done   q:dead ─► inspect, fix, replay
  autoscaler reads: len(q:ready), age of oldest ready job, zcard(q:leases)
visual_alt: >
  A client calls the API, which submits a job only if fewer than 20 jobs are waiting; otherwise it answers
  503 with Retry-After. Accepted jobs wait in the ready list. A worker claims one atomically, which records a
  lease with a deadline. If the worker succeeds the job is marked done. If it fails and has attempts left,
  the job waits in a delayed set until its backoff time and then returns to the ready list. If it has no
  attempts left it goes to the dead-letter list for a person to inspect and replay. If a worker dies, its
  lease expires and the job goes back to the ready list. An autoscaler reads the ready count, the age of the
  oldest waiting job and the number of running jobs.
visual_caption: Every job is always in exactly one place, so none is lost and none loops forever.
references:
  - {resource: redis-learn, role: primary, note: "Read about lists, sorted sets and Lua scripting; this lesson's queue is built from those three."}
  - {resource: prometheus-overview, role: secondary, note: "How queue depth and job age become metrics that dashboards, alerts and autoscalers read."}
walkthrough: |
  # pip install redis    (redis-py 8.2 and Redis 7 here)
  # Start a scratch Redis on its own port:  redis-server --port 6390 --save '' --daemonize yes

  # jobqueue.py    a reliable Redis job queue for slow inference    (pip install redis)
  import json
  import random
  import time
  import uuid

  import redis

  READY, LEASES, DELAYED, DEAD = "q:ready", "q:leases", "q:delayed", "q:dead"

  # Each script runs atomically inside Redis: no other client can act between its steps.
  ADMIT = """
  if redis.call('LLEN', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
  redis.call('HSET', KEYS[2], 'payload', ARGV[3], 'status', 'queued', 'attempts', 0, 'enqueued_at', ARGV[4])
  redis.call('LPUSH', KEYS[1], ARGV[1])
  return 1
  """
  CLAIM = """
  local id = redis.call('RPOP', KEYS[1])
  if not id then return false end
  redis.call('ZADD', KEYS[2], ARGV[1], id)
  redis.call('HINCRBY', 'job:' .. id, 'attempts', 1)
  redis.call('HSET', 'job:' .. id, 'status', 'running')
  return id
  """
  MOVE_DUE = """
  local due = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
  for _, id in ipairs(due) do
    redis.call('ZREM', KEYS[1], id)
    redis.call('LPUSH', KEYS[2], id)
  end
  return due
  """
  RESCUE = """
  local expired = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
  for _, id in ipairs(expired) do
    redis.call('ZREM', KEYS[1], id)
    if tonumber(redis.call('HGET', 'job:' .. id, 'attempts')) >= tonumber(ARGV[2]) then
      redis.call('HSET', 'job:' .. id, 'status', 'dead', 'error', 'lease expired')
      redis.call('LPUSH', KEYS[3], id)
    else
      redis.call('LPUSH', KEYS[2], id)
    end
  end
  return #expired
  """


  class QueueFull(Exception):
      """The API turns this into 503 with Retry-After instead of queueing work nobody will wait for."""


  class JobQueue:
      def __init__(self, r: redis.Redis, max_depth: int = 20, max_attempts: int = 3, lease_s: float = 30):
          self.r, self.max_depth, self.max_attempts, self.lease_s = r, max_depth, max_attempts, lease_s
          self._admit, self._claim = r.register_script(ADMIT), r.register_script(CLAIM)
          self._move_due, self._rescue = r.register_script(MOVE_DUE), r.register_script(RESCUE)

      def submit(self, payload: dict) -> str:
          """Backpressure: check the depth and push in one step, so many API processes cannot overshoot."""
          job_id = uuid.uuid4().hex[:8]
          if not self._admit(keys=[READY, f"job:{job_id}"],
                             args=[job_id, self.max_depth, json.dumps(payload), time.time()]):
              raise QueueFull(f"{self.max_depth} jobs already waiting")
          return job_id

      def claim(self) -> str | None:
          """Take the oldest job and give it a lease. Attempts count deliveries, so a job that keeps
          killing its worker still reaches the dead-letter list."""
          return self._claim(keys=[READY, LEASES], args=[time.time() + self.lease_s])

      def complete(self, job_id: str, result: dict) -> None:
          with self.r.pipeline() as p:                      # MULTI/EXEC: all of these or none
              p.hset(f"job:{job_id}", mapping={"status": "done", "result": json.dumps(result)})
              p.zrem(LEASES, job_id)
              p.execute()

      def fail(self, job_id: str, error: str) -> str:
          attempts = int(self.r.hget(f"job:{job_id}", "attempts"))
          with self.r.pipeline() as p:
              p.zrem(LEASES, job_id)
              if attempts >= self.max_attempts:
                  p.hset(f"job:{job_id}", mapping={"status": "dead", "error": error})
                  p.lpush(DEAD, job_id)
                  outcome = "dead"
              else:                                         # exponential backoff with full jitter
                  delay = random.uniform(0, 0.2 * 2 ** attempts)
                  p.hset(f"job:{job_id}", mapping={"status": "retrying", "error": error})
                  p.zadd(DELAYED, {job_id: time.time() + delay})
                  outcome = "retry"
              p.execute()
          return outcome

      def housekeep(self) -> dict:
          """Run every few hundred ms by one process: retry jobs whose backoff is over, and rescue
          jobs whose lease ran out because their worker died or hung."""
          now = time.time()
          promoted = len(self._move_due(keys=[DELAYED, READY], args=[now]))
          rescued = self._rescue(keys=[LEASES, READY, DEAD], args=[now, self.max_attempts])
          return {"promoted": promoted, "rescued": rescued}

      def replay_dead(self) -> int:
          """After a fix ships: give every dead job a fresh set of attempts."""
          n = 0
          while job_id := self.r.rpop(DEAD):
              self.r.hset(f"job:{job_id}", mapping={"status": "queued", "attempts": 0})
              self.r.lpush(READY, job_id)
              n += 1
          return n

      def signals(self) -> dict:
          """What an autoscaler and the dashboards read."""
          oldest = self.r.lindex(READY, -1)                 # the right end leaves next
          age = time.time() - float(self.r.hget(f"job:{oldest}", "enqueued_at")) if oldest else 0.0
          return {"ready": self.r.llen(READY), "running": self.r.zcard(LEASES),
                  "delayed": self.r.zcard(DELAYED), "dead": self.r.llen(DEAD), "oldest_age_s": round(age, 2)}

  # demo.py    redis-server --port 6390 --save '' --daemonize yes    then    python demo.py
  import json
  import math
  import threading
  import time

  import redis

  from jobqueue import JobQueue, QueueFull

  r = redis.Redis(port=6390, decode_responses=True)
  r.flushdb()                                          # a scratch Redis: never run this on a real one
  q = JobQueue(r, max_depth=20, max_attempts=3, lease_s=1.0)
  SERVICE_S = 0.1                                      # one fake inference takes 100 ms


  def fake_model(payload: dict, attempt: int) -> dict:
      time.sleep(SERVICE_S)
      if payload["text"] == "boom":
          raise ValueError("cannot parse input")       # a poison job: fails every time
      if payload["n"] % 5 == 0 and attempt == 1:
          raise TimeoutError("GPU busy")               # a transient error: works on the retry
      return {"label": "positive" if payload["n"] % 2 else "negative"}


  stats = {"done": 0, "retry": 0, "dead": 0}
  lock = threading.Lock()
  stop = threading.Event()


  def worker() -> None:
      while not stop.is_set():
          job_id = q.claim()
          if not job_id:
              time.sleep(0.02)                         # idle: poll again shortly
              continue
          job = r.hgetall(f"job:{job_id}")
          try:
              result = fake_model(json.loads(job["payload"]), int(job["attempts"]))
              q.complete(job_id, result)
              outcome = "done"
          except Exception as e:                       # one bad job must never kill the worker
              outcome = q.fail(job_id, f"{type(e).__name__}: {e}")
          with lock:
              stats[outcome] += 1


  def housekeeper() -> None:
      while not stop.is_set():
          moved = q.housekeep()
          if moved["rescued"]:
              print("rescued", moved["rescued"], "job(s) from an expired lease")
          time.sleep(0.05)


  # 1. A burst of 30 requests arrives before any worker is running.
  accepted, rejected = [], 0
  for n in range(30):
      try:
          accepted.append(q.submit({"n": n, "text": "boom" if n in (3, 17) else f"review {n}"}))
      except QueueFull:
          rejected += 1
  print(f"accepted {len(accepted)}  rejected {rejected} (queue full)")

  # 2. A worker claims one job and then dies without finishing it.
  lost = q.claim()
  print("claimed and abandoned:", r.hgetall(f"job:{lost}")["payload"])

  print("signals before the pool starts:", q.signals())

  # 3. A pool of 4 workers and one housekeeper drain the queue.
  threads = [threading.Thread(target=worker) for _ in range(4)] + [threading.Thread(target=housekeeper)]
  for t in threads:
      t.start()
  start = time.time()
  while any(v for k, v in q.signals().items() if k in ("ready", "running", "delayed")):
      time.sleep(0.05)
  stop.set()
  for t in threads:
      t.join()
  print(f"drained in {time.time() - start:.2f} s  outcomes {stats}")
  print("signals at end:", q.signals())
  for job_id in r.lrange("q:dead", 0, -1):
      print("dead letter:", r.hget(f"job:{job_id}", "payload"), "-", r.hget(f"job:{job_id}", "error"))

  # 4. Size the pool from the same numbers. Little's law: busy workers = arrival rate x service time.
  arrival_per_s, target_busy = 50, 0.7
  print("workers for 50 jobs/s at 70% busy:", math.ceil(arrival_per_s * SERVICE_S / target_busy))

  # $ python demo.py
  # accepted 20  rejected 10 (queue full)
  # claimed and abandoned: {"n": 0, "text": "review 0"}
  # signals before the pool starts: {'ready': 19, 'running': 1, 'delayed': 0, 'dead': 0, 'oldest_age_s': 0.0}
  # rescued 1 job(s) from an expired lease
  # drained in 1.58 s  outcomes {'done': 18, 'retry': 7, 'dead': 2}
  # signals at end: {'ready': 0, 'running': 0, 'delayed': 0, 'dead': 2, 'oldest_age_s': 0.0}
  # dead letter: {"n": 17, "text": "boom"} - ValueError: cannot parse input
  # dead letter: {"n": 3, "text": "boom"} - ValueError: cannot parse input
  # workers for 50 jobs/s at 70% busy: 8
  # The counts repeat on every run. The drain time varies (about 1.4 to 1.7 s in our runs), and so can
  # the order of the two dead letters and oldest_age_s.
guided_exercise: >
  Run demo.py and account for every number. Ten of thirty requests were refused at submit time, so the queue
  never held more than 20. Job 0 was claimed by a worker that "died"; about a second later its lease
  expired and the housekeeper put it back, and it then succeeded. The 7 retries are 2 for each of the two
  poison jobs (3 and 17) plus 1 each for jobs 5, 10 and 15; job 0 would have failed on its first attempt but
  that attempt was the abandoned one. Both poison jobs reached the dead-letter list with their error.
  Now break it on purpose: change `lease_s=1.0` to `lease_s=0.05`, shorter than the 100 ms a job takes, and
  run again. Leases expire while workers are still busy, so the same jobs run on several workers at once. In
  our runs the 20 jobs produced 51 to 53 "done" outcomes and 30 to 32 dead-letter entries, many of them for
  jobs that had also completed; your numbers will differ, but they will be far from 18 done and 2 dead.
  A lease must be longer than the slowest normal job, or renewed while the job runs.
independent_exercise: >
  Fix the duplicate problem the short lease exposed. Make `complete` and `fail` fenced: they act only if the
  job still holds its lease (check the result of ZREM, or do the whole step in one Lua script), and otherwise
  drop the result and count a "lost lease". Add `renew(job_id)` that a worker calls every lease_s / 3 seconds
  during long jobs. Then make the work itself idempotent by writing the result under a key that includes the
  job id, with SET NX, as in the background-jobs lesson. Re-run with `lease_s=0.05`: the 18 good jobs should
  now give exactly 18 stored results, and the dead-letter list should hold only the two poison jobs.
quiz:
  - id: q.paiadv.5
    stem: Why does `submit` check the queue depth and push the job inside one Lua script instead of calling LLEN and then LPUSH from Python?
    options: ["Lua is faster than Python", "LLEN does not work on lists", "Redis requires scripts for LPUSH", "With many API processes, two could both read 19 and both push, overshooting the limit; the script runs atomically so that cannot happen"]
    answer: 3
    explanation: A check followed by a separate write is a race. Redis runs a script without letting other clients act in between.
  - id: q.paiadv.6
    stem: A worker process is killed by the out-of-memory killer halfway through a job. What happens to the job in this design?
    options: ["It is lost, because it was already removed from the ready list", "Its lease expires, the housekeeper moves it back to the ready list, and another worker runs it; if it has used all its attempts it goes to the dead-letter list instead", "Redis notices the dead TCP connection and restarts the job at once", "It stays in the leases set forever"]
    answer: 1
    explanation: The lease records who has a job until when. Counting attempts at claim time means a job that keeps killing workers also ends in the dead-letter list instead of looping.
  - id: q.paiadv.7
    stem: The queue is full and the API must refuse a new job. Which response is best?
    options: ["503 with a Retry-After header, so clients back off instead of retrying at once", "200 with an empty result", "Accept it anyway and let the queue grow", "400 Bad Request"]
    answer: 0
    explanation: Refusing early protects the workers and memory, and Retry-After tells well-behaved clients when to try again. The request was fine, so it is not a 4xx client error.
  - id: q.paiadv.8
    stem: Jobs arrive at 50 per second and each takes 0.1 s of one worker's time. You want workers busy about 70% of the time. How many workers do you need?
    options: ["5", "50", "8", "70"]
    answer: 2
    explanation: Little's law gives 50 x 0.1 = 5 busy workers on average. At 70% target utilisation that is 5 / 0.7 = 7.1, rounded up to 8.
assignment: >
  Put the queue behind a FastAPI service: `POST /jobs` returns 202 with the job id (or 503 with Retry-After
  from `QueueFull`), `GET /jobs/{id}` returns status and result, and workers run as a separate process
  started from the same image. Export ready depth, oldest job age, running jobs and dead-letter count as
  metrics, and write down the autoscaling rule and the alert thresholds you would use.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Reliable hand-off

A plain list pop loses the job if the worker dies after the pop. Here a job is always in exactly one place:
the ready list, the leases set (running, with a deadline), the delayed set (waiting for a retry) or the
dead-letter list, and each move between them is one atomic Lua script or one MULTI/EXEC pipeline. This
gives at-least-once delivery, not exactly-once: a worker that is slow rather than dead can finish after its
job was handed to someone else, so results must be fenced and the work idempotent. The scripts touch
`job:<id>` keys that are not passed in KEYS, which is fine on one Redis server but not on Redis Cluster.
Redis Streams with consumer groups, or a broker such as RabbitMQ or SQS, give you similar guarantees
ready-made; this lesson builds it by hand so you can see each one.

## Retries and dead letters

Retry only what can succeed later: timeouts, 429 and 5xx from a model provider, a busy GPU. Wait longer
after each failure (exponential backoff) and pick a random delay up to that limit (full jitter), so a
thousand failed jobs do not all retry in the same millisecond. Count attempts when a job is claimed, not
when it fails, so a job that crashes its worker is still counted. A job that uses up its attempts goes to
the dead-letter list with its last error; alert when that list grows, fix the cause, then replay it.

## Backpressure and scaling signals

An unbounded queue only moves the outage: memory fills, and jobs finish long after anyone wants them.
Refuse work above a fixed depth with 503 and Retry-After, and drop or expire jobs whose results are no
longer useful. Scale workers on the age of the oldest waiting job and on queue depth per worker, not on CPU,
because a GPU-bound or rate-limited worker can be idle on CPU while the queue grows. Little's law (busy
workers = arrival rate x time per job) gives the starting pool size; scale down slowly, since model workers
are slow to start and load.
