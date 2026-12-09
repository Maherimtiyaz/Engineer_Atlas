---
id: lesson.dsa.solving-unseen-problems
title: Solving problems you have not seen before
type: text
track: dsa
topics: [Arrays, Graphs, Dynamic programming]
est_min: 45
objectives:
  - Follow a fixed method on an unseen problem - restate, work examples, brute force, spot the pattern, optimise, test - instead of guessing at a clever trick.
  - Read the signals in a problem statement (contiguous, sorted, grid, dependencies, count the ways, fewest steps) and map them to a pattern.
  - Explain your thinking aloud while you work, and manage a fixed time limit so a correct answer arrives even if the best one does not.
prerequisites: [lesson.dsa.hashing, lesson.dsa.sliding-window, lesson.dsa.graphs, lesson.dsa.dynamic-programming]
real_world: >
  Coding interviews give you a problem you have not seen and watch how you get from the statement to working
  code. Day-to-day engineering is the same at a larger scale: a slow report, a scheduling rule or a data clean-up
  rarely arrives labelled with its algorithm. Engineers who restate the problem, write the simple correct
  version first and then improve it ship fewer wrong answers than those who jump straight to an optimisation.
visual: |
  statement
     │
     ▼
  1 RESTATE      inputs, output, limits, "contiguous?", "negative values?"
  2 EXAMPLES     2-3 small cases by hand, including an edge case
  3 BRUTE FORCE  simplest correct code, with its complexity      ──┐
  4 SIGNALS      contiguous run -> window / prefix sums            │ keeps you
                 sorted -> two pointers / binary search            │ honest:
                 grid, dependencies, fewest steps -> graph search  │ compare
                 count ways, min / max over choices -> DP          │ against it
  5 OPTIMISE     the pattern's template, with its invariant        │
  6 TEST         examples + edge cases + random vs brute force  <──┘
     │
     ▼
  talk through it the whole way; at about half the time, have something correct
visual_alt: >
  A vertical flow of six steps from the problem statement to a tested answer: restate the problem, work small
  examples by hand, write a brute force with its complexity, look for signals in the statement that point to a
  pattern (a contiguous run points to a window or prefix sums, sorted input to two pointers or binary search, a
  grid or dependencies or fewest steps to a graph search, counting ways or a minimum or maximum over choices to
  dynamic programming), optimise with that pattern's template, and test with the examples, edge cases and random
  comparison against the brute force. An arrow from the brute force to the testing step shows the brute force is
  kept for checking. A note at the bottom says to talk through the work and have something correct by about half
  the time.
