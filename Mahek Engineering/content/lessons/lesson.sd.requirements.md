---
id: lesson.sd.requirements
title: Functional and non-functional requirements
type: text
track: system-design
topics: [Requirements gathering]
est_min: 40
objectives:
  - Separate what a system must do (functional requirements) from how well it must do it (non-functional requirements).
  - Turn vague qualities such as "fast" and "always up" into numbers you can check, such as a p99 latency and an availability target.
  - Work out a downtime budget and see how availability falls when a request needs several parts in a row.
prerequisites: [lesson.backend.deploy.logs-health-metrics]
real_world: >
  Most design mistakes start before any box is drawn: the team builds for the wrong load, promises an
  availability nobody can pay for, or forgets that some data must never be lost. Writing requirements down as
  short lists, with numbers on the quality ones, is how teams agree on what "done" means and which trade-offs
  are allowed.
visual: |
  "Users can post and read short notes"
           │
     ┌─────┴──────────────────────────┐
     ▼                                ▼
  FUNCTIONAL (what it does)        NON-FUNCTIONAL (how well)
  - create a note                  - p99 read latency < 200 ms
  - read a note by id              - 99.9% available per month
  - list a user's notes            - no acknowledged write is lost
                                   - 10M daily users (see estimation)
     │                                │
     └──────── OUT OF SCOPE ──────────┘
               - search, comments, admin tools (say so out loud)
visual_alt: >
  A one-line product idea splits into two lists. Functional requirements name actions: create a note, read a
  note, list a user's notes. Non-functional requirements give measurable qualities: p99 read latency under
  200 ms, 99.9% monthly availability, no lost writes, and the expected number of users. Below both lists, an
  out-of-scope list names features deliberately left out.
visual_caption: Functional requirements are verbs; non-functional requirements are numbers; scope is what you agree not to build.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Pick any early video in the playlist that walks through a design from requirements; notice how long the requirements step takes."}
  - {resource: yt-chai-system-design, role: supplementary, note: "System design basics in Hindi; use it alongside this lesson."}
walkthrough: |
  # Non-functional requirements become numbers you can check.
  import math

  MINUTES_PER_MONTH = 30 * 24 * 60        # assumption: a 30-day month


  def downtime_budget_minutes(availability: float) -> float:
      """Minutes per month the system may be down and still meet the target."""
      return MINUTES_PER_MONTH * (1 - availability)


  def in_series(*parts: float) -> float:
      """Availability when a request needs every part to be up."""
      result = 1.0
      for p in parts:
          result *= p
      return result


  def in_parallel(replica: float, n: int) -> float:
      """Availability when any one of n independent replicas is enough."""
      return 1 - (1 - replica) ** n


  def percentile(samples: list[float], p: float) -> float:
      """Nearest-rank percentile: the value that p% of samples are at or below."""
      ordered = sorted(samples)
      rank = math.ceil(p / 100 * len(ordered))
      return ordered[rank - 1]


  for target in (0.99, 0.999, 0.9999):
      print(f"{target:.2%} available -> {downtime_budget_minutes(target):.1f} min down per month allowed")

  chain = in_series(0.999, 0.999, 0.999)   # app server, database and cache are all needed
  pair = in_parallel(0.99, 2)              # two copies, either can serve
  print(f"three 99.9% parts in series: {chain:.4%}")
  print(f"two 99% replicas in parallel: {pair:.4%}")

  # 100 measured request latencies in ms: most fast, a few slow
  latencies = [20] * 90 + [45] * 8 + [400, 900]
  mean = sum(latencies) / len(latencies)
  p50, p99 = percentile(latencies, 50), percentile(latencies, 99)
  print(f"mean {mean:.1f} ms, p50 {p50} ms, p99 {p99} ms")

  P99_TARGET_MS = 200                      # the non-functional requirement
  print("meets 'p99 under 200 ms':", p99 <= P99_TARGET_MS)

  assert round(downtime_budget_minutes(0.999), 1) == 43.2
  assert chain < 0.999 < pair
  assert mean < P99_TARGET_MS < p99        # the mean hides the slow tail
  print("all checks passed")

  # Output:
  # 99.00% available -> 432.0 min down per month allowed
  # 99.90% available -> 43.2 min down per month allowed
  # 99.99% available -> 4.3 min down per month allowed
  # three 99.9% parts in series: 99.7003%
  # two 99% replicas in parallel: 99.9900%
  # mean 34.6 ms, p50 20 ms, p99 400 ms
  # meets 'p99 under 200 ms': False
  # all checks passed
