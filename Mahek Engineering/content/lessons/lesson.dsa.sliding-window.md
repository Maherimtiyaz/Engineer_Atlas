---
id: lesson.dsa.sliding-window
title: Sliding window
type: text
track: dsa
topics: [Sliding window]
est_min: 45
objectives:
  - Recognise problems about a contiguous run (subarray or substring) that can be solved by sliding a window instead of re-scanning every run.
  - Write a fixed-size window that updates its summary as one item enters and one leaves.
  - Write a variable-size window that grows on the right and shrinks on the left, and state the condition that decides when to shrink.
prerequisites: [lesson.dsa.two-pointers]
real_world: >
  Rate limiters count requests in the last 60 seconds, monitoring dashboards show a moving average of latency
  over the last five minutes, and network protocols such as TCP keep a window of bytes that are in flight.
  Each of them keeps a running summary of a recent stretch of data and updates it as new data arrives and old
  data falls out, instead of recomputing from scratch.
visual: |
  Fixed size k = 3 (count vowels):

     s:   a  b  c  i  i  i  d  e  f
         [a  b  c] i              count = 1
             [b  c  i]            'a' leaves, 'i' enters  -> count = 1
                [c  i  i]         'b' leaves, 'i' enters  -> count = 2

  Variable size (shortest run with sum >= 7):

     nums:  2  3  1  2  4  3
           [2  3  1  2]           sum 8 >= 7: record length 4, shrink
               [3  1  2]          sum 6 < 7: grow
               [3  1  2  4]       sum 10 >= 7: record, shrink ...
                        [4  3]    sum 7 >= 7: record length 2
visual_alt: >
  Top: a window of three letters slides along the string one step at a time; at each step one letter leaves on
  the left, one enters on the right, and the vowel count is updated from those two letters only. Bottom: a
  window over a list of numbers grows to the right until its sum reaches 7, then shrinks from the left while the
  sum stays at least 7, recording the shortest length seen, which ends at 2 for the run 4, 3.
