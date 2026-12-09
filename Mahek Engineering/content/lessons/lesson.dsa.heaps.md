---
id: lesson.dsa.heaps
title: Heaps with heapq and top k
type: text
track: dsa
topics: [Heaps]
est_min: 45
objectives:
  - Explain the min-heap invariant and how a Python list stores a heap as a tree.
  - Use heapq (heappush, heappop, heapify, heapreplace) and state the cost of each operation.
  - Solve "repeatedly take the smallest" and "top k" problems with a heap, and explain why a top-k heap stays at size k.
prerequisites: [lesson.dsa.trees]
real_world: >
  Operating system schedulers, job queues and timers keep the next task to run at the top of a priority queue.
  Dijkstra's shortest-path algorithm, used in route planners, is built on a heap. Monitoring tools that show
  the slowest requests or the busiest users out of millions keep only a small heap of the current top k
  instead of sorting everything.
visual: |
  A min-heap stored in a list: parent of i is (i - 1) // 2, children are 2i + 1 and 2i + 2.

     index:  0  1  2  3  4  5
     list:  [1, 3, 2, 5, 9, 8]

                 1            every parent <= its children
               /   \          the smallest item is always at index 0
              3     2
             / \   /
            5   9 8

  Top k (k = 3) with a min-heap: the root is the weakest of the best three.
     new item 7 arrives, heap holds [3, 5, 9]   7 > root 3  -> replace 3, heap becomes [5, 7, 9]
     new item 4 arrives, heap holds [5, 7, 9]   4 < root 5  -> ignore it
visual_alt: >
  The list [1, 3, 2, 5, 9, 8] drawn as a tree: 1 at the root, 3 and 2 as its children, 5 and 9 under 3, and 8
  under 2. Every parent is no larger than its children, so the smallest value is at index 0. Below, a top-k
  example with k equal to 3: the heap holds 3, 5 and 9; a new item 7 is larger than the root 3, so it replaces
  it; then a new item 4 is smaller than the new root 5, so it is ignored.
