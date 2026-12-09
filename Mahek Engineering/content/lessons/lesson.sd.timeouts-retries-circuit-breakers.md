---
id: lesson.sd.timeouts-retries-circuit-breakers
title: Failure modes, timeouts, retries and circuit breakers
type: text
track: system-design
topics: [Reliability, Distributed systems]
est_min: 50
objectives:
  - Name the common ways a call to another service fails, including the slow call that never returns.
  - Put a timeout on every network call and a total time budget on every retry loop.
  - Retry only transient failures, with exponential backoff and jitter, and show with code why jitter matters.
  - Build a circuit breaker with closed, open and half-open states and explain how it protects both sides.
prerequisites: [lesson.ai.llm-apis.errors-retries-streaming]
real_world: >
  Any service that calls a database, a payment provider or another internal service will see those calls
  fail: connections drop, deploys restart servers, a dependency gets overloaded. The dangerous failures are
  often not errors but slow calls, which tie up threads and connections until the caller fails too. Timeouts,
  careful retries and circuit breakers are the standard tools that stop one sick dependency from taking down
  everything that depends on it.
visual: |
  caller ──call──► dependency
     │ timeout (for example 2 s): never wait forever
     │
     ├─ transient error (timeout, 503, reset)? ──► retry after random(0, base·2ⁿ)
     │                                              stop at max attempts or time budget
     └─ permanent error (400, 404)? ──► do not retry

  circuit breaker
              3 failures in a row             10 s have passed
     CLOSED ─────────────────────► OPEN ─────────────────────► HALF_OPEN
       ▲                            ▲   calls fail fast here       │
       │                            └────── trial call fails ──────┤
       └─────────────────────────────────── trial call succeeds ───┘
visual_alt: >
  A caller calls a dependency with a timeout, for example two seconds. Transient errors are retried after a random wait
  that grows exponentially, until a maximum number of attempts or a time budget; permanent errors are not
  retried. Below, a circuit breaker moves from closed to open after three failures in a row, fails calls
  fast while open, moves to half-open after ten seconds, and returns to closed if the trial call succeeds
  or to open if it fails.
visual_caption: Timeouts bound each wait, backoff with jitter spreads retries out, and the breaker stops calling a dependency that is down.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos on fault tolerance and handling failures in this playlist."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same ideas explained in Hindi."}
  - {resource: high-scalability, role: further, note: "Read a few outage write-ups and note how often retries or missing timeouts made things worse."}
walkthrough: |
  import random
  from collections import Counter


  class TransientError(Exception):
      """A failure worth retrying: a timeout, a 503, a dropped connection."""


  def backoff_delays(attempts, base=0.1, cap=2.0, rng=None):
      """Exponential backoff with 'full jitter': wait a random time between 0 and base * 2**n (capped)."""
      rng = rng or random.Random()
      return [rng.uniform(0, min(cap, base * 2 ** n)) for n in range(attempts - 1)]


  def call_with_retries(fn, attempts, budget, rng, sleep):
      """Try up to `attempts` times, but never wait longer than `budget` seconds in total."""
      waited = 0.0
      delays = backoff_delays(attempts, rng=rng)
      for n in range(attempts):
          try:
              return fn()
          except TransientError:
              if n == attempts - 1 or waited + delays[n] > budget:
                  raise
              sleep(delays[n])
              waited += delays[n]


  class CircuitBreaker:
      """CLOSED: calls pass. After `threshold` failures in a row: OPEN, calls fail fast.
      After `reset_after` seconds: HALF_OPEN, one trial call decides CLOSED or OPEN again."""
      def __init__(self, threshold, reset_after, clock):
          self.threshold, self.reset_after, self.clock = threshold, reset_after, clock
          self.state, self.failures, self.opened_at = "CLOSED", 0, 0.0

      def call(self, fn):
          if self.state == "OPEN":
              if self.clock() - self.opened_at < self.reset_after:
                  raise RuntimeError("circuit open: failing fast")
              self.state = "HALF_OPEN"
          try:
              result = fn()
          except TransientError:
              self.failures += 1
              if self.state == "HALF_OPEN" or self.failures >= self.threshold:
                  self.state, self.opened_at = "OPEN", self.clock()
              raise
          self.state, self.failures = "CLOSED", 0
          return result


  # 1) A dependency that fails twice, then works
  calls, slept = [], []
  def flaky():
      calls.append(1)
      if len(calls) <= 2:
          raise TransientError("503")
      return "200 OK"

  result = call_with_retries(flaky, attempts=4, budget=1.0, rng=random.Random(1), sleep=slept.append)
  print("result:", result, "after", len(calls), "calls; waited", [round(s, 3) for s in slept])
  assert result == "200 OK" and len(calls) == 3 and sum(slept) <= 1.0

  # 2) Why jitter: 1000 clients fail at the same moment and retry once
  rng = random.Random(7)
  no_jitter = Counter(int(0.4 / 0.1) for _ in range(1000))                      # all wait exactly 0.4 s
  jitter = Counter(int(rng.uniform(0, 0.4) / 0.1) for _ in range(1000))         # spread over 0..0.4 s
  print("busiest 100 ms slot without jitter:", max(no_jitter.values()), "clients")
  print("busiest 100 ms slot with jitter:   ", max(jitter.values()), "clients")
  assert max(no_jitter.values()) == 1000 and max(jitter.values()) < 300

  # 3) Circuit breaker on a dependency that is down, then recovers
  class Clock:
      now = 0.0
      def __call__(self):
          return self.now

  clock, down = Clock(), True
  def dependency():
      if down:
          raise TransientError("timeout")
      return "ok"

  cb, log = CircuitBreaker(threshold=3, reset_after=10, clock=clock), []
  for t in [0, 1, 2, 3, 4, 12, 13, 25]:
      clock.now = t
      if t == 25:
          down = False                        # the dependency has recovered
      try:
          log.append((t, cb.call(dependency), cb.state))
      except (TransientError, RuntimeError) as e:
          log.append((t, type(e).__name__, cb.state))
  for row in log:
      print(row)
  assert [s for _, _, s in log] == ["CLOSED", "CLOSED", "OPEN", "OPEN", "OPEN", "OPEN", "OPEN", "CLOSED"]
  assert log[3][1] == "RuntimeError"          # failed fast without calling the dependency

  # Output:
  # result: 200 OK after 3 calls; waited [0.013, 0.169]
  # busiest 100 ms slot without jitter: 1000 clients
  # busiest 100 ms slot with jitter:    277 clients
  # (0, 'TransientError', 'CLOSED')
  # (1, 'TransientError', 'CLOSED')
  # (2, 'TransientError', 'OPEN')
  # (3, 'RuntimeError', 'OPEN')
  # (4, 'RuntimeError', 'OPEN')
  # (12, 'TransientError', 'OPEN')
  # (13, 'RuntimeError', 'OPEN')
  # (25, 'ok', 'CLOSED')
