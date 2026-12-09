---
id: lesson.dsa.range-queries
title: Range queries with prefix sums, Fenwick trees and segment trees
type: text
track: dsa
topics: [Arrays, Trees]
est_min: 65
objectives:
  - Choose between prefix sums, a Fenwick tree and a segment tree from how often the data changes and which operation the query needs.
  - Implement a Fenwick tree (point add, range sum) and an iterative segment tree (point set, range query for any associative operation), and explain the O(log n) cost of each step.
  - Prove an implementation correct in practice by cross-checking it against a brute force on thousands of random queries and updates, including empty ranges and arrays of size 0 and 1.
prerequisites: [lesson.dsa.arrays, lesson.dsa.trees, lesson.dsa.solving-unseen-problems]
real_world: >
  Metrics systems answer "how many requests between 10:00 and 10:15?" while late events keep changing old
  minutes. Order books and trading tools ask for the lowest price over a range of ticks, leaderboards need the
  rank of a score (a count of smaller scores), and databases keep running counts to estimate how many rows a
  range filter will return. When the data never changes, prefix sums are enough; when it changes between
  queries, a Fenwick tree or segment tree keeps both sides fast.
visual: |
  values (0-based):  5   3   8   0   6   2   7   4

  Fenwick tree (1-based); tree[i] holds the sum of the block that ends at i, of size i & -i
     i:          1   2   3   4   5   6   7   8
     block:     [1] [1-2][3] [1-4][5] [5-6][7] [1-8]
     tree[i]:    5   8   8  16   6   8   7  35
     prefix(6) = tree[6] + tree[4] = 8 + 16 = 24       (6 -> 4 -> 0: clear the lowest bit)
     add at 3  touches tree[3], tree[4], tree[8]        (3 -> 4 -> 8: add the lowest bit)

  Segment tree for min (node i has children 2i and 2i+1; leaves at 8..15)
                         [1] 0
                 [2] 0             [3] 2
             [4] 3    [5] 0    [6] 2    [7] 4
            5    3   8    0   6    2   7    4
     query(2, 6) = min of values[2:6] = min(node 5, node 6) = min(0, 2) = 0
visual_alt: >
  The values 5, 3, 8, 0, 6, 2, 7, 4. The Fenwick tree stores, at positions 1 to 8, the sums of blocks: position 1
  holds 5, position 2 holds values 1 to 2 summing to 8, position 3 holds 8, position 4 holds values 1 to 4
  summing to 16, position 5 holds 6, position 6 holds values 5 to 6 summing to 8, position 7 holds 7, and
  position 8 holds all eight values, 35. The sum of the first 6 values is tree 6 plus tree 4, 24, found by
  clearing the lowest set bit each step; an update at position 3 touches positions 3, 4 and 8. Below, a segment
  tree for the minimum: the root is 0, its children are 0 and 2, the next level is 3, 0, 2 and 4, and the leaves
  are the values. The minimum of values 2 to 5 combines two whole nodes, 0 and 2, giving 0.
