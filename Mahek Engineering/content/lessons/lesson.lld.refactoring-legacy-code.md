---
id: lesson.lld.refactoring-legacy-code
title: Refactoring legacy code safely
type: text
track: lld
topics: [Design patterns, SOLID, Testing]
est_min: 55
objectives:
  - Pin the current behaviour of untested code with characterisation tests over a grid of inputs, including outputs and side effects, before changing anything.
  - Find hidden inputs such as the clock and globals, and add a seam (a parameter with a default) that lets a test control them without changing any caller.
  - Refactor in small steps toward a pattern (here, a strategy per shipping zone), re-running the pin after every step.
  - Tell a refactor (behaviour unchanged) from a behaviour change, and handle suspected bugs as separate, deliberate changes.
prerequisites: [lesson.lld.single-responsibility-open-closed, lesson.lld.behavioural-strategy-observer-state]
real_world: >
  Most professional work is changing code that already exists, often without tests, written by someone who
  has left. Rewrites from scratch tend to lose the hundred small rules nobody wrote down, and "quick
  clean-ups" quietly change numbers that invoices, reports or other teams depend on. Characterisation tests
  and seams let you change the structure of such code while proving that its behaviour, including its odd
  parts, stayed the same.
visual: |
  1. pin           2. seam                  3. small steps                 4. change behaviour (separately)
  grid of inputs   now=datetime.now()  ──►  extract Parcel                 truncation -> rounding?
  ──► legacy ──►   now=None default         Domestic / Partner /           a new, reviewed change
  outputs + audit  (callers unchanged)      International strategies       with its own test
  = fingerprint                             re-run pin after EACH step     and a note to users
        ▲                                            │
        └──────────── same fingerprint? ─────────────┘   no -> undo the last step
visual_alt: >
  Four steps from left to right. First, run the legacy code over a grid of inputs and record outputs and
  side effects as a fingerprint. Second, add a seam: the hidden clock becomes a parameter with a default, so
  callers do not change. Third, refactor in small steps, extracting a Parcel value object and one strategy per
  shipping zone, and re-run the pin after each step; if the fingerprint differs, undo the last step. Fourth,
  any behaviour change, such as rounding instead of truncating, is a separate reviewed change with its own
  test.
visual_caption: First make the behaviour visible and fixed, then change the shape, then and only then change the behaviour.
references:
  - {resource: refactoring-guru-python, role: primary, note: "Read the strategy pattern page; the target design here is a strategy per zone."}
  - {resource: pytest-docs, role: supplementary, note: "Look up parametrize, which turns a grid of inputs into many named test cases."}
  - {resource: yt-gauravsen-lld, role: further, note: "Use the videos in this playlist on design patterns for more examples of the target shapes."}
