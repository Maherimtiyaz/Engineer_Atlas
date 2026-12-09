---
id: lesson.dsa.arrays
title: "Arrays: one pass with running state"
type: text
track: dsa
topics: [Arrays]
est_min: 40
objectives:
  - Recognise when a list problem can be answered in one pass by carrying a small piece of state.
  - Choose the scan direction (left to right or right to left) that makes the state easy to keep.
  - State the loop invariant and use it to check edge cases such as an empty list, one element and duplicates.
  - Compare an O(n^2) brute force with an O(n) scan, and measure the difference.
prerequisites: []
real_world: >
  Logs, prices, sensor readings and event streams arrive as lists. Most questions asked of them, such as
  "is this a new high?", "what is the total so far?" or "which entries beat everything after them?", have a
  one-pass answer. A nested loop that is instant on 100 rows can take minutes on a million, so spotting the
  single pass is often the difference between a report that runs and one that times out.
visual: |
  temps:   30   34   31   29   33   28
  index:    0    1    2    3    4    5
                                       ◄── scan from the right
  best before i:  34   33   33   33   28   -inf
  temps[i] > best?  no  YES   no   no  YES  YES
                         │                │    │
  leaders (sorted):     [1,               4,   5]

  invariant: before index i, best == max(temps[i+1:])
visual_alt: >
  A row of six temperatures, 30 34 31 29 33 28, scanned from right to left. Under each one is the largest
  temperature seen to its right. A day is marked a leader when it is larger than that value, which gives
  indices 1, 4 and 5.
visual_caption: Scanning from the right turns "warmer than every later day" into one comparison per day.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Start with the arrays and hashing group of the roadmap; try each problem before watching its solution video."}
  - {resource: takeuforward-guides, role: supplementary, note: Pattern-wise articles on arrays with more practice problems.}
  - {resource: yt-chai-dsa, role: supplementary, note: Data structures and algorithms explained in Hindi; use it if you prefer to learn in Hindi.}
walkthrough: |
  # Worked example: "leaders" in a list of daily temperatures.
  # A day is a leader if it is strictly warmer than every day after it.
  # The last day is always a leader (nothing comes after it).
  import random
  import time


  def leaders_brute(temps: list[int]) -> list[int]:
      """For every day, look at every later day. O(n^2) time, O(1) extra space."""
      out = []
      for i in range(len(temps)):
          if all(temps[i] > temps[j] for j in range(i + 1, len(temps))):
              out.append(i)
      return out


  def leaders(temps: list[int]) -> list[int]:
      """One pass from the right, carrying the maximum seen so far.
      Invariant: before looking at index i, best == max(temps[i+1:]) (or -inf if that slice is empty).
      O(n) time, O(n) space for the output (O(1) extra besides it)."""
      out = []
      best = float("-inf")
      for i in range(len(temps) - 1, -1, -1):
          if temps[i] > best:
              out.append(i)
          best = max(best, temps[i])
      out.reverse()  # we collected from right to left; return indices in increasing order
      return out


  assert leaders([30, 34, 31, 29, 33, 28]) == [1, 4, 5]
  assert leaders([]) == []                     # empty input
  assert leaders([25]) == [0]                  # one element
  assert leaders([20, 20, 20]) == [2]          # duplicates: "strictly warmer" keeps only the last
  assert leaders([1, 2, 3, 4]) == [3]          # increasing: only the last day
  assert leaders([4, 3, 2, 1]) == [0, 1, 2, 3] # decreasing: every day

  # The fast version agrees with the brute force on many random lists.
  for _ in range(500):
      xs = [random.randint(-5, 5) for _ in range(random.randint(0, 12))]
      assert leaders(xs) == leaders_brute(xs), xs

  n = 5_000
  xs = list(range(n, 0, -1))  # worst case for the brute force: every day is a leader
  for f in (leaders_brute, leaders):
      t = time.perf_counter()
      f(xs)
      print(f"{f.__name__:13} n={n}: {time.perf_counter() - t:.4f}s")
  print("all checks passed")

  # Output (timings vary by machine):
  # leaders_brute n=5000: about 0.5s
  # leaders       n=5000: under 0.001s
  # all checks passed