visual_caption: The brute force is not wasted work; it is the test oracle for the fast version.
references:
  - {resource: neetcode-roadmap, role: primary, note: "The roadmap groups problems by pattern; once a pattern feels familiar, pick problems from mixed groups to practise spotting it without the label."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles and problem sheets; useful for more mixed practice."}
  - {resource: visualgo-animations, role: secondary, note: "Animations of data structures and algorithms; use them to check your picture of a graph search or a sort before you code it."}
walkthrough: |
  import random
  from collections import defaultdict

  # The unseen problem: "Given a list of integers (they can be negative) and a target k, count the
  # contiguous runs whose sum is exactly k."
  #
  # 1. Restate: count pairs (i, j) with i <= j where nums[i] + ... + nums[j] == k. Return a count, not the runs.
  # 2. Examples by hand: [1, 1, 1], k=2 -> 2.  [3, -1, 1], k=3 -> 2 ([3] and [3, -1, 1]).  [], k=0 -> 0.
  # 3. Brute force first, so there is something correct to test against.
  def count_runs_brute(nums: list[int], k: int) -> int:
      count = 0
      for i in range(len(nums)):                     # every start
          total = 0
          for j in range(i, len(nums)):              # every end, keeping a running sum
              total += nums[j]
              count += total == k
      return count
  # O(n^2) time, O(1) space


  # 4. Spot the pattern: "contiguous run" suggests a sliding window, but negative numbers break it (adding an
  #    item can lower the sum). Rewrite the sum: sum(i..j) = prefix[j + 1] - prefix[i]. So for each end j we
  #    need the number of earlier prefixes equal to prefix[j + 1] - k: a "have I seen this value?" question,
  #    which a dict of counts answers in O(1).
  # 5. Optimise:
  def count_runs(nums: list[int], k: int) -> int:
      seen = defaultdict(int)
      seen[0] = 1                                    # the empty prefix, so runs that start at index 0 count
      prefix = count = 0
      for x in nums:
          prefix += x
          count += seen[prefix - k]                  # earlier prefixes that leave exactly k after them
          seen[prefix] += 1                          # add AFTER the lookup, so a run is never empty
      return count
  # O(n) time, O(n) space for the dict


  # 6. Test edge cases, then compare with the brute force on random input.
  assert count_runs([1, 1, 1], 2) == 2
  assert count_runs([3, -1, 1], 3) == 2
  assert count_runs([], 0) == 0                      # empty input: no runs at all
  assert count_runs([5], 5) == 1                     # one element
  assert count_runs([5], 0) == 0                     # one element, target not met
  assert count_runs([0, 0, 0], 0) == 6               # duplicates: every one of the 6 runs sums to 0
  assert count_runs([2, -2, 2, -2], 0) == 4          # negatives that cancel out
  assert count_runs([-1, -1, 1], -2) == 1            # a negative target

  for _ in range(2000):
      nums = [random.randint(-5, 5) for _ in range(random.randint(0, 15))]
      k = random.randint(-8, 8)
      assert count_runs(nums, k) == count_runs_brute(nums, k)
  print("all checks passed")

  # Output:
  # all checks passed
guided_exercise: >
  Run the program. Then try the tempting wrong turn from step 4: write a sliding window that grows on the right
  and shrinks on the left while the sum is above k, and run it on [1, -1, 5, -2, 3] with k = 3. It finds 0 runs,
  but the answer is 3 ([1, -1, 5, -2], [5, -2] and [3]), because a negative number can bring a sum back down
  after the window has given up on it. Next, move the line `seen[prefix] += 1` above the lookup and run the
  asserts; the ones with k = 0 now fail (for [5] it returns 1), because each prefix finds itself and counts an
  empty run. Put it back. Finally, time `count_runs_brute` and
  `count_runs` on 10,000 random numbers from -5 to 5 with `time.perf_counter()`; on a typical laptop the brute
  force takes a few seconds and the prefix version about a millisecond.
independent_exercise: >
  Apply the six steps to this problem and write each step down as a comment before you code: "A list of
  meetings, each [start, end), and a number of rooms r. Return True if no moment ever has more than r meetings
  running at once." Restate it (does a meeting that ends at 10 clash with one that starts at 10?), work two
  examples by hand, write an O(n^2) brute force, name the signal that leads to a faster method and write that
  method, then test empty input, one meeting, identical meetings and back-to-back meetings, and compare it with
  the brute force on random input. Give yourself 35 minutes and say each step out loud as you go.
quiz:
  - id: q.dsa.solving-unseen-problems.1
    stem: You have read an unseen problem. What should you do before writing any optimised code?
    options: ["Recall the most similar problem you have seen and copy its solution", "Restate it, work small examples by hand and write a simple correct version", "Pick the fastest data structure you know and fit the problem to it", "Start coding the loop and work out the details as you go"]
    answer: 1
    explanation: Restating and examples catch misunderstandings early, and the simple version gives you something correct to test against.
  - id: q.dsa.solving-unseen-problems.2
    stem: A statement says "the fewest moves from the start cell to the exit in a grid, moving up, down, left or right". Which pattern does it signal?
    options: ["Sliding window", "Breadth-first search on a graph whose nodes are cells", "Binary search", "Sorting then two pointers"]
    answer: 1
    explanation: Cells with neighbours form a graph, and the fewest steps with equal-cost moves is what breadth-first search finds.
  - id: q.dsa.solving-unseen-problems.3
    stem: "`count_runs` loops once over n numbers and does O(1) dict work per number. What are its time and space complexity?"
    options: ["O(n^2) time, O(1) space", "O(n) time, O(n) space", "O(n log n) time, O(n) space", "O(n) time, O(1) space"]
    answer: 1
    explanation: One pass of O(1) average dict operations is O(n) time, and the dict can hold up to n + 1 different prefix sums.
  - id: q.dsa.solving-unseen-problems.4
    stem: Twenty minutes into a 45-minute interview you have a working brute force but no faster idea. What is the best move?
    options: ["Delete the brute force so it does not count against you", "Keep it, state its complexity, explain where it repeats work, and look for the pattern that removes that repetition", "Stay silent until the optimal idea comes", "Ask for the answer"]
    answer: 1
    explanation: A correct answer with a clear complexity is worth a lot, and naming the repeated work is usually the way to the faster method.
assignment: >
  Run a timed mock: pick three problems from the list below that you have not solved yet, one Arrays, one
  Graphs and one Dynamic programming, and give yourself 35 minutes for each. For each one, keep a short log of
  the six steps with the time you reached each, the signal you spotted, and the complexity of the brute force and
  of your final version. Afterwards, note which step took longest and what you will do differently next time.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to use the method

Use it every time a problem does not immediately look like one you know, and especially under time pressure,
when the urge to guess is strongest. Signals in the statement point to a pattern: **contiguous**, subarray or
substring point to a window or prefix sums; **sorted** input points to two pointers or binary search; pairs, seen
before or counts point to hashing; a **grid**, connections, dependencies or the **fewest steps** point to a graph
search; **count the ways** or the minimum or maximum over a series of choices point to dynamic programming;
**list every** arrangement points to backtracking. Check each signal against the details: negative numbers, for
example, rule out a sliding window on sums.

## The method and its invariant

1. **Restate** the problem in your own words with the input, the output and the limits. Ask about anything unclear.
2. **Examples**: work two or three small cases by hand, at least one of them an edge case.
3. **Brute force**: write the simplest correct code and state its complexity.
4. **Signals**: find where the brute force repeats work, and which pattern from the statement removes it.
5. **Optimise** with that pattern's template, and say its invariant out loud.
6. **Test** the examples, the edge cases (empty, one item, duplicates, negatives, no answer) and random input against the brute force.

The invariant is that you always hold something correct: first the brute force, then a faster version that agrees
with it. Talk through every step, and aim to have a correct answer by about half the time available.

## Common mistakes

- Coding before restating, then solving a slightly different problem.
- Skipping the brute force, so there is nothing to test the clever version against.
- Matching on one word ("subarray, so a window") without checking the details that break the pattern.
- Testing only the given example, never the empty input or the single item.
- Going silent; the interviewer cannot credit reasoning they cannot hear.

## Practise it

Use the six steps on each of these, timed, in any order you like within a group.

- Rotate a list to the right: move every item a given number of places, where that number can exceed the length.
- Climbing stairs: count the ways to reach a step when each move covers a small fixed number of steps.
- Merge overlapping intervals: a list of ranges where some overlap or touch and must be combined.
- Product of everything else: a list where every position needs a value built from all the other positions, without division.
- Count islands: a grid of land and water where neighbouring land cells belong together.
- Shortest path in an unweighted graph: a set of connections where you need the fewest hops between two nodes.
- Can every course be finished?: courses with prerequisites, where some orderings may be impossible.
- Non-adjacent maximum sum: pick values from a list for the largest total, where two neighbours can never both be picked.
- Fewest coins: make an exact amount from coin values you can reuse as often as you like, using as few coins as possible.
- Longest common subsequence: compare two strings and measure how much of their order they share.