walkthrough: |
  # Refactoring legacy code safely: pin behaviour, add a seam, then change the structure.
  # Run: python3 legacy_refactor.py
  import hashlib
  import itertools
  import json
  from dataclasses import dataclass
  from datetime import datetime
  from typing import Callable, Protocol

  # ===================== the legacy code (do not "fix" it yet) =====================
  AUDIT: list[str] = []          # global side effect other code reads


  def shipping_cost(weight_kg, country, member, express):
      now = datetime.now()                       # hidden input: makes tests depend on the day
      if country == "IN":
          if weight_kg <= 1:
              cost = 50
          else:
              cost = 50 + (weight_kg - 1) * 20
          if member:
              cost = cost * 0.9
      elif country in ("US", "UK"):
          cost = 400 + weight_kg * 120
          if express:
              cost = cost + 300
          if member and weight_kg > 5:
              cost = cost - 100
      else:
          cost = 900 + weight_kg * 200
          if express:
              cost = cost * 1.5
      if now.weekday() == 6 and country == "IN":  # Sunday surcharge, domestic only
          cost += 25
      cost = int(cost)                            # truncates; looks like a bug, but invoices depend on it
      AUDIT.append(f"{country}:{cost}")
      return cost


  # ===================== step 1: a seam for the hidden input =====================
  # Same function, one new parameter with a default, so every existing caller is unchanged.
  def shipping_cost_v1(weight_kg, country, member, express, now=None):
      now = now or datetime.now()
      if country == "IN":
          if weight_kg <= 1:
              cost = 50
          else:
              cost = 50 + (weight_kg - 1) * 20
          if member:
              cost = cost * 0.9
      elif country in ("US", "UK"):
          cost = 400 + weight_kg * 120
          if express:
              cost = cost + 300
          if member and weight_kg > 5:
              cost = cost - 100
      else:
          cost = 900 + weight_kg * 200
          if express:
              cost = cost * 1.5
      if now.weekday() == 6 and country == "IN":
          cost += 25
      cost = int(cost)
      AUDIT.append(f"{country}:{cost}")
      return cost


  # ===================== characterisation test: record what it does today =====================
  MONDAY, SUNDAY = datetime(2026, 3, 2, 12), datetime(2026, 3, 8, 12)
  GRID = list(itertools.product([0.5, 1, 1.5, 3, 5, 6, 12.25], ["IN", "US", "UK", "DE", ""],
                                [False, True], [False, True], [MONDAY, SUNDAY]))


  def snapshot(fn: Callable) -> str:
      """Run fn over every input in GRID; return a fingerprint of outputs and side effects."""
      AUDIT.clear()
      outputs = [fn(w, c, m, e, now) for w, c, m, e, now in GRID]
      blob = json.dumps({"outputs": outputs, "audit": AUDIT}, sort_keys=True)
      return hashlib.sha256(blob.encode()).hexdigest()[:16]


  GOLDEN = snapshot(shipping_cost_v1)            # pinned from the seamed legacy code
  print(f"pinned {len(GRID)} cases, fingerprint {GOLDEN}")


  # ===================== step 2..4: move toward a strategy per zone =====================
  @dataclass(frozen=True)
  class Parcel:
      weight_kg: float
      country: str
      member: bool
      express: bool


  class Zone(Protocol):
      def price(self, p: Parcel) -> float: ...


  class Domestic:
      def price(self, p: Parcel) -> float:
          cost = 50 if p.weight_kg <= 1 else 50 + (p.weight_kg - 1) * 20
          return cost * 0.9 if p.member else cost


  class Partner:
      def price(self, p: Parcel) -> float:
          cost = 400 + p.weight_kg * 120 + (300 if p.express else 0)
          return cost - 100 if p.member and p.weight_kg > 5 else cost


  class International:
      def price(self, p: Parcel) -> float:
          cost = 900 + p.weight_kg * 200
          return cost * 1.5 if p.express else cost


  ZONES: dict[str, Zone] = {"IN": Domestic(), "US": Partner(), "UK": Partner()}


  def shipping_cost_v2(weight_kg, country, member, express, now=None, audit=None):
      now = now or datetime.now()
      audit = AUDIT if audit is None else audit
      parcel = Parcel(weight_kg, country, member, express)
      cost = ZONES.get(country, International()).price(parcel)
      if now.weekday() == 6 and country == "IN":
          cost += 25
      cost = int(cost)
      audit.append(f"{country}:{cost}")
      return cost


  # ===================== check every step against the pin =====================
  def legacy_ignoring_now(w, c, m, e, now):
      return shipping_cost(w, c, m, e)            # cannot be told the date: reads the real clock


  for name, fn in [("legacy", legacy_ignoring_now), ("v1 seam", shipping_cost_v1), ("v2 strategies", shipping_cost_v2)]:
      print(f"{name:14} matches the pin: {snapshot(fn) == GOLDEN}")
  assert snapshot(shipping_cost_v2) == GOLDEN


  # A tempting tidy-up, rounding instead of truncating, is caught by the pin at once.
  def v2_rounded(w, c, m, e, now):
      zone = ZONES.get(c, International())
      cost = zone.price(Parcel(w, c, m, e)) + (25 if now.weekday() == 6 and c == "IN" else 0)
      AUDIT.append(f"{c}:{round(cost)}")
      return round(cost)


  print("v2 rounded     matches the pin:", snapshot(v2_rounded) == GOLDEN)
  diffs = [case[:4] for case in GRID if v2_rounded(*case) != shipping_cost_v2(*case, audit=[])]
  print(f"rounding changes {len(diffs)} of {len(GRID)} cases, e.g. {diffs[0]}")

  # Output:
  # pinned 280 cases, fingerprint eb7b3e8319e9c1ac
  # legacy         matches the pin: False
  # v1 seam        matches the pin: True
  # v2 strategies  matches the pin: True
  # v2 rounded     matches the pin: False
  # rounding changes 2 of 280 cases, e.g. (12.25, 'IN', True, False)