guided_exercise: >
  Run the program. Then change the test in `leaders` from `>` to `>=` (a day is a leader if no later day is
  warmer) and run again. Which assert fails, and what should its expected answer become? Update the brute
  force in the same way so the random comparison still passes. Finally, time `leaders_brute` on the
  decreasing list with n = 5,000 and n = 10,000. Doubling n should make it about four times slower, which is
  what O(n^2) predicts; the one-pass version barely changes.
independent_exercise: >
  Write `record_highs(temps)` that returns the indices of the days that were strictly warmer than every
  earlier day (the first day always counts). Use one pass from the left and write the invariant as a comment.
  Add asserts for an empty list, one element, all equal values and a strictly decreasing list, and check it
  against a brute-force version on 500 random lists.
quiz:
  - id: q.dsa.arrays.1
    stem: In the one-pass `leaders` function, what does `best` hold just before index i is examined?
    options: ["The largest value in temps[:i]", "The largest value in temps[i+1:], or minus infinity if that slice is empty", "The value at index i + 1", "The number of leaders found so far"]
    answer: 1
    explanation: That is the invariant. It is what lets one comparison replace a loop over every later day.
  - id: q.dsa.arrays.2
    stem: What are the time and extra space (not counting the output) of the one-pass version, and of the brute force?
    options: ["One pass O(n) time, O(1) extra space; brute force O(n^2) time, O(1) extra space", "Both O(n) time", "One pass O(n log n) time; brute force O(n^2)", "One pass O(n) time, O(n) extra space; brute force O(n) time"]
    answer: 0
    explanation: The scan touches each element once and keeps one number. The brute force compares each day with every later day.
  - id: q.dsa.arrays.3
    stem: Why does the walkthrough scan from the right instead of the left?
    options: ["Python lists are faster to read backwards", "The question is about later days, so after seeing them once we can carry their maximum as we move left", "Scanning from the left would give a wrong answer for an empty list", "It avoids having to reverse the output"]
    answer: 1
    explanation: Pick the direction in which the state you need has already been seen. Here that is everything to the right.
  - id: q.dsa.arrays.4
    stem: For temps = [20, 20, 20], which indices does `leaders` return, and why?
    options: ["[0, 1, 2], because all are equal", "[2], because a leader must be strictly warmer than every later day", "[0], because the first maximum wins", "[], because no day is warmer than the others"]
    answer: 1
    explanation: Duplicates are where a > versus >= choice shows. Always test them.
assignment: >
  Take a CSV of daily values you care about (prices, step counts, commit counts) and write one-pass functions
  for three questions about it: the running total, the days that set a new record, and the days that beat
  every later day. Give each a docstring with its invariant and its complexity, and test each on an empty
  file and a one-row file.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for it

The input is a list (or string) and the question is about each position compared with what comes before or
after it: "so far", "running", "every later", "the best up to here", "in place", "without extra space". If
the obvious answer is a loop inside a loop over the same list, ask what summary of the inner loop you could
carry instead. Rotations, shifts and rearrangements also belong here: they are about index arithmetic, so
draw the indices before you write code.

## The template and its invariant

Pick a scan direction, start the state at a neutral value (0 for a sum, minus infinity for a maximum, an
empty list for collected answers), then for each element: use the state to decide about this element, and
update the state to include it. Write the invariant down as a comment, for example "before index i, best is
the maximum of everything to the right of i". If you need facts from both sides of each position, do two
passes, one in each direction, and combine them. Slicing and `list(reversed(...))` are fine in Python, but
remember that each slice copies, which costs O(n) time and space.

## Common mistakes

- Off-by-one at the ends: check the first and last index by hand, and test an empty list and one element.
- Updating the state before using it, so an element is compared with itself.
- `>` versus `>=`: decide what duplicates should do and add a test with repeated values.
- Hidden nested loops: `x in some_list`, `some_list.index(x)`, `some_list.count(x)` and `max(xs[i:])` inside
  a loop are each O(n), which makes the whole thing O(n^2).
- Changing a list while iterating over it. Build a new list, or loop over indices you have planned.

## Practise it

- Rotate a list to the right: look at the edge cases the statement names, an empty list and a large k.
- Product of everything else: look at which tool the statement rules out, and at how zeros in the input behave.
- Merge overlapping intervals: look at exactly when two intervals count as overlapping, including ones that only touch.
