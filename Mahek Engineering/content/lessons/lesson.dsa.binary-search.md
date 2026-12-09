---
id: lesson.dsa.binary-search
title: Binary search
type: text
track: dsa
topics: [Binary search]
est_min: 45
objectives:
  - Recognise when a yes or no question about a position or a value flips only once, so half of the candidates can be thrown away at every step.
  - Write a boundary-finding binary search with a clear invariant, and say what `lo` and `hi` mean at every step.
  - Apply binary search on the answer, testing one candidate value with a helper, and state the time complexity of the whole search.
prerequisites: [lesson.dsa.arrays]
real_world: >
  `git bisect` finds the commit that broke a build by testing the middle commit of a range and halving it each
  time. Databases find rows through sorted indexes, and log tools find the events between two timestamps in a
  sorted file without reading all of it. Capacity planning asks for the smallest server size or batch size that
  still meets a deadline, which is binary search on the answer.
visual: |
  Boundary search: first index with value >= 5

       index:   0   1   2   3   4   5    6    7
       nums:   [3,  5,  5,  5,  8,  13, 21]
       step 1:  lo          mid               hi    nums[3] = 5 >= 5  ->  hi = 3
       step 2:  lo  mid     hi                      nums[1] = 5 >= 5  ->  hi = 1
       step 3:  lo  hi                              mid = 0, nums[0] = 3 < 5  ->  lo = 1
       end:         lo                              lo == hi == 1: the first 5

  Binary search on the answer: smallest daily page limit

     limit:   40 ... 49 | 50 ... 110
              too small | big enough       works(limit) flips from no to yes exactly once
visual_alt: >
  Top: a sorted list of seven numbers with lo at index 0, hi just past the end, and mid at index 3. Because the
  middle value is at least 5, hi moves down to mid; the range keeps halving until lo and hi meet at index 1, the
  first 5. Bottom: the candidate page limits from 40 to 110 split into a "too small" part and a "big enough" part,
  with one flip point at 50, which is the answer the search finds.