guided_exercise: >
  Run the program. In part 1, change `budget=1.0` to `budget=0.05` and run again: the second wait no longer
  fits the budget, so the call raises instead of waiting. In part 2, change the retry window from 0.4 s to
  1.6 s and see the busiest slot shrink further. In part 3, add the times 26 and 27 to the loop and confirm
  the breaker stays closed while the dependency is healthy.
independent_exercise: >
  Combine the two tools: write `protected_call(fn, breaker, ...)` that retries through the circuit breaker
  but stops retrying at once when the breaker is open (a `RuntimeError`), because waiting and retrying
  against an open breaker only wastes the budget. Add a list of status codes that are retryable (408, 429,
  500, 502, 503, 504) and assert that a 400 is never retried.
quiz:
  - id: q.sdrel.1
    stem: An HTTP client call has no timeout and the other service hangs. What is the risk?
    options: ["None; the call fails quickly by itself", "Each request waits indefinitely, holding a worker and a connection, until the caller runs out of both", "The other service restarts", "The response is cached"]
    answer: 1
    explanation: A hung call is worse than an error. Set a timeout on every network call.
  - id: q.sdrel.2
    stem: Which failure should be retried?
    options: ["400 Bad Request", "404 Not Found", "503 Service Unavailable", "422 validation error"]
    answer: 2
    explanation: 503 is usually temporary. The other three will fail the same way every time.
  - id: q.sdrel.3
    stem: 1,000 clients fail at the same moment and all retry after exactly 400 ms. Why add jitter?
    options: ["To make each retry faster", "Without it they all hit the recovering service in the same instant; random waits spread the load", "Jitter reduces the number of retries to one", "Jitter is required by HTTP"]
    answer: 1
    explanation: The walkthrough measured 1,000 clients in one 100 ms slot without jitter and 277 with it.
  - id: q.sdrel.4
    stem: A circuit breaker is OPEN. What happens to a call?
    options: ["It is sent to the dependency with a longer timeout", "It fails immediately without calling the dependency, until the reset time has passed", "It is queued until the dependency recovers", "It retries three times"]
    answer: 1
    explanation: Failing fast protects the caller's resources and gives the dependency room to recover.
assignment: >
  Your bookmarks API fetches page titles from other websites. Give that fetch a connect and read timeout,
  retry only transient failures with backoff and jitter inside a two second budget, and wrap it in a
  circuit breaker per host. Write tests with a fake fetcher and a fake clock for each path: success after
  retries, budget exhausted, a 404 not retried, and the breaker opening and closing.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## How calls fail

A call to another service can fail fast (connection refused, a 503), fail slowly (it times out), or
succeed slowly. It can also succeed on the other side while the reply is lost, so you do not know whether
the work happened. Slow calls are the most dangerous: each one holds a worker, a connection and memory, and
when they pile up the caller stops answering too. That is how one failing dependency spreads into an outage.

## Timeouts and retries

Every network call needs a timeout, set from what the caller can afford, not from how long the dependency
usually takes. Retry only failures that may succeed next time (timeouts, connection resets, 429, 502, 503),
and only operations that are safe to repeat: reads, or writes made idempotent with a request id. Wait longer
after each attempt (exponential backoff), add randomness (jitter) so clients do not retry in step, cap the
number of attempts and the total time, and retry at one layer only; retries at every layer multiply.

## Circuit breakers

When a dependency is clearly down, retrying every request only adds load to it. A circuit breaker counts
recent failures. Past a threshold it opens and fails calls immediately, often with a fallback such as a
cached value or a reduced feature. After a cool-down it lets one trial call through: success closes it,
failure opens it again. Pair it with timeouts and bulkheads (separate connection pools per dependency) so
one slow dependency cannot use up everything.