visual_caption: Both trees split any range into O(log n) stored blocks, so a query or an update touches O(log n) entries.
references:
  - {resource: visualgo-animations, role: primary, note: "Use the Fenwick tree and segment tree animations to watch updates and range queries step by step."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for prefix sum, Fenwick tree and segment tree."}
  - {resource: neetcode-roadmap, role: secondary, note: "Use the roadmap's arrays and trees groups to practise the prefix sum problems these structures build on."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use it for another explanation of arrays and trees."}
walkthrough: |
  import random
  from itertools import accumulate


  # Recap: prefix sums answer any range sum in O(1) after O(n) set-up, but one change costs O(n) to rebuild.
  def build_prefix(values: list[int]) -> list[int]:
      return [0, *accumulate(values)]               # prefix[i] = sum of values[0:i]


  def range_sum_prefix(prefix: list[int], lo: int, hi: int) -> int:
      return prefix[hi] - prefix[lo]                # sum of values[lo:hi], half-open


  # Fenwick tree (binary indexed tree): point add and prefix sum, both O(log n).
  class Fenwick:
      def __init__(self, values: list[int]) -> None:
          self.n = len(values)
          self.tree = [0] + list(values)            # 1-based: tree[i] holds the sum of a block ending at i
          for i in range(1, self.n + 1):            # O(n) build: push each block total into its parent
              parent = i + (i & -i)
              if parent <= self.n:
                  self.tree[parent] += self.tree[i]

      def add(self, index: int, delta: int) -> None:
          i = index + 1
          while i <= self.n:
              self.tree[i] += delta
              i += i & -i                           # i & -i is the lowest set bit: the size of i's block

      def prefix(self, count: int) -> int:
          """Sum of the first `count` values."""
          total, i = 0, count
          while i > 0:
              total += self.tree[i]
              i -= i & -i
          return total

      def range_sum(self, lo: int, hi: int) -> int:
          return self.prefix(hi) - self.prefix(lo)  # sum of values[lo:hi]


  # Segment tree: point set and range query for any associative operation (here min), both O(log n).
  class SegmentTree:
      def __init__(self, values: list[int], op=min, identity=float("inf")) -> None:
          self.n, self.op, self.identity = len(values), op, identity
          self.tree = [identity] * self.n + list(values)    # leaves at n..2n-1, node i has children 2i, 2i+1
          for i in range(self.n - 1, 0, -1):
              self.tree[i] = op(self.tree[2 * i], self.tree[2 * i + 1])

      def set(self, index: int, value) -> None:
          i = index + self.n
          self.tree[i] = value
          while i > 1:                              # recompute every ancestor on the way to the root
              i //= 2
              self.tree[i] = self.op(self.tree[2 * i], self.tree[2 * i + 1])

      def query(self, lo: int, hi: int):
          """op over values[lo:hi]; identity for an empty range."""
          left, right = self.identity, self.identity
          lo, hi = lo + self.n, hi + self.n
          while lo < hi:                            # climb from both ends, taking whole nodes that fit
              if lo & 1:
                  left = self.op(left, self.tree[lo])
                  lo += 1
              if hi & 1:
                  hi -= 1
                  right = self.op(self.tree[hi], right)
              lo //= 2
              hi //= 2
          return self.op(left, right)               # keeps left-to-right order, so non-commutative ops work


  # Worked example: requests per minute for a dashboard. Late log lines add to old minutes, and the
  # dashboard asks for the total and the quietest minute of any time range.
  per_minute = [5, 3, 8, 0, 6, 2, 7, 4]
  fw = Fenwick(per_minute)
  st = SegmentTree(per_minute)
  assert fw.range_sum(2, 6) == 8 + 0 + 6 + 2 == 16
  assert st.query(2, 6) == 0
  fw.add(3, 9)                                      # 9 late requests arrive for minute 3
  st.set(3, per_minute[3] + 9)
  per_minute[3] += 9
  assert fw.range_sum(2, 6) == 25 and st.query(2, 6) == 2
  assert range_sum_prefix(build_prefix(per_minute), 2, 6) == 25

  # Edge cases
  assert Fenwick([]).range_sum(0, 0) == 0 and SegmentTree([]).query(0, 0) == float("inf")
  assert Fenwick([7]).range_sum(0, 1) == 7 and SegmentTree([7]).query(0, 1) == 7
  assert st.query(4, 4) == float("inf")             # empty range gives the identity
  concat = SegmentTree(list("abcde"), op=lambda a, b: a + b, identity="")
  assert concat.query(1, 4) == "bcd"                # order is kept for a non-commutative op

  for _ in range(300):                              # compare with a brute force on random operations
      n = random.randint(0, 40)
      vals = [random.randint(-50, 50) for _ in range(n)]
      fw, st, mx = Fenwick(vals), SegmentTree(vals), SegmentTree(vals, op=max, identity=float("-inf"))
      for _ in range(60):
          lo = random.randint(0, n)
          hi = random.randint(lo, n)
          assert fw.range_sum(lo, hi) == sum(vals[lo:hi])
          assert st.query(lo, hi) == min(vals[lo:hi], default=float("inf"))
          assert mx.query(lo, hi) == max(vals[lo:hi], default=float("-inf"))
          assert range_sum_prefix(build_prefix(vals), lo, hi) == sum(vals[lo:hi])
          if n:
              i, v = random.randrange(n), random.randint(-50, 50)
              fw.add(i, v - vals[i])
              st.set(i, v)
              mx.set(i, v)
              vals[i] = v
  print("all range query checks passed")

  # Output:
  # all range query checks passed
guided_exercise: >
  Run the program. Then trace `Fenwick([5, 3, 8, 0, 6, 2, 7, 4]).add(2, 9)` by hand: write each value of i and
  check that it touches tree[3], tree[4] and tree[8], then trace `prefix(6)` and check it reads tree[6] and
  tree[4]. Next, measure the trade-off: on 100,000 random values, time 2,000 rounds of "change one value, then
  ask one range sum", once rebuilding the prefix sums after every change and once with a Fenwick tree. When we
  ran it, rebuilding took about 5 s and the Fenwick tree about 0.03 s; your numbers will differ, but the gap
  should be more than 100 times. Finally, find a bug that the tests miss: in `SegmentTree.query`, change
  `right = self.op(self.tree[hi], right)` to `right = self.op(right, self.tree[hi])` and run the program. It
  still prints that all checks passed, because min and max do not care about order and the "abcde" example
  happens to work. Now query a string tree built from "abcdefg" for the range 1 to 4: it returns "dbc", not
  "bcd". Add a random check against `"".join(vals[lo:hi])` to the test loop so this bug can never come back.
independent_exercise: >
  Write `count_smaller_before(values)` that returns, for each position, how many earlier values are strictly
  smaller (for example, how many earlier scores a new score beats). Compress the values to ranks 0..m-1 with
  sorting and a dictionary, then scan left to right with a `Fenwick` of counts: query the prefix below the rank,
  then add 1 at the rank. Test it with an empty list, one value, all equal values, negative numbers and a
  strictly decreasing list, compare it with an O(n^2) brute force on 2,000 random lists, and state the time and
  space complexity of both.
quiz:
  - id: q.dsaadv.9
    stem: The data never changes after loading and you must answer a million range-sum queries. Which is the best fit?
    options: ["A segment tree, because it is the most general", "Prefix sums: O(n) to build once, then O(1) per query", "A Fenwick tree, because it is O(log n) per query", "Recomputing each sum with a loop"]
    answer: 1
    explanation: With no updates, nothing beats one subtraction per query. The trees only pay off when values change between queries.
  - id: q.dsaadv.10
    stem: In a Fenwick tree, what does `i & -i` give, and why does it matter?
    options: ["The parent of i in a binary heap", "The number of set bits in i", "The value of the element at i", "The lowest set bit of i, which is the size of the block tree[i] covers and the step to the next index"]
    answer: 3
    explanation: Adding it moves up to the next block that contains i (for an update); subtracting it moves to the block just before (for a prefix sum). Each step changes one bit, so there are O(log n) steps.
  - id: q.dsaadv.11
    stem: You need the minimum of any range while single values keep changing. Why is a segment tree used here instead of a Fenwick tree?
    options: ["A Fenwick tree answers a range by subtracting two prefixes, and minimum has no inverse operation to subtract with", "A Fenwick tree cannot be updated", "A segment tree uses less memory", "Minimum is not associative"]
    answer: 0
    explanation: Range sum is prefix(hi) - prefix(lo), but you cannot undo a minimum. The segment tree combines whole nodes inside the range, so it only needs an associative operation and an identity.
  - id: q.dsaadv.12
    stem: An implementation passes every hand-written assert. What makes a random brute-force cross-check worth adding?
    options: ["It makes the code faster", "It replaces the need to state the complexity", "It tries thousands of shapes you did not think of, such as empty ranges, size 0 and 1 and repeated updates, and compares each with code that is obviously correct", "It proves the code correct for every input"]
    answer: 2
    explanation: Random testing finds the cases you did not write. It does not prove correctness, and it only finds bugs the brute force and the chosen operations can expose, as the order bug in the guided exercise shows.
assignment: >
  Build `MetricStore(minutes)` for a dashboard: `record(minute, count)` adds late or new requests to a minute,
  `total(lo, hi)` returns the requests in minutes lo to hi - 1, and `quietest(lo, hi)` returns the smallest
  per-minute count in that range. Use a Fenwick tree for the totals and a segment tree for the minimum, and raise
  `ValueError` for a minute outside the range. Cross-check it against a plain list on 1,000 random operation
  sequences, and write three sentences on when you would instead rebuild prefix sums once per hour.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a range structure

The question asks for a sum, count, minimum or maximum **over a contiguous range**, many times. First ask whether
the data changes between queries. If it never changes, build **prefix sums** once: O(n) set-up and O(1) per
query. If single values change and the operation has an inverse (sum, count, xor), a **Fenwick tree** is short
and fast: O(log n) per update and per query, O(n) space. If the operation has no inverse (min, max, gcd, or
combining in order), use a **segment tree**: O(log n) per update and query, O(n) space with the iterative
layout. Counting "how many earlier values are smaller" turns into prefix sums over value ranks, so it is a
Fenwick tree problem too.

## The templates and their invariants

Fenwick: index i (1-based) stores the sum of the i & -i values ending at i. An update climbs with
`i += i & -i`, a prefix sum walks down with `i -= i & -i`, and a range sum is two prefixes subtracted. Segment
tree: leaves sit at positions n to 2n - 1, and node i stores `op(tree[2i], tree[2i + 1])`. An update changes a
leaf and recomputes its ancestors; a query climbs from both ends of the half-open range, taking a node whenever
it lies wholly inside, and must keep the left and right results in order so that operations that are not
commutative still work. Keep the API half-open (`lo` included, `hi` not) so that an empty range is `lo == hi`.

## Trade-offs and failure modes

- Off-by-one between the 0-based API and the 1-based Fenwick array; hide the shift inside `add` and `prefix`.
- Using a Fenwick tree for min or max: subtraction gives wrong answers, not errors.
- Forgetting the identity (0 for sum, infinity for min, "" for concatenation), so empty ranges crash or lie.
- Rebuilding prefix sums after every update turns each update into O(n); with many updates that is the slowest option.
- In Python, the constant factor is large: for small n or few queries, a plain `sum(values[lo:hi])` may be faster and is far easier to get right. Measure before choosing.
