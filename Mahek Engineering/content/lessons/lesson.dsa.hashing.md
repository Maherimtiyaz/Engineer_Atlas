---
id: lesson.dsa.hashing
title: "Hashing: dicts and sets for constant-time lookups"
type: text
track: dsa
topics: [Hashing]
est_min: 45
objectives:
  - Replace a repeated linear search with a dict or set lookup that is O(1) on average.
  - Count occurrences with a dict or `collections.Counter`, then answer questions from the counts.
  - Explain the space cost of a hash table and the trade of memory for time.
  - Know what makes a good key (immutable, exact) and test the edge cases that keys create.
prerequisites: [lesson.dsa.arrays]
real_world: >
  Caches, database indexes, deduplication, rate limiters, session stores and "have we seen this request
  before?" checks are all hash tables. Python's dict and set are hash tables you already use; knowing that a
  lookup is O(1) on average while `x in some_list` is O(n) is what turns a job that takes hours into one that
  takes seconds.
visual: |
  visits:  ana  bo  ana  cy  bo
            │    │    │    │   │      pass 1: count each id
            ▼    ▼    ▼    ▼   ▼
  counts = { "ana": 2, "bo": 2, "cy": 1 }
              ▲ hash("ana") picks the slot, so each lookup is O(1) on average

  pass 2: walk visits in order, ask counts[v] == 1 ?
          ana:2 no   bo:2 no   ana:2 no   cy:1 YES  ──►  "cy"
visual_alt: >
  A log of five visits, ana, bo, ana, cy, bo. The first pass counts each id into a dict, giving ana 2, bo 2
  and cy 1. The second pass walks the log again in order and stops at the first id whose count is 1, which is
  cy.
visual_caption: Pay O(n) memory once, and every later "how many times?" question costs O(1).
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the arrays and hashing group of the roadmap; try each problem before watching its solution video."}
  - {resource: visualgo-animations, role: supplementary, note: Animations of hash tables that show how keys are placed into slots and how collisions are handled.}
  - {resource: takeuforward-guides, role: supplementary, note: Pattern-wise articles on hashing with more practice problems.}
  - {resource: yt-chai-dsa, role: supplementary, note: Data structures and algorithms explained in Hindi; use it if you prefer to learn in Hindi.}
walkthrough: |
  # Worked example: the first visitor who came exactly once.
  # `visits` is a log of user ids in arrival order. Return the first id that appears
  # exactly once in the whole log, or None if every id repeats.
  import random
  import time
  from collections import Counter


  def first_single_brute(visits: list[str]) -> str | None:
      """For each id, count it by scanning the whole log. O(n^2) time, O(1) extra space."""
      for v in visits:
          if visits.count(v) == 1:
              return v
      return None


  def first_single(visits: list[str]) -> str | None:
      """Two passes with a dict. Pass 1 counts every id; pass 2 walks the log in order
      and returns the first id whose count is 1.
      Invariant after pass 1: counts[v] == number of times v appears in visits.
      O(n) average time (each dict lookup is O(1) on average), O(k) space for k distinct ids."""
      counts: dict[str, int] = {}
      for v in visits:
          counts[v] = counts.get(v, 0) + 1
      for v in visits:
          if counts[v] == 1:
              return v
      return None


  def first_single_counter(visits: list[str]) -> str | None:
      """The same idea with collections.Counter, which does pass 1 for you."""
      counts = Counter(visits)
      return next((v for v in visits if counts[v] == 1), None)


  for f in (first_single, first_single_counter, first_single_brute):
      assert f(["ana", "bo", "ana", "cy", "bo"]) == "cy"
      assert f([]) is None                       # empty log
      assert f(["ana"]) == "ana"                 # one element
      assert f(["ana", "ana", "bo", "bo"]) is None  # every id repeats
      assert f(["bo", "ana", "ana"]) == "bo"     # the answer can be first
      assert f(["Ana", "ana"]) == "Ana"          # keys are exact: case matters

  for _ in range(500):
      log = [random.choice("abcdef") for _ in range(random.randint(0, 15))]
      assert first_single(log) == first_single_brute(log) == first_single_counter(log), log

  n = 10_000
  log = [f"user{i // 2}" for i in range(n)]  # every id appears twice: the brute force checks them all
  for f in (first_single_brute, first_single):
      t = time.perf_counter()
      f(log)
      print(f"{f.__name__:18} n={n}: {time.perf_counter() - t:.4f}s")
  print("all checks passed")

  # Output (timings vary by machine):
  # first_single_brute n=10000: about 1s
  # first_single       n=10000: a few milliseconds
  # all checks passed
