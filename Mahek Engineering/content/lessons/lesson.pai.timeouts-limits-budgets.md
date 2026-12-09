---
id: lesson.pai.timeouts-limits-budgets
title: Timeouts, rate limits and budgets with alerts
type: text
track: ai-engineering
topics: [Cost and latency, Observability]
est_min: 50
objectives:
  - Give each user request one deadline and pass each model call the time that is left as its timeout.
  - Limit how fast one user or feature can call the model with a token bucket, and answer 429 when the limit is hit.
  - Track daily spend per feature with alerts at fixed thresholds and a hard stop, counting money in whole units instead of floats.
prerequisites: [lesson.pai.cost-latency-metrics, lesson.ai.llm-apis.errors-retries-streaming]
real_world: >
  A loop that calls a model by mistake, a script hammering an endpoint, or a provider slowdown can run up a
  large bill or tie up every worker within minutes. Production AI features defend themselves with the same
  tools as any backend: deadlines, rate limits and budgets, plus alerts that tell a person before the money
  or the patience runs out.
visual: |
  request deadline 10 s:  [ call 1: timeout 8 s, took 7 s ][ call 2: timeout 3 s ][ call 3: no time left → stop ]

  token bucket (1/s, burst 3):  ●●● ──► 5 requests at once: ✓ ✓ ✓ ✗ ✗ ──► 2 s later: ✓ ✓ ✗

  daily budget $5.00:  ███████████░░░░  50% alert ── 80% alert ── 100% alert + stop (or cheaper model)
visual_alt: >
  First, a request has a 10 second deadline: the first call gets an 8 second timeout and takes 7 seconds,
  the second gets only the 3 seconds left, and a third call is stopped because no time is left. Second, a
  token bucket refilling one token per second with room for three allows three of five simultaneous
  requests, and two seconds later allows two more and refuses the third. Third, a daily budget of 5 dollars
  sends alerts at 50, 80 and 100 percent and stops spending at 100 percent.
visual_caption: Deadlines bound waiting, rate limits bound speed, budgets bound money.
references:
  - {resource: redis-learn, role: primary, note: "Shared counters with expiry in Redis let several app processes enforce the same rate limit and budget."}
  - {resource: prometheus-overview, role: secondary, note: "Alerting rules on spend and latency metrics are the hosted version of the alerts written by hand here."}
walkthrough: |
  # limits.py    python limits.py    (standard library only)
  import logging
  import time

  logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
  log = logging.getLogger("limits")


  class Deadline:
      """One time limit for the whole user request; each step gets what is left."""

      def __init__(self, seconds: float, clock=time.monotonic):
          self.clock, self.end = clock, clock() + seconds

      def timeout_for(self, step_max: float) -> float:
          left = self.end - self.clock()
          if left <= 0.05:
              raise TimeoutError("request deadline passed")
          return min(step_max, left)          # pass this as the SDK timeout for the call


  class TokenBucket:
      """Allow `rate` requests per second on average, with bursts up to `capacity`."""

      def __init__(self, rate: float, capacity: int, clock=time.monotonic):
          self.rate, self.capacity, self.clock = rate, capacity, clock
          self.tokens, self.last = float(capacity), clock()

      def allow(self) -> bool:
          now = self.clock()
          self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)
          self.last = now
          if self.tokens >= 1:
              self.tokens -= 1
              return True
          return False                         # answer 429 Too Many Requests, with Retry-After


  class Budget:
      """Daily spend for one feature, with alerts at fixed fractions and a hard stop."""

      def __init__(self, limit_usd: float, alert=log.warning, thresholds=(0.5, 0.8, 1.0)):
          self.limit = round(limit_usd * 1_000_000)          # whole micro-dollars, not floats
          self.alert, self.spent = alert, 0
          self.pending = sorted(thresholds)    # each alert fires once per day

      def can_spend(self) -> bool:
          return self.spent < self.limit

      def record(self, usd: float) -> None:
          self.spent += round(usd * 1_000_000)
          while self.pending and self.spent >= self.pending[0] * self.limit:
              t = self.pending.pop(0)
              self.alert(f"budget {t:.0%} reached: ${self.spent / 1e6:.2f} of ${self.limit / 1e6:.2f}")


  class FakeClock:                             # lets the demo and tests move time by hand
      def __init__(self):
          self.now = 0.0

      def __call__(self) -> float:
          return self.now


  if __name__ == "__main__":
      clock = FakeClock()

      deadline = Deadline(10, clock=clock)
      print("call 1 timeout", deadline.timeout_for(8))
      clock.now += 7                           # the first call took 7 s
      print("call 2 timeout", deadline.timeout_for(8))
      clock.now += 3
      try:
          deadline.timeout_for(8)
      except TimeoutError as e:
          print("call 3:", e)

      bucket = TokenBucket(rate=1, capacity=3, clock=clock)    # 1 request/s, bursts of 3
      results = []
      for _ in range(5):                       # 5 requests at the same instant
          results.append(bucket.allow())
      clock.now += 2                           # 2 s later, 2 tokens have refilled
      results += [bucket.allow(), bucket.allow(), bucket.allow()]
      print("allowed:", results)

      budget = Budget(limit_usd=5.00)
      served = blocked = 0
      for _ in range(1200):                    # requests at an assumed $0.005 each
          if budget.can_spend():
              budget.record(0.005)
              served += 1
          else:
              blocked += 1                     # or switch to a cheaper model, or queue for later
      print(f"served {served}, blocked {blocked}, spent ${budget.spent / 1e6:.2f}")

  # $ python limits.py
  # call 1 timeout 8
  # call 2 timeout 3.0
  # call 3: request deadline passed
  # allowed: [True, True, True, False, False, True, True, False]
  # WARNING budget 50% reached: $2.50 of $5.00
  # WARNING budget 80% reached: $4.00 of $5.00
  # WARNING budget 100% reached: $5.00 of $5.00
  # served 1000, blocked 200, spent $5.00