visual_caption: A heap only keeps parents in order with their children, which is cheap to maintain and always puts the smallest item on top.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the heap / priority queue group of the roadmap; try each problem before watching its solution video."}
  - {resource: python-tutorial, role: secondary, note: "The official tutorial; its brief tour of the standard library includes a short heapq example."}
  - {resource: visualgo-animations, role: secondary, note: "Use the binary heap animations to watch items move up and down as they are inserted and removed."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for heaps or priority queues for more worked examples."}
walkthrough: |
  import heapq
  import random


  # The heap invariant, by hand: in a list-based min-heap, every parent is <= its children.
  # For index i, the children are at 2*i + 1 and 2*i + 2, and the parent is at (i - 1) // 2.
  def is_min_heap(a: list) -> bool:
      return all(a[(i - 1) // 2] <= a[i] for i in range(1, len(a)))


  h = []
  for x in [5, 3, 8, 1, 9, 2]:
      heapq.heappush(h, x)                  # O(log n): add at the end, swap upward while smaller than parent
      assert is_min_heap(h)
  assert h[0] == 1                          # the smallest item is always at index 0: O(1) to read
  assert [heapq.heappop(h) for _ in range(len(h))] == [1, 2, 3, 5, 8, 9]   # pops come out sorted


  # Pattern 1, repeatedly take the smallest: combine files two at a time, where combining
  # sizes a and b costs a + b. Always combining the two smallest gives the cheapest total.
  def combine_cost(sizes: list[int]) -> int:
      heap = list(sizes)
      heapq.heapify(heap)                   # O(n): faster than n pushes
      total = 0
      while len(heap) > 1:                  # invariant: heap holds the sizes of the files still separate
          a = heapq.heappop(heap)
          b = heapq.heappop(heap)
          total += a + b
          heapq.heappush(heap, a + b)       # the combined file goes back in as one file
      return total
  # n files: n - 1 rounds of O(log n) work, so O(n log n) time, O(n) space.


  def combine_cost_brute(sizes: list[int]) -> int:
      files, total = list(sizes), 0
      while len(files) > 1:
          files.sort()                      # re-sort and pop(0) every round: O(n) or more per round, O(n^2) total
          a, b = files.pop(0), files.pop(0)
          total += a + b
          files.append(a + b)
      return total


  # Pattern 2, top k: keep a min-heap of the best k seen so far; its root is the weakest of them.
  # Here: the k slowest requests in a log of (milliseconds, request id) pairs, slowest first.
  def slowest_requests(log: list[tuple[int, str]], k: int) -> list[tuple[int, str]]:
      heap = []                             # invariant: heap holds the k slowest requests seen so far
      for entry in log:
          if len(heap) < k:
              heapq.heappush(heap, entry)
          elif entry > heap[0]:             # slower than the fastest of the current k
              heapq.heapreplace(heap, entry)   # pop the root and push the new entry in one O(log k) step
      return sorted(heap, reverse=True)     # O(k log k) to put the k winners in order
  # n requests: O(n log k) time, O(k) extra space.


  def slowest_requests_brute(log, k):
      return sorted(log, reverse=True)[:k]  # O(n log n) time, O(n) space


  assert combine_cost([4, 3, 2, 6]) == 29               # 2+3=5, 5+4=9, 9+6=15; 5+9+15 = 29
  assert combine_cost([]) == 0                            # empty input: nothing to combine
  assert combine_cost([10]) == 0                          # one file: nothing to combine
  assert combine_cost([5, 5, 5]) == 25                    # duplicates: 5+5=10, 10+5=15
  assert combine_cost([1, 2]) == 3

  log = [(120, "r1"), (900, "r2"), (45, "r3"), (900, "r4"), (300, "r5")]
  assert slowest_requests(log, 2) == [(900, "r4"), (900, "r2")]   # duplicates of the time are both kept
  assert slowest_requests(log, 3) == [(900, "r4"), (900, "r2"), (300, "r5")]
  assert slowest_requests([], 3) == []                     # empty input
  assert slowest_requests([(7, "only")], 1) == [(7, "only")]   # one element
  assert slowest_requests(log, 10) == slowest_requests_brute(log, 10)   # k larger than n

  for _ in range(1000):                                     # compare with the brute force on random input
      sizes = [random.randint(1, 50) for _ in range(random.randint(0, 20))]
      assert combine_cost(sizes) == combine_cost_brute(sizes)
      reqs = [(random.randint(0, 50), f"r{i}") for i in range(random.randint(0, 30))]
      k = random.randint(1, 8)
      assert slowest_requests(reqs, k) == slowest_requests_brute(reqs, k)
  print("all heap checks passed")

  # Output:
  # all heap checks passed
guided_exercise: >
  Run the program. Then, on paper, push 5, 3, 8, 1, 9, 2 into an empty min-heap one at a time: add each item at
  the end of the list and swap it with its parent while it is smaller. You should end with [1, 3, 2, 5, 9, 8];
  print `h` after the pushes to check. Next, trace `combine_cost([4, 3, 2, 6])` and write the heap after every
  round. Finally, time `combine_cost` against `combine_cost_brute` on 20,000 random sizes with
  `time.perf_counter()`. The sorted-list version re-sorts and shifts the list every round, so it should be many
  times slower (when we tried it, more than 40 times); write down your own numbers.
independent_exercise: >
  Write `rooms_needed(meetings)` that takes a list of (start, end) times and returns the smallest number of
  rooms so that no two meetings in the same room overlap (a meeting that ends at 10 frees its room for one that
  starts at 10). Sort the meetings by start time and keep a min-heap of end times of the rooms in use. Test it
  with no meetings, one meeting, meetings that only touch, and several meetings at exactly the same time, and
  state its time and space complexity.
quiz:
  - id: q.dsa.heaps.1
    stem: You keep a min-heap of size k while scanning n items to find the k largest. What are the time and extra space?
    options: ["O(n log n) time, O(n) space", "O(n log k) time, O(k) space", "O(k log n) time, O(1) space", "O(n) time, O(n) space"]
    answer: 1
    explanation: Each of the n items costs at most one O(log k) heap operation, and the heap never holds more than k items.
  - id: q.dsa.heaps.2
    stem: To find the k largest items, why use a min-heap rather than a max-heap?
    options: ["Python has no max-heap, so there is no choice", "The root of a min-heap is the weakest of the current k, which is exactly the item to compare and replace", "A min-heap sorts the items as they arrive", "A max-heap would use more memory"]
    answer: 1
    explanation: Each new item only needs to beat the weakest of the best k so far. A min-heap keeps that one at the top, so the check is O(1) and the swap is O(log k).
  - id: q.dsa.heaps.3
    stem: Python's heapq only provides a min-heap. How do you use it as a max-heap of numbers?
    options: ["Call heapq.reverse() first", "Push the negated values and negate again when you pop", "Sort the list in reverse after every push", "Use heapq.heappop(-1)"]
    answer: 1
    explanation: Negating flips the order, so the largest number becomes the smallest key. For tuples, negate the part you want ordered from largest to smallest.
  - id: q.dsa.heaps.4
    stem: Which statement about `h = [9, 7, 4, 1]; heapq.heapify(h)` is true?
    options: ["h is now sorted: [1, 4, 7, 9]", "h[0] is 1, but the rest of h is not necessarily sorted", "heapify returns a new list and leaves h unchanged", "heapify takes O(n log n) time and is slower than pushing each item"]
    answer: 1
    explanation: A heap only promises that every parent is no larger than its children, so the smallest item is at index 0. Here h becomes [1, 7, 4, 9], which is a valid heap but not sorted. heapify works in place in O(n) time.
assignment: >
  Write a `RunningMedian` class with `add(x)` and `median()`, using two heaps: a max-heap (negated values) for
  the smaller half and a min-heap for the larger half, kept within one item of each other in size. Add asserts
  for one item, an even number of items, duplicates and negative numbers, and compare `median()` after every
  `add` with `statistics.median` on 1,000 random lists.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a heap

Look for words such as "k largest", "k smallest", "top k", "k closest", "most frequent k", or for a process that
repeatedly takes the smallest or largest item while new items keep arriving: scheduling, merging, combining,
"next event". If you only need the single smallest item once, `min()` is enough; if you need everything in
order once, `sorted()` is enough. A heap pays off when you need the current smallest again and again while the
collection changes, or when k is much smaller than n.

## The template and its invariant

A min-heap is a list where every parent is no larger than its children (`a[(i - 1) // 2] <= a[i]`), so `a[0]` is
the smallest item. `heapq.heappush` and `heapq.heappop` keep that true in O(log n), `heapq.heapify` builds a heap
from a list in O(n), and `heapq.heapreplace` pops the root and pushes a new item in one O(log n) step. For "top
k largest", keep a min-heap of at most k items: push until it has k, then replace the root whenever a new item
beats it. The invariant is "the heap holds the best k seen so far, and its root is the weakest of them", which
gives O(n log k) time and O(k) space. For a max-heap, push negated keys. Push tuples such as `(priority, item)`
to order by priority; if two priorities can be equal and the items cannot be compared, add a counter in the
middle: `(priority, counter, item)`.

## Common mistakes

- Expecting the heap list to be sorted. Only `h[0]` is guaranteed; pop repeatedly or call `sorted` to get order.
- Using a max-heap of all n items for top k, which costs O(n) space and O(n log n) time instead of O(n log k).
- Forgetting that heapq is a min-heap and getting the smallest items when you wanted the largest.
- Pushing tuples whose second element cannot be ordered (such as dicts or tree nodes), which raises `TypeError` when two first elements tie.
- Calling `heappush` on a list that was never heapified.

## Practise it

- k-th largest element: one value from the ordering, where duplicates count separately.
- k most frequent values: the items are ranked by how often they occur, and the ties have a stated order.
- k closest points to the origin: the items are ranked by a distance you compute from each point.
