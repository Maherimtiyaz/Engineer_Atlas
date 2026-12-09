---
id: lesson.dsa.dynamic-programming
title: "Dynamic programming: from recursion to a table"
type: text
track: dsa
topics: [Dynamic programming]
est_min: 50
objectives:
  - Recognise problems with overlapping subproblems and an optimal or counting answer built from smaller answers.
  - Turn a correct recursive solution into a memoised one, and then into a table filled bottom-up.
  - Define the state, the recurrence and the base cases of a 1D and a 2D dynamic programme, and state their time and space complexity.
prerequisites: [lesson.dsa.arrays]
real_world: >
  Comparing two versions of a file line by line, as diff tools do, can be solved with a table over pairs of
  line positions. Spell checkers rank suggestions by edit distance, another table over pairs of prefixes. Route planners,
  text justification in typesetting and speech recognition all follow the same idea: solve each small
  subproblem once, store the answer, and build bigger answers from stored ones.
visual: |
  1D: best(i) = longest increasing picks ending at index i, for nums = [3, 1, 4, 1, 5]

     plain recursion (best(4) asks every earlier index):

                       best(4)
             ┌───────┬────┴───┬────────┐
          best(0) best(1)  best(2)   best(3)
                         ┌────┴───┐
                      best(0)  best(1)      <- solved again: memoise or tabulate

     table, filled left to right:
       i      0  1  2  3  4
       nums   3  1  4  1  5
       best   1  1  2  1  3      answer = max(best) = 3

  2D: paths(r, c) = paths from above + paths from the left, '#' is a wall

       1  1  1  1
       1  #  1  2
       1  1  2  4     <- answer in the bottom-right cell
visual_alt: >
  Top: a recursion tree for the longest increasing subsequence of 3, 1, 4, 1, 5. best(4) calls best(0) to
  best(3), and best(2) calls best(0) and best(1) again, so the same subproblems repeat. Below it, a one-row
  table fills best from left to right as 1, 1, 2, 1, 3, and the answer is the largest value, 3. Bottom: a grid
  of 3 rows and 4 columns with a wall in row 2, column 2; each cell holds the sum of the cell above and the cell
  to its left, giving 4 paths in the bottom-right corner.
