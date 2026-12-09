---
id: lesson.dsa.monotonic-and-intervals
title: Monotonic stacks and queues, and interval sweeps
type: text
track: dsa
topics: [Stack and queues, Arrays]
est_min: 60
objectives:
  - Use a monotonic stack to find, for every item, the nearest smaller item on each side, and turn that into answers such as the largest rectangle under a skyline in O(n).
  - Use a monotonic deque to report the maximum of every sliding window in O(n), and explain why the deque never holds more than the window.
  - Solve interval problems by sorting and merging, or by a sweep line over start and end events, and get the tie rule for touching intervals right for half-open ranges.
prerequisites: [lesson.dsa.stack-and-queues, lesson.dsa.sliding-window, lesson.dsa.greedy]
real_world: >
  Monitoring dashboards show the peak CPU or latency over the last k samples, which is a sliding-window maximum
  that must keep up with a stream. Calendar apps find a free slot shared by several people by merging their busy
  intervals. Capacity planners, licence servers and database connection pools need the largest number of sessions
  open at once, which a sweep line over start and end times gives in one sorted pass.
visual: |
  Monotonic stack: largest rectangle under heights [2, 1, 5, 6, 2, 3]

     6 |          #                  @ = the best rectangle: height 5, indices 2..3, area 10
     5 |       @  @                  it is found at i = 4 (height 2), which pops 6 and then 5;
     4 |       @  @                  for 5, the first lower bar on the left is index 1, and on
     3 |       @  @     #            the right is index 4, so its width is 4 - 1 - 1 = 2
     2 | #     @  @  #  #
     1 | #  #  @  @  #  #
       └──────────────────
         0  1  2  3  4  5

  Monotonic deque: peaks of windows of 3 over [10, 30, 20, 5, 40, 15] (values shown, the code keeps indices)

      i=2  deque [30, 20]       peak 30   (10 was popped by 30)
      i=3  deque [30, 20, 5]    peak 30
      i=4  deque [40]           peak 40   (40 pops 5, 20 and 30)
      i=5  deque [40, 15]       peak 40

  Sweep line: sessions [1,5) [2,6) [5,8)

      time   1    2    5(close, then open)   6    8
      live   1    2    1 -> 2                1    0      peak 2, first reached at time 2
visual_alt: >
  First, a bar chart of heights 2, 1, 5, 6, 2 and 3. When the scan reaches the bar of height 2 at index 4, the
  stack pops the bars of height 6 and 5; the bar of height 5 reaches from index 2 to 3, a width of 2, which
  gives the best area, 10. Second, the deque for windows of size 3 over 10, 30, 20, 5, 40, 15: after index 2 it
  holds 30 and 20 and the peak is 30; after index 3 it holds 30, 20, 5; at index 4 the 40 pops everything, and
  the peak is 40 for the last two windows. Third, three sessions from 1 to 5, 2 to 6 and 5 to 8. Sweeping the
  times in order, the count of live sessions goes 1, 2, then at time 5 one closes before one opens so it goes
  1 and back to 2, then 1 and 0. The peak is 2, first reached at time 2.
