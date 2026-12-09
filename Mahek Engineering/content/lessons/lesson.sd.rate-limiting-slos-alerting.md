---
id: lesson.sd.rate-limiting-slos-alerting
title: Rate limiting, SLOs, monitoring and alerting
type: text
track: system-design
topics: [Reliability, Observability]
est_min: 55
objectives:
  - Build a per-client token-bucket rate limiter and answer with 429 and a Retry-After header.
  - Explain where a rate limiter sits and why its counters must be shared when there are many app servers.
  - Turn an SLO such as 99.9% of requests succeeding over 30 days into an error budget in minutes and in requests.
  - Alert on how fast the error budget is burning instead of on every error, and compute a burn rate in code.
prerequisites: [lesson.backend.deploy.logs-health-metrics]
real_world: >
  Public APIs limit how many requests each client may make, to stop one buggy script or abusive user from
  slowing the service for everyone. Teams that run services agree on service level objectives (SLOs) so
  "is it reliable enough?" has a number, and they page a person only when users are actually being hurt fast
  enough to matter, not for every error in the logs.
visual: |
  request ──► ┌──────────────── rate limiter ────────────────┐
              │ bucket for client-a: capacity 5, +1 token/s  │
              │ token left? ── yes ─► spend 1 ─► app ─► 200  │
              │             └─ no ──► 429 Retry-After: 1     │
              └──────────────────────────────────────────────┘
                       counters live in Redis when there are many app servers

  SLO 99.9% over 30 days  ──►  error budget = 0.1% of requests (43.2 min of full outage)

  burn rate = (errors / requests in the window) / 0.001
     1.0  -> budget lasts exactly 30 days      no page
    14.4+ over the last hour -> 2% of the month's budget gone in 1 h      page someone
visual_alt: >
  A request enters a rate limiter that keeps a token bucket per client with capacity five and one new token
  per second. If a token is left, one is spent and the request reaches the app, which returns 200. If not,
  the limiter returns 429 with Retry-After 1. The counters live in Redis when there are many app servers.
  Below, an SLO of 99.9 percent over 30 days gives an error budget of 0.1 percent of requests, or 43.2
  minutes of full outage. The burn rate is the error ratio divided by 0.001; at 1.0 the budget lasts exactly
  30 days and nobody is paged, at 14.4 or more over the last hour two percent of the month's budget is gone
  in one hour and someone is paged.
visual_caption: Rate limits protect the service from its clients; SLOs and burn-rate alerts tell you when the service is failing its users.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos on rate limiting in this playlist."}
  - {resource: prometheus-overview, role: primary, note: "How metrics are collected and queried; SLO alerts are usually built on these metrics."}
  - {resource: yt-chai-system-design, role: alternative, note: "System design concepts in Hindi, including rate limiting."}
walkthrough: |
  import math


  class TokenBucket:
      """Holds up to `capacity` tokens and gains `rate` tokens per second. Each request spends one."""
      def __init__(self, capacity, rate, now=0.0):
          self.capacity, self.rate = capacity, rate
          self.tokens, self.last = float(capacity), now

      def allow(self, now):
          self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)
          self.last = now
          if self.tokens >= 1:
              self.tokens -= 1
              return True, 0
          return False, math.ceil((1 - self.tokens) / self.rate)     # seconds until a token: Retry-After


  buckets = {}
  def handle(client, now):
      bucket = buckets.setdefault(client, TokenBucket(capacity=5, rate=1, now=now))
      ok, retry_after = bucket.allow(now)
      return 200 if ok else f"429 Retry-After: {retry_after}"

  burst = [handle("client-a", 0.0) for _ in range(7)]
  print("7 requests at t=0:", burst)
  later = [handle("client-a", 2.5) for _ in range(3)]
  print("3 requests at t=2.5:", later)
  print("client-b at t=2.5:", handle("client-b", 2.5))
  assert burst.count(200) == 5 and later.count(200) == 2 and handle("client-b", 2.5) == 200


  # SLOs and error budgets
  slo = 0.999                                     # 99.9% of requests succeed, over 30 days
  window_h = 30 * 24
  budget_min = (1 - slo) * window_h * 60
  requests = 50_000_000                           # assumption: requests in the 30-day window
  print(f"error budget: {budget_min:.1f} minutes of full outage, or {round((1 - slo) * requests):,} failed requests")

  page_at = 14.4                                  # a common paging threshold for the last hour

  def burn_rate(errors, total):
      """How many times faster than 'exactly on budget' we are failing."""
      return (errors / total) / (1 - slo)

  for errors, total in [(70, 70_000), (1_200, 70_000)]:
      rate = burn_rate(errors, total)
      hours_to_empty = window_h / rate
      page = rate >= page_at
      print(f"last hour: {errors} of {total} failed -> burn rate {rate:.1f}, "
            f"budget gone in {hours_to_empty:.0f} h, page: {page}")
  print(f"burn rate {page_at} for one hour spends {page_at / window_h:.0%} of the 30-day budget")
  assert round(budget_min, 1) == 43.2 and abs(burn_rate(70, 70_000) - 1) < 1e-9
  assert burn_rate(70, 70_000) < page_at < burn_rate(1_200, 70_000)

  # Output:
  # 7 requests at t=0: [200, 200, 200, 200, 200, '429 Retry-After: 1', '429 Retry-After: 1']
  # 3 requests at t=2.5: [200, 200, '429 Retry-After: 1']
  # client-b at t=2.5: 200
  # error budget: 43.2 minutes of full outage, or 50,000 failed requests
  # last hour: 70 of 70000 failed -> burn rate 1.0, budget gone in 720 h, page: False
  # last hour: 1200 of 70000 failed -> burn rate 17.1, budget gone in 42 h, page: True
  # burn rate 14.4 for one hour spends 2% of the 30-day budget