visual_caption: A window keeps a running summary, so each item is added once and removed at most once.
references:
  - {resource: neetcode-roadmap, role: primary, note: "The roadmap groups practice problems by pattern; work through its sliding window group after this lesson."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for sliding window for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use the videos on arrays and strings for more practice with index-based thinking."}
walkthrough: |
  import random

  VOWELS = set("aeiou")


  # Fixed-size window: the most vowels in any k consecutive letters of s.
  def most_vowels(s: str, k: int) -> int:
      if k <= 0 or k > len(s):
          return 0
      count = sum(ch in VOWELS for ch in s[:k])       # the first window
      best = count
      for right in range(k, len(s)):                  # slide: one letter enters, one leaves
          count += s[right] in VOWELS
          count -= s[right - k] in VOWELS
          best = max(best, count)
      return best
  # O(n) time, O(1) space


  def most_vowels_brute(s: str, k: int) -> int:
      if k <= 0 or k > len(s):
          return 0
      return max(sum(ch in VOWELS for ch in s[i:i + k]) for i in range(len(s) - k + 1))   # O(n*k)


  # Variable-size window: length of the shortest run of positive numbers whose sum is >= target (0 if none).
  def shortest_run(nums: list[int], target: int) -> int:
      best = len(nums) + 1
      total = left = 0
      for right, x in enumerate(nums):                # grow: take nums[right] into the window
          total += x
          while total >= target:                      # valid: record it, then shrink from the left
              best = min(best, right - left + 1)
              total -= nums[left]
              left += 1
      return 0 if best == len(nums) + 1 else best
  # O(n) time (each index enters once and leaves at most once), O(1) space


  def shortest_run_brute(nums: list[int], target: int) -> int:
      best = 0
      for i in range(len(nums)):                      # O(n^2): try every start, extend until the sum is enough
          total = 0
          for j in range(i, len(nums)):
              total += nums[j]
              if total >= target:
                  if best == 0 or j - i + 1 < best:
                      best = j - i + 1
                  break
      return best


  assert most_vowels("abciiidef", 3) == 3
  assert most_vowels("", 2) == 0                      # empty input
  assert most_vowels("a", 1) == 1                     # one letter
  assert most_vowels("rhythm", 2) == 0                # no vowels at all
  assert most_vowels("aaaa", 2) == 2                  # repeated letters

  assert shortest_run([2, 3, 1, 2, 4, 3], 7) == 2     # [4, 3]
  assert shortest_run([], 5) == 0                     # empty input
  assert shortest_run([5], 5) == 1                    # one element, exactly the target
  assert shortest_run([1, 1, 1], 10) == 0             # no run is enough
  assert shortest_run([3, 3, 3, 3], 6) == 2           # duplicates

  for _ in range(1000):                               # compare with the brute force on random input
      s = "".join(random.choice("abeiklou") for _ in range(random.randint(0, 20)))
      k = random.randint(0, 6)
      assert most_vowels(s, k) == most_vowels_brute(s, k)
      nums = [random.randint(1, 9) for _ in range(random.randint(0, 20))]
      t = random.randint(1, 40)
      assert shortest_run(nums, t) == shortest_run_brute(nums, t)
  print("all sliding-window checks passed")

  # Output:
  # all sliding-window checks passed
guided_exercise: >
  Run the program. Add a `print(left, right, total)` inside the `while` loop of `shortest_run` and call it on
  [2, 3, 1, 2, 4, 3] with target 7; you should see five valid windows, the last two being (3, 5, 9) and
  (4, 5, 7). Then change `while` to `if` and call it on [1, 1, 1, 10] with target 10. It returns 4 instead of 1,
  because the window shrinks only one step when the 10 arrives. Put `while` back. Finally time both versions on
  `[1] * 10_000` with target 10_000 using `time.perf_counter()`; the brute force takes seconds on a typical
  laptop and the window takes about a millisecond.
independent_exercise: >
  Write `longest_within(nums, budget)` that returns the length of the longest run of consecutive non-negative
  numbers whose sum is at most `budget` (for [3, 1, 2, 1, 1, 4] and budget 5 the answer is 4). This time the
  window grows while it is valid and shrinks only when it breaks the rule. Test it with an empty list, a single
  number larger than the budget and repeated values, compare it with a brute force on random input, and state
  its time and space complexity.
quiz:
  - id: q.dsa.sliding-window.1
    stem: A window of fixed size k slides one step at a time over n items (k <= n). How many windows does it visit?
    options: ["n", "n - k", "n - k + 1", "k"]
    answer: 2
    explanation: The window can start at any index from 0 to n - k, which is n - k + 1 starting positions.
  - id: q.dsa.sliding-window.2
    stem: "`shortest_run` has a `while` loop inside a `for` loop. What is its time complexity on n numbers?"
    options: ["O(n^2), because the loops are nested", "O(n), because `left` only moves forward and passes each index at most once", "O(n log n)", "O(k), where k is the answer"]
    answer: 1
    explanation: Count pointer moves, not loops. `right` moves n times and `left` moves at most n times in total.
  - id: q.dsa.sliding-window.3
    stem: Why does `shortest_run` need the numbers to be positive?
    options: ["Python cannot add negative numbers quickly", "With only positive numbers, adding an item never lowers the sum and removing one never raises it, so shrinking a valid window is the only way to find a shorter one", "Negative numbers make the list unsorted", "It does not; any integers work"]
    answer: 1
    explanation: With negative numbers the sum is no longer monotonic in the window size, so the grow and shrink rule can skip the best window.
  - id: q.dsa.sliding-window.4
    stem: Which problem is NOT a good fit for a sliding window?
    options: ["The largest average of any 5 consecutive readings", "The longest substring with at most 2 different letters", "The two values anywhere in an unsorted list that add up to a target", "The shortest run of positive numbers with sum at least 100"]
    answer: 2
    explanation: A window covers a contiguous run. Two values anywhere in the list are not contiguous, which points to hashing instead.
assignment: >
  Write `moving_average(readings, k)` that returns the list of averages of every k consecutive readings in O(n)
  time, and `busiest_minute(timestamps)` that takes sorted request times in seconds and returns the largest
  number of requests in any 60-second stretch using a variable window. Add asserts for empty input, k equal to
  the length, and many requests at the same second.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a sliding window

Look for the words subarray, substring, consecutive, contiguous, or "in a row", together with a request for the
longest, shortest, largest or count of such runs. If the obvious answer checks every start and every end with
two loops, and the summary of a run (its sum, its letter counts, its number of distinct values) can be updated
when one item is added or removed, a window will usually do it in one pass. If the items do not have to be next
to each other, a window does not apply.

## The template and its invariant

**Fixed size k**: build the summary of the first k items, then for each new index `right` add the item
entering on the right and remove the item leaving on the left, and record the answer after each step.
**Variable size**: move `right` forward one item at a time and add it; then move `left` forward while the window breaks the rule (to find the longest valid window) or
while it still meets the rule (to find the shortest one), recording the answer at the right moment. The
invariant is that the summary always describes exactly `left..right`. Since both pointers only move forward,
the whole scan is O(n) time, plus the space of the summary: O(1) for a sum, or O(number of distinct values) for
a dictionary of counts.

## Common mistakes

- Updating the summary for the item that enters but not for the item that leaves, or the other way round.
- Using `if` where `while` is needed, so the window shrinks only one step when it should shrink several.
- Recording the answer before the window is valid again, or forgetting the case where no window is ever valid.
- Using a variable window on data with negative numbers, where the sum stops behaving predictably.
- Forgetting to delete a key from the counts dictionary when its count drops to 0, so `len(counts)` is wrong.

## Practise it

- Best time to buy and sell once: a list of daily prices where every sale must come after its purchase.
- Debug: maximum sum of k consecutive values: a fixed-size window whose results are sometimes wrong.
- Longest substring without repeats: a variable window over a string where one rule must always hold inside it.
- Longest run after k replacements: a variable window whose rule depends on the letter counts inside it.