guided_exercise: >
  Run the script. Add a fourth part to the chain (a payment provider at 99.5%) and print the new availability
  and its downtime budget per month. Then change the latency list so that the p99 meets the 200 ms target
  without changing the mean much (for example make the 400 ms sample 150 ms). Explain in one sentence why the
  p99, not the mean, is the number users feel.
independent_exercise: >
  Pick a product you use daily, such as a food-delivery app. Write five functional requirements, five
  non-functional requirements with a number on each (latency percentile, availability, durability, freshness,
  expected users), and three items you would put out of scope. For each non-functional requirement, write one
  line on how you would measure it in production.
quiz:
  - id: q.sdreq.1
    stem: Which of these is a non-functional requirement?
    options: ["Users can upload a profile photo", "Users can delete their account", "Feed loads in under 300 ms for 99% of requests", "Admins can ban a user"]
    answer: 2
    explanation: It states how well the system behaves, with a number. The others are actions the system must support.
  - id: q.sdreq.2
    stem: A request needs the app server, the database and a cache, each 99.9% available and failing independently. Roughly how available is the request?
    options: ["99.9%", "Higher than 99.9%, because there are three parts", "About 99.7%, lower than any single part", "Exactly 99%"]
    answer: 2
    explanation: In series you multiply the availabilities. 0.999 cubed is about 0.997, so every extra required part costs availability.
  - id: q.sdreq.3
    stem: The mean latency is 35 ms but the p99 is 400 ms. What does that tell you?
    options: ["The system is fast for everyone", "About 1 request in 100 is very slow, and the mean hides it", "The p99 must be a measuring error", "The p50 must also be 400 ms"]
    answer: 1
    explanation: A few slow requests barely move the mean. Percentiles show the tail, which is what heavy users hit every day.
  - id: q.sdreq.4
    stem: Why write an "out of scope" list at the start of a design?
    options: ["To make the design document longer", "So everyone agrees what is not being built, and time goes to what matters", "Because out-of-scope features are never built", "It is required by REST"]
    answer: 1
    explanation: Scope is a decision. Saying it out loud avoids designing for features nobody asked for.
assignment: >
  Write a one-page requirements note for a small link-saving service (save a URL, list saved URLs, share a
  list). Include functional, non-functional (each with a number) and out-of-scope lists, and add the
  availability and downtime-budget numbers from the script for the target you choose.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Functional requirements

Functional requirements are the things a user or another system can do: create a note, read a note, list a
user's notes. Write them as short verbs. Ask which ones matter most, because a design usually optimises for
two or three core actions and keeps the rest simple. Agree on what is out of scope at the same time.

## Non-functional requirements

Non-functional requirements describe qualities: latency, availability, durability (no lost data),
consistency (how fresh a read must be), scale and cost. Each one only helps if it has a number and a way to
measure it. Use percentiles for latency, because the mean hides slow requests. Use availability per month
and turn it into a downtime budget, so everyone sees what 99.9% or 99.99% really costs.

## Requirements drive the design

The numbers decide the shape of the system. Every part a request depends on lowers availability, so
availability targets push you towards fewer hard dependencies and towards replicas. A strict freshness rule
limits caching. A durability rule means writes are acknowledged only after they are safely stored. When two
requirements conflict, write down which one wins.