guided_exercise: >
  Run the program. Then rewrite pass 2 of `first_single` to loop over `counts.items()` instead of over
  `visits`, and run again: the asserts still pass. Explain why, using the fact that a Python dict (since 3.7)
  keeps keys in the order they were first inserted. Next, replace the dict with a list of `[id, count]` pairs
  that you search with a loop, and time it on the n = 10,000 log. It is now slow again, in the same range as
  the brute force (seconds, not milliseconds), because each lookup became O(n) again.
independent_exercise: >
  Write `most_frequent(visits)` that returns the id with the most visits, breaking ties by whichever id
  appeared first in the log, and `None` for an empty log. Do it in O(n) time with one dict. Add asserts for an
  empty log, one visit, a tie, and ids that differ only in letter case, and check it against a brute-force
  version on 500 random logs.
quiz:
  - id: q.dsa.hashing.1
    stem: What are the time and space of `first_single` for a log of n visits with k distinct ids?
    options: ["O(n) average time, O(k) space", "O(n^2) time, O(1) space", "O(n log n) time, O(n) space", "O(1) time, O(k) space"]
    answer: 0
    explanation: Two passes of O(1) average dict operations, and the dict holds one entry per distinct id.
  - id: q.dsa.hashing.2
    stem: Inside a loop over n items, why is `x in seen` fast when `seen` is a set but slow when it is a list?
    options: ["Sets are sorted", "A set finds x by its hash in O(1) on average; a list compares x with each element, O(n)", "Lists cannot hold strings", "There is no difference in Python"]
    answer: 1
    explanation: The loop around it multiplies the cost, so O(n) per check makes the whole thing O(n^2).
  - id: q.dsa.hashing.3
    stem: Which of these can be a dict key or a set member?
    options: ["A list such as [1, 2]", "A tuple such as (1, 2)", "A dict", "A set"]
    answer: 1
    explanation: Keys must be hashable, which in practice means immutable. Convert a list to a tuple to use it as a key.
  - id: q.dsa.hashing.4
    stem: Why does `first_single` need a second pass over `visits` rather than returning during the first pass?
    options: ["Dicts can only be read after they are complete", "An id that looks single early may appear again later, so its final count is not known until the whole log is read", "The first pass is too slow", "It does not; one pass always works"]
    answer: 1
    explanation: Count first, then decide. Deciding early answers a question about part of the input.
assignment: >
  Take a real log (web server, shell history or git log) and write three functions with dicts or sets: the
  number of distinct users, the top five by count, and the users seen on day one but not on day two. State
  the complexity of each in its docstring and test each on an empty log.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for it

The problem asks "have I seen this before?", "how many times?", "which ones belong together?" or "where is
its partner?". Other signals: duplicates, frequencies, "in O(n)", "unsorted", or a brute force whose inner
loop only searches for a value. If the inner loop is a search, a dict or set can usually replace it.

## The template and its invariant

Three tools cover most problems. A set answers membership. A dict from key to count (or `Counter`) answers
frequency. A dict from key to a list (`collections.defaultdict(list)`) groups items that share a key. Build
the table in one pass, keeping the invariant "the table describes everything processed so far", and then
answer from it, either in the same pass (when only the past matters) or in a second pass (when the whole
input matters). The price is memory: O(k) for k distinct keys. Lookups are O(1) on average; worst-case
collisions are rare with Python's built-in types.

## Common mistakes

- Using a list where a set belongs: `x in list` inside a loop is O(n^2) overall.
- Reading a missing key with `d[key]`, which raises `KeyError`. Use `d.get(key, 0)`, `Counter` or `defaultdict`.
- Using a set when counts matter: a set forgets how many times a value appeared.
- Unhashable keys: lists and dicts cannot be keys; use a tuple or a string built from them.
- Keys that should match but do not: `"Ana"` and `"ana"`, `1` and `"1"`. Normalise first if they should be equal.
- Deciding too early: if the answer depends on the whole input, finish counting before you decide.

## Practise it

- Debug: anagram check: look at what information the current comparison throws away.
- Contains duplicate: look for the moment you can stop early.
- Two sum: look at what you would need to remember about the numbers already passed.
- Group anagrams: look at what all the words in one group have in common.
- Longest run of consecutive numbers: look at the time target the statement sets, and why it rules out sorting.