guided_exercise: >
  Run `python limits.py` and match each printed line to the picture above. Then see why the budget counts
  whole micro-dollars: in a Python shell add 0.005 to 0.0 a thousand times; the result is
  4.999999999999916, just under 5. In our run, a float version of `Budget` served 1,001 requests instead of
  1,000 for the same reason. Next change the bucket's `capacity` to 5: all five simultaneous requests are
  allowed, and two seconds later two more are, then the next is refused. Finally pass a real limit into the
  SDK: `client.with_options(timeout=deadline.timeout_for(8)).messages.create(...)`. When that time runs out the
  SDK raises `anthropic.APITimeoutError`, a subclass of `APIConnectionError`.
independent_exercise: >
  Write pytest tests for all three classes using `FakeClock`: a deadline that runs out, a bucket that refills
  at the right rate and never goes above its capacity, and a budget whose alerts fire exactly once each. Then
  give `Budget` a `reset_if_new_day(today)` method and a downgrade mode: above 80% the feature switches to the
  smaller model instead of stopping, and the test checks which model was chosen.
quiz:
  - id: q.paicost.9
    stem: A request has a 10 second deadline and its first model call took 7 seconds. What timeout should the second call get?
    options: ["The SDK default of several minutes", "The same 8 seconds as the first", "At most the 3 seconds that are left", "No timeout, so it can finish"]
    answer: 2
    explanation: The user waits for the whole request. Each step can only use the time that is left.
  - id: q.paicost.10
    stem: What does a token bucket with rate 1 per second and capacity 3 allow?
    options: ["Exactly one request per second, never more", "Bursts of up to 3 requests, then 1 per second on average", "3 requests per second always", "Unlimited requests after a pause"]
    answer: 1
    explanation: The capacity allows a short burst; the refill rate sets the long-run average.
  - id: q.paicost.11
    stem: Why does the budget count spend in whole micro-dollars?
    options: ["It is faster", "Adding many small float amounts drifts slightly, so a limit check can let an extra request through", "Providers bill in micro-dollars", "Floats cannot be negative"]
    answer: 1
    explanation: Floats cannot store 0.005 exactly. Integers in a small unit keep money totals exact.
  - id: q.paicost.12
    stem: Why send alerts at 50% and 80% of the daily budget, not only at 100%?
    options: ["To use more alerts", "So a person can react while there is still budget left, for example to a bug that is calling the model in a loop", "Because the provider requires it", "To lower the price"]
    answer: 1
    explanation: An alert only at the limit comes when the feature is already stopping. Earlier alerts give time to act.
assignment: >
  Add a request deadline, a per-user rate limit and a per-feature daily budget with 50%, 80% and 100% alerts
  to your AI feature. Return 429 with a Retry-After header when the rate limit is hit, and decide whether the
  feature stops or switches to a smaller model at the budget limit. Test each with a fake clock.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Timeouts and deadlines

SDK defaults are generous, often minutes, because some calls are long. Your user is not that patient.
Decide how long one user request may take, and give each model call only the time that is left, with fewer
retries when time is short. Retries happen inside the timeout you set per attempt, so the total wait can be
several timeouts long; the deadline is what caps it. When the deadline passes, stop and return a clear
message instead of starting another call.

## Rate limits

Providers limit you per minute in requests and tokens, and answer 429 when you go over. Put your own,
smaller limits in front of them, per user and per feature, so one heavy user or a buggy script cannot use
the whole quota. A token bucket allows short bursts and a steady average. Answer 429 with a `Retry-After`
header when it says no. With several app processes, keep the counters in a shared store such as Redis.

## Budgets and alerts

Keep a running total of spend per feature per day from the costs you already log. Alert at fixed
thresholds such as 50%, 80% and 100%, once each, to a place people watch. At the limit, stop, queue the work
for later, or switch to a cheaper model; choose in advance, because a budget with no action is only a
report. Count money in whole small units, not floats, and remember the provider's own spend limits as a
last line of defence.