guided_exercise: >
  Run the program. Change the bucket to `capacity=10, rate=2` and predict the first two printed lists before
  you run it. Then change the SLO to 99.99%: the error budget drops to about 4.3 minutes a month, and the
  70-in-70,000 hour that was exactly on budget now burns at 10. Decide whether 99.99% is a sensible target
  for a service that depends on one database with planned maintenance windows.
independent_exercise: >
  Write a fixed-window limiter (at most N requests per calendar second) next to the token bucket and find a
  sequence of request times where the fixed window allows twice its limit within one second (around a window
  boundary) while the token bucket does not. Then write `should_page(long_rate, short_rate)` that pages only
  when both the 1-hour and the 5-minute burn rates are above 14.4, and assert that a short spike that has
  already ended does not page.
quiz:
  - id: q.sdrel.9
    stem: A token bucket has capacity 5 and gains 1 token per second. It is full at t=0 and a client sends 7 requests at once. How many are allowed?
    options: ["7", "5", "1", "0"]
    answer: 1
    explanation: The bucket allows a burst up to its capacity; the other 2 get 429 until tokens refill.
  - id: q.sdrel.10
    stem: Four app servers each keep their own in-memory limiter of 100 requests per minute per client. What limit does a client really get?
    options: ["100 per minute", "Up to about 400 per minute, depending on how the load balancer spreads requests", "25 per minute", "Unlimited"]
    answer: 1
    explanation: Each server counts separately. Keep the counters in a shared store such as Redis for one real limit.
  - id: q.sdrel.11
    stem: What is the error budget of a 99.9% availability SLO over 30 days, as full-outage time?
    options: ["4.3 minutes", "43.2 minutes", "7.2 hours", "1 day"]
    answer: 1
    explanation: 0.1% of 30 days is 0.001 x 43,200 minutes = 43.2 minutes.
  - id: q.sdrel.12
    stem: Why alert on error-budget burn rate instead of on every 500 error?
    options: ["500 errors cannot be counted", "A few errors are expected and within the SLO; burn rate pages only when users are hurt fast enough to threaten the objective", "Burn rate alerts never fire", "It removes the need for logs"]
    answer: 1
    explanation: Paging on every error trains people to ignore pages. Page on symptoms that matter, at a rate that matters.
assignment: >
  Add a per-API-key token-bucket limit to your bookmarks API as FastAPI middleware, keep the bucket state in
  Redis, and return 429 with `Retry-After`. Write an SLO for the list endpoint (success rate and a latency
  target), expose the counts it needs at `/metrics`, and write the burn-rate alert rule you would page on.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Rate limiting

A rate limiter caps how fast each client (API key, user or IP address) can make requests. The token bucket
is the common choice: it allows short bursts up to the bucket size and a steady rate after that. Leaky
buckets, fixed windows and sliding windows are alternatives with different burst behaviour. Answer with 429
Too Many Requests and a Retry-After header so well-behaved clients back off. With several app servers the
counters must be shared, usually in Redis, or each server enforces its own separate limit.

## SLIs, SLOs and error budgets

A service level indicator (SLI) is a measurement users feel: the share of requests that succeed, or that
finish under 300 ms. A service level objective (SLO) is the target for it over a window, such as 99.9% over
30 days. The rest, 0.1%, is the error budget: failures you can afford. While budget is left, ship changes;
when it is nearly spent, slow down and fix reliability. An SLA is a contract with consequences, and it is
usually looser than the internal SLO.

## Monitoring and alerting

Collect request counts, error counts and latency histograms per endpoint (see the lesson on logs, health
checks and metrics). Dashboards are for looking; alerts are for waking someone, so alert on symptoms users
feel, not on every cause. The burn rate says how fast the budget is going: 1 means it lasts exactly the
window. A common setup pages when the last hour burns at 14.4 or more (2% of a 30-day budget in an hour) and
a short window confirms it is still happening, and opens a ticket for slower burns.