visual_caption: Each pattern keeps a small, ordered summary of what it has seen, so every item is handled a constant number of times.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the stack, sliding window and intervals groups; try each problem before watching its solution."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for monotonic stack, sliding window maximum and intervals."}
  - {resource: python-tutorial, role: secondary, note: "Read the Data Structures chapter for lists as stacks and collections.deque."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use the stack and queue videos for another explanation."}
walkthrough: |
  import random
  from collections import deque


  # Monotonic stack: the largest rectangle that fits under a skyline of buildings of width 1
  # (for example, the biggest banner you can hang across neighbouring buildings).
  def largest_banner(heights: list[int]) -> int:
      stack: list[int] = []                         # invariant: indices whose heights strictly increase upwards
      best = 0
      for i, h in enumerate(heights + [0]):         # a final 0 flushes everything left on the stack
          while stack and heights[stack[-1]] >= h:
              top = stack.pop()                     # h is the first lower building to the right of `top`
              left = stack[-1] if stack else -1     # the item below is the first lower one to its left
              best = max(best, heights[top] * (i - left - 1))
          stack.append(i)
      return best
  # O(n) time: each index is pushed once and popped once. O(n) space.


  def largest_banner_brute(heights: list[int]) -> int:
      best = 0                                      # try every start and end: O(n^2)
      for i in range(len(heights)):
          low = heights[i]
          for j in range(i, len(heights)):
              low = min(low, heights[j])
              best = max(best, low * (j - i + 1))
      return best


  # Monotonic queue: the peak CPU reading in each window of the last k samples.
  def window_peaks(samples: list[int], k: int) -> list[int]:
      if k <= 0:
          raise ValueError("k must be positive")
      q: deque[int] = deque()                       # invariant: indices inside the window, values strictly decreasing
      out = []
      for i, x in enumerate(samples):
          while q and samples[q[-1]] <= x:
              q.pop()                               # an older, smaller reading can never be a peak again
          q.append(i)
          if q[0] <= i - k:
              q.popleft()                           # the front has slid out of the window
          if i >= k - 1:
              out.append(samples[q[0]])             # the front is the largest reading in the window
      return out
  # O(n) time: each index enters and leaves the deque at most once. O(k) space.


  def window_peaks_brute(samples: list[int], k: int) -> list[int]:
      return [max(samples[i:i + k]) for i in range(len(samples) - k + 1)]   # O(n * k)


  # Intervals 1, merge: the free slots shared by several calendars inside a working day [start, end).
  # Meetings are half-open [s, e): a meeting ending at 10 and one starting at 10 do not overlap.
  def shared_free_time(calendars: list[list[tuple[int, int]]], start: int, end: int) -> list[tuple[int, int]]:
      busy = sorted(m for cal in calendars for m in cal if m[0] < m[1])
      free, cursor = [], start                      # invariant: everything before cursor is busy or reported
      for s, e in busy:
          if s > cursor:
              free.append((cursor, min(s, end)))    # a gap before this meeting
          cursor = max(cursor, e)
          if cursor >= end:
              break
      if cursor < end:
          free.append((cursor, end))
      return [(a, b) for a, b in free if a < b]
  # O(n log n) time for the sort, O(n) space.


  def shared_free_time_brute(calendars, start, end):
      """Mark every minute: O(n * D) for a day of D minutes."""
      taken = [False] * (end - start)
      for cal in calendars:
          for s, e in cal:
              for t in range(max(s, start), min(e, end)):
                  taken[t - start] = True
      free, run = [], None
      for t in range(start, end + 1):
          is_free = t < end and not taken[t - start]
          if is_free and run is None:
              run = t
          if not is_free and run is not None:
              free.append((run, t))
              run = None
      return free


  # Intervals 2, sweep line: the most sessions open at once, and when that first happens.
  def peak_sessions(sessions: list[tuple[int, int]]) -> tuple[int, int | None]:
      events = []
      for s, e in sessions:
          if s < e:
              events.append((s, 1))
              events.append((e, -1))
      events.sort()                                 # at the same time, -1 sorts before +1: close before open
      live = best = 0
      when = None
      for t, delta in events:
          live += delta
          if live > best:
              best, when = live, t
      return best, when
  # O(n log n) time, O(n) space.


  def peak_sessions_brute(sessions):
      best, when = 0, None
      for t in sorted({s for s, e in sessions if s < e}):   # the peak always starts at some session's start
          live = sum(1 for s, e in sessions if s <= t < e)
          if live > best:
              best, when = live, t
      return best, when


  assert largest_banner([2, 1, 5, 6, 2, 3]) == 10       # heights 5 and 6, width 2
  assert largest_banner([]) == 0
  assert largest_banner([4]) == 4
  assert largest_banner([3, 3, 3]) == 9                   # equal heights
  assert window_peaks([10, 30, 20, 5, 40, 15], 3) == [30, 30, 40, 40]
  assert window_peaks([7, 7, 7], 2) == [7, 7]
  assert window_peaks([1, 2], 5) == []                    # window longer than the input
  assert shared_free_time([[(9, 10), (12, 13)], [(9, 11), (14, 15)]], 8, 17) == [(8, 9), (11, 12), (13, 14), (15, 17)]
  assert shared_free_time([[(9, 10)], [(10, 11)]], 9, 11) == []        # touching meetings leave no gap
  assert shared_free_time([], 9, 17) == [(9, 17)]
  assert shared_free_time([[(7, 20)]], 9, 17) == []
  assert peak_sessions([(1, 5), (2, 6), (5, 8)]) == (2, 2)            # the one ending at 5 closes before 5 opens
  assert peak_sessions([]) == (0, None)
  assert peak_sessions([(3, 3)]) == (0, None)                          # empty session

  for _ in range(2000):                                   # compare with the brute forces on random input
      hs = [random.randint(0, 6) for _ in range(random.randint(0, 10))]
      assert largest_banner(hs) == largest_banner_brute(hs), hs
      k = random.randint(1, 5)
      assert window_peaks(hs, k) == window_peaks_brute(hs, k), (hs, k)
      cals = [[tuple(sorted(random.sample(range(0, 25), 2))) for _ in range(random.randint(0, 3))]
              for _ in range(random.randint(0, 3))]
      lo = random.randint(0, 10)
      hi = random.randint(lo, 24)
      assert shared_free_time(cals, lo, hi) == shared_free_time_brute(cals, lo, hi), (cals, lo, hi)
      ss = [(random.randint(0, 10), random.randint(0, 10)) for _ in range(random.randint(0, 8))]
      assert peak_sessions(ss) == peak_sessions_brute(ss), ss
  print("all monotonic and interval checks passed")

  # Output:
  # all monotonic and interval checks passed
guided_exercise: >
  Run the program. Then trace `largest_banner([2, 1, 5, 6, 2, 3])` on paper: after each index, write the stack
  as heights and every area computed when something is popped. You should see 6 (from the 6), 10 (from the 5),
  then 8 from the bar of height 2 when the final 0 arrives, among others. Next, change `>=` to `>` in the
  `while` condition of `largest_banner` and rerun the random comparison. It still passes (when we ran 3,000
  random cases there were no mismatches); explain why, using which of several equal bars is popped last and how
  wide its rectangle is. Finally, change `events.sort()` in `peak_sessions` to
  `events.sort(key=lambda ev: (ev[0], -ev[1]))`, so opens sort before closes at the same time, and call
  `peak_sessions([(1, 5), (2, 6), (5, 8)])`. It returns `(3, 5)`, which is wrong for half-open sessions. Say in one
  sentence for which kind of interval (closed `[s, e]`) that answer would be right.
independent_exercise: >
  Write `longest_calm_run(samples, limit)` that returns the length of the longest run of consecutive samples whose
  largest and smallest values differ by at most `limit`. Use a variable-size window with two monotonic deques,
  one whose values decrease (for the maximum) and one whose values increase (for the minimum), and shrink the
  window from the left while the difference is too big. Test it with no samples, one sample, all equal samples,
  `limit = 0` and a strictly increasing list, and compare it with an O(n^2) brute force on 2,000 random lists.
  Explain in two sentences why the whole function is O(n) even though it has loops inside a loop.
quiz:
  - id: q.dsaadv.5
    stem: In `largest_banner`, a bar is popped when a lower or equal bar arrives at index i. What width does its rectangle get?
    options: ["i - left - 1, where left is the index now on top of the stack (or -1 if it is empty)", "Always 1", "i minus the bar's own index", "The number of bars still on the stack"]
    answer: 0
    explanation: The bar below it on the stack is the nearest lower bar to its left, and i is the first lower or equal bar to its right, so the rectangle spans everything strictly between them.
  - id: q.dsaadv.6
    stem: "`window_peaks` runs on a stream of n samples with window size k. What are its time and space costs?"
    options: ["O(n * k) time and O(1) space", "O(n log k) time and O(k) space, like a heap", "O(n) time and O(n) space", "O(n) time and O(k) space, because each index enters and leaves the deque once and the deque only holds indices inside the window"]
    answer: 3
    explanation: The pops are paid for by the pushes, so the total work is O(n). Indices outside the window are removed from the front, so at most k are held.
  - id: q.dsaadv.7
    stem: Sessions are half-open `[start, end)`. Two sessions are `[1, 5)` and `[5, 9)`. With events sorted so that closes come before opens at the same time, what is the peak?
    options: ["2, because both are live at time 5", "1, because the first one closes at 5 before the second opens", "0", "It depends on the order the sessions were given"]
    answer: 1
    explanation: Half-open means the first session is no longer live at 5. Sorting (time, -1) before (time, +1) applies that rule; the opposite order would report 2.
  - id: q.dsaadv.8
    stem: You must find the free slots shared by several calendars. Why sort all busy intervals by start time first?
    options: ["Python cannot compare tuples otherwise", "Sorting removes duplicate meetings", "After sorting, every gap appears as a start that is later than the furthest end seen so far, so one pass finds them all", "Sorting by end time would be wrong"]
    answer: 2
    explanation: Sorted by start, the scan only needs to remember the furthest end so far (the cursor). Any start beyond it is a gap. The sort is the O(n log n) part.
assignment: >
  Write `assign_rooms(meetings)` that gives every half-open meeting `[start, end)` a room number, reusing a room as
  soon as its meeting has ended, and uses as few rooms as possible. Sort the meetings by start, keep a min-heap of
  `(end, room)` for rooms in use and a min-heap of free room numbers; a meeting of length zero needs no room, so
  give it None. Check that no two meetings in one room overlap, that the number of rooms used equals the peak
  from `peak_sessions`, and that it handles no meetings, meetings of length zero and meetings that touch. Run it against the checks on 2,000 random inputs and state
  its time and space complexity.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for these patterns

A question about the **nearest smaller or larger item on each side** of every position (spans, how far a bar
can stretch, the next taller building) points to a monotonic stack. A **maximum or minimum of every window**
of a fixed or moving size points to a monotonic deque; a heap also works but costs O(n log k) and needs stale
entries removed. **Intervals** come in two shapes: if the answer is a set of ranges (merge, union, gaps, free
time), sort by start and sweep with a cursor; if the answer is a count over time (how many at once, the busiest
moment), turn each interval into an open and a close event and sweep them in order.

## The templates and their invariants

Monotonic stack: before pushing index i, pop every index whose value breaks the order, and do the work for
each popped index then, because i is its first smaller (or larger) item to the right and the new top is its
nearest to the left. Monotonic deque: pop from the back every index that can never be the answer again, push i,
drop the front if it has left the window, and read the answer at the front. Both are O(n) because every index
is pushed once and popped at most once. For a sweep line, the invariant is "after handling every event at or
before time t, `live` is the number of intervals that contain t", which holds only if the tie rule matches
the interval type: closes before opens for half-open intervals, opens before closes for closed ones.

## Trade-offs and failure modes

- Forgetting the items still on the stack when the input ends. A sentinel (a final 0, or infinity) flushes them.
- Storing values instead of indices in the deque, so you cannot tell when the front has left the window.
- Using the wrong tie rule in a sweep, which gives answers that are off by one exactly when intervals touch.
- Assuming the input is sorted or that every interval has start below end; filter or validate empty and reversed intervals.
- A sweep over events is O(n log n) for the sort. When times are small integers, a difference array over the time range is O(n + T) and can be faster.