visual_caption: Each step keeps the half that must contain the boundary, so n items need about log2(n) steps.
references:
  - {resource: neetcode-roadmap, role: primary, note: "The roadmap groups practice problems by pattern; work through its binary search group after this lesson."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for binary search, including binary search on answers, for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use the videos on searching for more practice."}
  - {resource: visualgo-animations, role: secondary, note: "Use the search animations to watch the range shrink one step at a time."}
walkthrough: |
  import random
  from bisect import bisect_left


  # Shape 1: find a boundary in a sorted list.
  # first_at_least(nums, x) is the first index i with nums[i] >= x, or len(nums) if there is none.
  def first_at_least(nums: list[int], x: int) -> int:
      lo, hi = 0, len(nums)        # invariant: nums[:lo] are all < x, nums[hi:] are all >= x
      while lo < hi:               # the answer is somewhere in [lo, hi]; stop when that range is one index
          mid = (lo + hi) // 2
          if nums[mid] < x:
              lo = mid + 1         # mid is too small, and so is everything left of it
          else:
              hi = mid             # mid could be the answer, so keep it in range
      return lo
  # O(log n) time, O(1) space


  def count_between(times: list[int], start: int, end: int) -> int:
      """How many sorted timestamps t have start <= t <= end."""
      return first_at_least(times, end + 1) - first_at_least(times, start)


  def count_between_brute(times: list[int], start: int, end: int) -> int:
      return sum(1 for t in times if start <= t <= end)     # O(n) per query


  # Shape 2: binary search on the answer.
  # Read the chapters of a book in order, whole chapters only, in `days` days.
  # What is the smallest daily page limit that makes this possible?
  def days_needed(pages: list[int], limit: int) -> int:
      days, today = 1, 0
      for p in pages:              # greedy: keep reading today until the next chapter would pass the limit
          if today + p > limit:
              days, today = days + 1, 0
          today += p
      return days


  def smallest_daily_limit(pages: list[int], days: int) -> int:
      if not pages:
          return 0
      lo, hi = max(pages), sum(pages)   # any answer is in [lo, hi]: hi always works, below lo never does
      while lo < hi:                    # invariant: the answer is in [lo, hi]
          mid = (lo + hi) // 2
          if days_needed(pages, mid) <= days:
              hi = mid                  # mid works; maybe something smaller works too
          else:
              lo = mid + 1              # mid fails, so every limit below mid fails as well
      return lo
  # O(n log S) time where S = sum(pages), O(1) space


  def smallest_daily_limit_brute(pages: list[int], days: int) -> int:
      if not pages:
          return 0
      limit = max(pages)
      while days_needed(pages, limit) > days:    # try every limit in turn: O(n * S) time
          limit += 1
      return limit


  times = [3, 5, 5, 5, 8, 13, 21]
  assert first_at_least(times, 5) == 1             # first of several equal values
  assert first_at_least(times, 6) == 4             # value absent: where it would be inserted
  assert first_at_least(times, 100) == 7           # bigger than everything: len(nums)
  assert first_at_least([], 4) == 0                # empty input
  assert first_at_least([9], 9) == 0 and first_at_least([9], 10) == 1   # one element
  assert count_between(times, 5, 8) == 4
  assert count_between(times, 9, 12) == 0

  assert smallest_daily_limit([30, 10, 20, 40, 10], 3) == 50   # [30, 10] [20] [40, 10]
  assert smallest_daily_limit([30, 10, 20, 40, 10], 1) == 110   # one day: read everything
  assert smallest_daily_limit([30, 10, 20, 40, 10], 5) == 40    # one chapter a day: the biggest chapter
  assert smallest_daily_limit([], 2) == 0                       # empty input
  assert smallest_daily_limit([7], 3) == 7                      # one element
  assert smallest_daily_limit([5, 5, 5, 5], 2) == 10            # duplicates

  for _ in range(2000):                            # compare with the brute force and with bisect on random input
      data = sorted(random.randint(0, 30) for _ in range(random.randint(0, 20)))
      x = random.randint(-2, 32)
      assert first_at_least(data, x) == bisect_left(data, x)
      a, b = sorted([random.randint(-2, 32), random.randint(-2, 32)])
      assert count_between(data, a, b) == count_between_brute(data, a, b)
      pages = [random.randint(1, 50) for _ in range(random.randint(1, 12))]
      d = random.randint(1, 14)
      assert smallest_daily_limit(pages, d) == smallest_daily_limit_brute(pages, d)
  print("all binary search checks passed")

  # Output:
  # all binary search checks passed
guided_exercise: >
  Run the program. Add a step counter to `first_at_least` and call it on `list(range(0, 2_000_000, 2))`, a sorted
  list of one million numbers, with a few targets (the first value, the last value, one past the end, a value
  that is missing). It never needs more than 20 steps, because 2^20 is just over a million. Then trace
  `smallest_daily_limit([30, 10, 20, 40, 10], 3)` on paper: for each step write lo, hi, mid and
  `days_needed(pages, mid)`. You should see seven steps and finish at 50. Finally, Python's `bisect` module has
  `bisect_left`, which matches `first_at_least`, and `bisect_right`, which returns the first index with a value
  greater than x. Rewrite `count_between` with them and check it still gives 4 for the times 5 to 8.
independent_exercise: >
  Write `int_sqrt(n)` that returns the largest whole number r with r * r <= n, for any n from 0 to 10**18, using
  binary search on the answer and no floats. Write down the range you search and the yes or no question you ask
  about each candidate before you code. Test it against `math.isqrt` on 0, 1, 2, perfect squares, the numbers
  just below them, 10**18 and 1,000 random values, and state its time and space complexity.
quiz:
  - id: q.dsa.binary-search.1
    stem: In `first_at_least`, why does the code set `hi = mid` but `lo = mid + 1`?
    options: ["It is a style choice; both could be mid", "When nums[mid] >= x, mid may be the answer so it must stay in range; when nums[mid] < x, mid is ruled out", "To avoid an off-by-one in Python slicing", "Because mid is always rounded up"]
    answer: 1
    explanation: Each update must keep the invariant "the answer is in [lo, hi]". Only a position that has been ruled out may leave the range.
  - id: q.dsa.binary-search.2
    stem: What are the time and extra space of `smallest_daily_limit` for n chapters with S pages in total?
    options: ["O(log n) time, O(1) space", "O(n log S) time, O(1) space", "O(n * S) time, O(1) space", "O(n log n) time, O(n) space"]
    answer: 1
    explanation: The search tries about log2(S) candidate limits, and testing each one with `days_needed` reads all n chapters once. The brute force tries up to S limits, which is O(n * S).
  - id: q.dsa.binary-search.3
    stem: What must be true about a yes or no test before you can binary search on the answer?
    options: ["The input list must be sorted", "Once the answer is yes for some value, it stays yes for every larger value (or every smaller one)", "The answer must be a power of two", "The test must run in O(1) time"]
    answer: 1
    explanation: Binary search needs a single flip point. The input does not have to be sorted at all; the candidate answers are what is ordered.
  - id: q.dsa.binary-search.4
    stem: About how many steps does a binary search need on a sorted list of one million items?
    options: ["About 20", "About 1,000", "About 500,000", "About 1,000,000"]
    answer: 0
    explanation: Each step halves the range, and 2^20 is just over one million.
assignment: >
  Houses stand on a long street at the positions in a list (not sorted, no two the same). You must put k Wi-Fi
  routers in k of the houses so that the smallest distance between any two routers is as large as possible.
  Write `widest_spacing(positions, k)` with binary search on the answer, plus a brute force that tries every
  choice of k houses, and compare the two on 500 random small inputs. Note how the search changes when you want
  the largest value that works instead of the smallest.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for binary search

The first signal is a sorted input and a request to find a value, a position, or where something would go, in
better than O(n) time. The second, easy to miss, is a question that asks for the smallest or largest value that
satisfies a condition: the least capacity, the shortest time, the slowest speed that still meets a limit. If
checking one candidate value is easy and the answer to "does this candidate work?" flips from no to yes only
once as the candidate grows, you can binary search over the candidates even though the input is not sorted.
Constraints help too: an answer range of up to 10^9 or more rules out trying values one by one.

## The template and its invariant

Keep a range `[lo, hi]` that always contains the answer, and loop `while lo < hi`. Look at `mid = (lo + hi) // 2`
and ask the yes or no question. If mid works, it might be the answer, so `hi = mid`. If it does not work, mid and
everything on its side are ruled out, so `lo = mid + 1`. When the loop ends, `lo == hi` and that is the answer.
For a search in a list, start with `lo, hi = 0, len(nums)` so that "not found" has a place to land. For a search
on the answer, choose `lo` as a value that might work and `hi` as a value that surely works. Every step halves
the range, so a range of size R takes about log2(R) steps.

## Common mistakes

- Not saying what lo and hi mean. Write the invariant as a comment before the loop, and check that each update keeps it.
- Mixing styles: an inclusive range with `while lo <= hi` needs `hi = mid - 1`, while a range that keeps mid needs `while lo < hi`. Mixing them loops forever or skips the answer.
- An update that does not shrink the range, so the loop never ends when two items are left.
- Starting the answer range too narrow, so the true answer is outside it.
- Binary searching on a condition that is not monotonic, so the flip point is not unique.

## Practise it

- Binary search: the classic shape, where the item itself is either found or not.
- Debug: binary search that never ends: check that every update keeps the range's meaning and always makes it smaller.
- Search a rotated sorted list: the list is no longer sorted as a whole, so ask what is still sorted around the midpoint.
- Slowest speed to finish on time: notice what the question asks you to find, and what is cheap to check.