guided_exercise: >
  Run the program. Then make one more step of the refactor: move the Sunday surcharge into the `Domestic`
  strategy by giving `price` a `now` argument, and re-run; the pin must still match. Next, introduce a
  deliberate mistake - change `p.weight_kg > 5` to `p.weight_kg >= 5` in `Partner` - and see the pin fail; find
  the input that changed by comparing outputs case by case instead of the fingerprint. Finally, explain why
  `round(247.5)` gives 248 but `round(272.5)` gives 272 in Python (round half to even), and why that makes
  "just use round" a behaviour change in this code.
independent_exercise: >
  Finish the job. Replace the body of the original `shipping_cost` so it delegates to the new code while
  keeping its old signature, so every existing caller now uses the strategies. Turn the grid into a pytest
  test that stores the pinned outputs in a JSON file the first time it runs and compares against that file
  afterwards (a golden master), and add one readable example-based test per zone that states the rule in
  plain numbers. Then add a new zone, "EU", with its own price rule, and show that you only added a class
  and a dictionary entry, while every pinned case still passes.
quiz:
  - id: q.lldadv.9
    stem: What is a characterisation test?
    options: ["A test that records what the code does today, right or wrong, so a refactor can prove it changed nothing", "A test written from the specification before the code exists", "A load test", "A test of the code's documentation"]
    answer: 0
    explanation: It pins current behaviour, including odd parts other code may depend on. Bugs it pins are fixed later as separate, deliberate changes.
  - id: q.lldadv.10
    stem: A legacy function calls `datetime.now()` inside its body. What is the least risky seam for a test?
    options: ["Rewrite the function from scratch", "Change every caller to pass the time", "Add `now=None` as a parameter and use `now or datetime.now()`, so tests pass a fixed time and callers stay unchanged", "Run the tests only on Sundays"]
    answer: 2
    explanation: A parameter with a default changes no caller and gives tests control. Monkeypatching the module is the fallback when even that edit is not possible.
  - id: q.lldadv.11
    stem: During a refactor you notice that costs are truncated instead of rounded and decide to change it. What should you do?
    options: ["Change it in the same commit; it is obviously a bug", "Finish the refactor with the pin passing, then make the rounding change as its own change, update the pinned expectations deliberately, and tell whoever uses the numbers", "Delete the characterisation tests, since they now disagree", "Leave a comment and change nothing ever"]
    answer: 1
    explanation: Mixing a behaviour change into a refactor hides it among structural edits. Here it would change 2 of the 280 pinned cases, and invoices may depend on the old numbers.
  - id: q.lldadv.12
    stem: You refactor in five steps and only run the pin at the end, where it fails. Why is that worse than running it after each step?
    options: ["It is not worse; the result is the same", "Running tests often slows the computer", "The pin only works once", "You no longer know which step changed the behaviour, so you must debug all five steps instead of undoing one"]
    answer: 3
    explanation: Small steps with a check after each keep every failure local and cheap to undo, which is what makes a refactor safe.
assignment: >
  Find the least-tested function you can in one of your projects or an open-source repository you use.
  Write a characterisation test over a grid of at least 50 inputs that includes edge cases, add one seam for
  a hidden input, and refactor it in at least three small commits, each with the pin passing. List any
  behaviour you suspect is a bug, and leave it unchanged.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Pin the behaviour first

Before changing legacy code, record what it does now. Choose a grid of inputs that crosses every branch and
edge (weights on and around each boundary, every country group, every flag), run the code, and store the
outputs together with any side effects, such as the audit list here. Comparing a fingerprint of all of them
is quick; comparing case by case tells you which input changed. The pin is not a statement that the code is
right; it is a safety net that makes structural change cheap to check. Remove randomness and time from the
pin, or it will fail on its own.

## Seams

A seam is a place where you can change what code does without editing it in that place. In Python the
cheapest seams are parameters with defaults (pass the clock, the audit list, the HTTP client), module-level
functions you can replace in a test, and wrapping a function so a new implementation sits behind the old
name. Prefer seams that change no caller. Once tests can control the hidden inputs, the code can be pinned
reliably.

## Small steps toward a pattern

Refactor in steps you could undo in a minute: introduce a value object for the inputs, extract each branch
into a function, then turn the branches into strategy classes chosen from a dictionary, re-running the pin
after each. When it fails, undo the last step rather than debugging forward. Keep behaviour changes, even
obvious bug fixes, out of the refactor: make them later as their own change, with updated expectations and
a note to whoever depends on the numbers. In Python, `round` rounds halves to even, so swapping truncation
for rounding changes some results in ways that are easy to miss.