visual_caption: Find the repeated subproblems, give each one a cell, and fill the cells in an order where every cell it needs is already done.
references:
  - {resource: neetcode-roadmap, role: primary, note: "The roadmap groups practice problems by pattern; work through its 1-D and 2-D dynamic programming groups after this lesson."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for dynamic programming for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use its videos on recursion first if writing the recursive version is still hard."}
walkthrough: |
  import random
  from functools import lru_cache
  from itertools import combinations


  # 1D example: the length of the longest strictly increasing subsequence (items in order, not necessarily
  # next to each other). State: best(i) = length of the longest increasing subsequence that ENDS at index i.

  # Step 1, plain recursion: correct, but it solves the same best(j) again and again.
  def lis_recursive(nums: list[int]) -> int:
      def best(i: int) -> int:
          return 1 + max((best(j) for j in range(i) if nums[j] < nums[i]), default=0)
      return max((best(i) for i in range(len(nums))), default=0)
  # O(2^n) time in the worst case (a sorted list), O(n) space for the call stack


  # Step 2, memoisation: the same recursion, but each best(i) is computed once and remembered.
  def lis_memo(nums: list[int]) -> int:
      @lru_cache(maxsize=None)
      def best(i: int) -> int:
          return 1 + max((best(j) for j in range(i) if nums[j] < nums[i]), default=0)
      return max((best(i) for i in range(len(nums))), default=0)
  # O(n^2) time (n states, each looks at up to n earlier states), O(n) space


  # Step 3, a table filled bottom-up: the same states, in an order where every answer needed is ready.
  def lis_table(nums: list[int]) -> int:
      best = [1] * len(nums)                       # best[i] = longest increasing run of picks ending at i
      for i in range(len(nums)):
          for j in range(i):                       # every smaller index is already final
              if nums[j] < nums[i]:
                  best[i] = max(best[i], best[j] + 1)
      return max(best, default=0)
  # O(n^2) time, O(n) space


  def lis_brute(nums: list[int]) -> int:           # try every subsequence: O(2^n * n)
      for size in range(len(nums), 0, -1):
          for picks in combinations(nums, size):   # combinations keep the original order
              if all(a < b for a, b in zip(picks, picks[1:])):
                  return size
      return 0


  # 2D example: count the paths from the top-left to the bottom-right of a grid, moving only right or down,
  # never entering a wall '#'. State: paths(r, c) = number of ways to reach cell (r, c).
  def grid_paths(grid: list[str]) -> int:
      if not grid or not grid[0]:
          return 0
      rows, cols = len(grid), len(grid[0])
      paths = [[0] * cols for _ in range(rows)]
      for r in range(rows):
          for c in range(cols):
              if grid[r][c] == "#":
                  continue                         # a wall: 0 ways to stand here
              if r == 0 and c == 0:
                  paths[r][c] = 1                  # base case: one way to be at the start
                  continue
              from_above = paths[r - 1][c] if r > 0 else 0
              from_left = paths[r][c - 1] if c > 0 else 0
              paths[r][c] = from_above + from_left
      return paths[-1][-1]
  # O(rows * cols) time and space (one row of the table is enough for O(cols) space)


  def grid_paths_brute(grid: list[str]) -> int:   # walk every path: exponential time
      if not grid or not grid[0]:
          return 0
      rows, cols = len(grid), len(grid[0])

      def walk(r: int, c: int) -> int:
          if r >= rows or c >= cols or grid[r][c] == "#":
              return 0
          if (r, c) == (rows - 1, cols - 1):
              return 1
          return walk(r + 1, c) + walk(r, c + 1)
      return walk(0, 0)


  assert lis_table([10, 9, 2, 5, 3, 7, 101, 18]) == 4        # for example 2, 3, 7, 18
  assert lis_table([]) == 0                                    # empty input
  assert lis_table([7]) == 1                                   # one element
  assert lis_table([4, 4, 4]) == 1                             # duplicates: strictly increasing
  assert lis_table([5, 4, 3, 2, 1]) == 1                       # decreasing
  assert lis_table(list(range(2000))) == 2000                  # a long sorted list

  assert grid_paths(["...", "...", "..."]) == 6
  assert grid_paths(["...", ".#.", "..."]) == 2               # the wall blocks the middle
  assert grid_paths([]) == 0                                   # empty grid
  assert grid_paths(["."]) == 1                                # one cell
  assert grid_paths(["#"]) == 0                                # the start is a wall
  assert grid_paths([".#", "#."]) == 0                         # no way through
  assert grid_paths(["." * 15] * 15) == 40116600               # C(28, 14) paths

  for _ in range(300):                                         # every version agrees on random input
      nums = [random.randint(0, 9) for _ in range(random.randint(0, 10))]
      assert lis_recursive(nums) == lis_memo(nums) == lis_table(nums) == lis_brute(nums)
      rows, cols = random.randint(1, 5), random.randint(1, 5)
      grid = ["".join(random.choice("..#") for _ in range(cols)) for _ in range(rows)]
      assert grid_paths(grid) == grid_paths_brute(grid)
  print("all dynamic-programming checks passed")

  # Output:
  # all dynamic-programming checks passed
guided_exercise: >
  Run the program. Then count the work: add a global counter to `lis_recursive` that goes up by one on every
  call of `best`, and run it on `list(range(n))` for n = 5, 10 and 20. You should see 31, 1023 and 1048575
  calls, which is 2^n - 1: every call of best(i) on a sorted list makes calls for all smaller indices. Add the
  same counter inside `best` in `lis_memo` and see the body run only n times. Next, time `grid_paths_brute` and `grid_paths`
  on `["." * 13] * 13` with `time.perf_counter()`; on a typical laptop the brute force takes around two seconds
  and the table well under a millisecond. Finally, rewrite `grid_paths` to keep only one row of the table and
  check that all the asserts still pass.
independent_exercise: >
  Write `min_path_cost(grid)` where `grid` is a list of lists of non-negative numbers: return the smallest sum of
  the cells on a path from the top-left to the bottom-right that moves only right or down (for
  [[1, 3, 1], [1, 5, 1], [4, 2, 1]] the answer is 7). Write the recursive version first, then the memoised one,
  then the table. State the state, the recurrence and the base cases in a comment, test a 1 x 1 grid, a single
  row, a single column and a grid of equal values, compare the table with the recursive version on small random
  grids, and give the time and space complexity.
quiz:
  - id: q.dsa.dynamic-programming.1
    stem: Which two properties tell you a problem suits dynamic programming?
    options: ["The input is sorted and has no duplicates", "The answer can be built from answers to smaller subproblems, and the same subproblems come up many times", "The problem asks for one value in a list", "Every choice can be made greedily without looking back"]
    answer: 1
    explanation: Optimal substructure lets you combine smaller answers; overlapping subproblems are why storing them pays off.
  - id: q.dsa.dynamic-programming.2
    stem: A memoised recursion has n states and each state loops over up to n earlier states. What is its time complexity?
    options: ["O(n)", "O(n log n)", "O(n^2)", "O(2^n)"]
    answer: 2
    explanation: Time is the number of states times the work per state, here n times n. Memoisation makes sure each state is computed once.
  - id: q.dsa.dynamic-programming.3
    stem: The table for `grid_paths` on an r x c grid uses O(r * c) space. How can you lower it to O(c)?
    options: ["Use a dict instead of a list of lists", "Keep only the previous row, since each cell needs only the cell above and the cell to its left", "Fill the table from the bottom-right instead", "It cannot be lowered"]
    answer: 1
    explanation: When a row depends only on the row before it, one row (updated in place from left to right) holds everything the next cell needs.
  - id: q.dsa.dynamic-programming.4
    stem: In a bottom-up table, in what order must the cells be filled?
    options: ["Any order, as long as every cell is filled once", "So that every cell a cell depends on is filled before it", "Always from the last index to the first", "In random order to avoid bias"]
    answer: 1
    explanation: The recurrence reads other cells, so those cells must already hold their final answers. The base cases come first.
assignment: >
  Write `count_decodings(digits)` for a code where 'A' = 1, ..., 'Z' = 26: return how many ways a string of
  digits can be read as letters ("226" can be BZ, VF or BBF, so 3; a '0' can only be part of 10 or 20). Give the
  recursive, memoised and table versions, test empty input, a leading '0', "10", "100" and a long string of
  1s, and state the complexity of each version.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for dynamic programming

Look for a request for the number of ways, the minimum or maximum cost, the longest or shortest of something, or
whether something is possible at all, together with choices made step by step (take or skip an item, move right
or down, match or skip a character). If a recursive answer is easy to write but calls itself with the same
arguments again and again, storing those answers is dynamic programming. If one locally best choice is always
safe, a greedy method is simpler; if you must list every solution rather than count them, it is backtracking.

## The template and its invariant

1. **State**: decide what one subproblem is and name it, for example best(i) = the answer for the items ending
   at index i, or paths(r, c) = the answer for the cell at row r, column c.
2. **Recurrence**: write the answer for a state from smaller states, and the **base cases** that need no others.
3. **Recursion, then memoise**: code it recursively and add `functools.lru_cache` (or a dict); it is now correct
   and polynomial.
4. **Table**: fill a list (1D) or a list of lists (2D) in an order where every cell a cell reads is already final.
   That is the invariant: when you compute a cell, all the cells it uses hold their final answers.

Time is the number of states times the work per state; space is the number of states, and often drops to one
row or a few variables when a cell only reads the cells just before it.

## Common mistakes

- A state that leaves out something the future depends on, so two different situations share one stored answer.
- Missing or wrong base cases, such as treating an empty input as impossible when it should count as one way.
- Filling the table in the wrong order, so a cell reads a neighbour that is still 0.
- Off-by-one errors between the input index and the table index when the table has an extra row or column for the empty prefix.
- Memoising on a mutable argument such as a list, which `lru_cache` cannot hash; pass indices instead.

## Practise it

- Climbing stairs: count the ways to reach a step when each move covers a small fixed number of steps.
- Non-adjacent maximum sum: pick values from a list for the largest total, where two neighbours can never both be picked.
- Fewest coins: make an exact amount from coin values you can reuse as often as you like, using as few coins as possible.
- Longest common subsequence: compare two strings and measure how much of their order they share.
