---
id: lesson.dsa.backtracking
title: Backtracking with choose, explore, un-choose
type: text
track: dsa
topics: [Backtracking]
est_min: 45
objectives:
  - Write a recursive backtracking function with the choose, explore, un-choose steps and a clear base case.
  - Prune a branch as soon as the partial solution breaks a rule, and explain why that saves work.
  - Estimate the size of the search tree to state the time cost, and keep the extra space to the depth of the recursion.
prerequisites: [lesson.dsa.trees]
real_world: >
  Sudoku and crossword solvers, timetable and seating planners, puzzle games, regular-expression engines and
  configuration tools that must find settings meeting many rules at once all search by trying a choice, checking
  the rules, and stepping back when a choice leads nowhere. When every answer must be listed, or no faster idea
  is known, backtracking with good pruning is the standard tool.
visual: |
  4 queens, one queen per row; the choice at each level is the column.

  row 0:          c0               c1  ...
                /    \              |
  row 1:     c2       c3           c3
             |        |            |
  row 2:   (none)     c1           c0
            dead     |             |
  row 3:   end    (none)           c2   -> solution [1, 3, 0, 2]
                 dead end

  choose   cols.append(c)       mark c and both diagonals as used
  explore  place(row + 1)
  undo     cols.pop()           unmark them, then try the next column
visual_alt: >
  A search tree for 4 queens with one queen per row. Starting with column 0 in row 0, row 1 can use column 2 or
  3. Column 2 leaves no safe column in row 2, a dead end. Column 3 allows column 1 in row 2, but then row 3 has
  no safe column, another dead end. Starting with column 1 in row 0 leads to columns 3, 0 and 2 in the next rows,
  which is the solution 1, 3, 0, 2. Below, the three steps of backtracking: choose a column and mark it and its
  diagonals as used, explore the next row, then undo the choice and try the next column.
visual_caption: Backtracking walks a tree of partial solutions, cutting off a branch the moment it breaks a rule.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the backtracking group of the roadmap; try each problem before watching its solution video."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for recursion and backtracking for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use it for another explanation of recursion."}
walkthrough: |
  import itertools


  # Backtracking: build a solution one choice at a time; after exploring a choice, undo it and try the next.
  # Worked example: place n queens on an n x n board so that no two attack each other
  # (no shared row, column or diagonal). One queen goes in each row; the choice is its column.
  def n_queens(n):
      solutions, cols = [], []                      # cols[r] = column of the queen in row r
      used_col, used_diag, used_anti = set(), set(), set()
      calls = 0

      def place(row):
          nonlocal calls
          calls += 1
          if row == n:                              # every row has a queen: record a copy
              solutions.append(cols[:])
              return
          for c in range(n):
              if c in used_col or row - c in used_diag or row + c in used_anti:
                  continue                          # prune: this square is attacked, skip the whole branch
              cols.append(c)                        # choose
              used_col.add(c); used_diag.add(row - c); used_anti.add(row + c)
              place(row + 1)                        # explore
              cols.pop()                            # un-choose: leave the state as it was before
              used_col.remove(c); used_diag.remove(row - c); used_anti.remove(row + c)

      place(0)
      return solutions, calls
  # Time: bounded by O(n!) placements (at most n choices in row 0, n - 1 in row 1, ...), far fewer with pruning.
  # Space: O(n) for the current board, the three sets and the recursion depth, plus the output.


  def n_queens_brute(n):
      """Generate every permutation of columns (n! boards), then check the diagonals of each."""
      out = []
      for perm in itertools.permutations(range(n)):
          if len({r - c for r, c in enumerate(perm)}) == n and len({r + c for r, c in enumerate(perm)}) == n:
              out.append(list(perm))
      return out


  def show(cols):
      return ["".join("Q" if c == q else "." for c in range(len(cols))) for q in cols]


  sols, calls = n_queens(4)
  assert sols == [[1, 3, 0, 2], [2, 0, 3, 1]]
  assert show(sols[0]) == [".Q..", "...Q", "Q...", "..Q."]

  # Edge cases: n = 0 has one solution (the empty board); 2 and 3 have none; 1 has one.
  assert n_queens(0)[0] == [[]]
  assert n_queens(1)[0] == [[0]]
  assert n_queens(2)[0] == [] and n_queens(3)[0] == []

  known = {1: 1, 2: 0, 3: 0, 4: 2, 5: 10, 6: 4, 7: 40, 8: 92}
  for n, count in known.items():
      sols, calls = n_queens(n)
      assert len(sols) == count
      assert sorted(sols) == n_queens_brute(n)        # same boards as the brute force
      assert len({tuple(s) for s in sols}) == len(sols)   # no board is reported twice

  sols, calls = n_queens(8)
  print("8 queens:", len(sols), "solutions,", calls, "calls to place; brute force checks 40320 boards")
  print("all backtracking checks passed")

  # Output:
  # 8 queens: 92 solutions, 2057 calls to place; brute force checks 40320 boards
  # all backtracking checks passed
guided_exercise: >
  Run the program. Then draw the search tree for 4 queens by hand, as in the diagram, and mark every place
  where a column is skipped because it is attacked. Next, make two deliberate bugs, one at a time, and run
  `n_queens(4)` after each. First change `solutions.append(cols[:])` to `solutions.append(cols)`: the result is
  `[[], []]`, because both entries are the same list, which is empty again once the search has undone every
  choice. Undo that, then replace the three `remove` calls with `pass`: now no solution is found at all, because
  the used columns and diagonals are never freed for the next branch. Finally, put both versions back and compare
  the work for n = 10: count the calls to `place` (35,539) against the 3,628,800 boards the brute force checks,
  and time both with `time.perf_counter()` on your own machine.
independent_exercise: >
  Write `palindrome_splits(s)` that returns every way to cut the string `s` into pieces that are all palindromes
  (they read the same backwards), for example "aab" gives [["a", "a", "b"], ["aa", "b"]]. Choose the length of
  the next piece, skip it at once if it is not a palindrome, recurse on the rest, then undo. Test it with the
  empty string, one character, "aaa" (repeated letters), and a string with no palindrome longer than one letter,
  and compare it with a brute force that tries every way to place cuts. State its time and space complexity.
quiz:
  - id: q.dsa.backtracking.1
    stem: A backtracking search builds solutions of length n and, at depth i, has at most n - i choices left. What bounds its time and extra space?
    options: ["O(n!) leaves times the work per leaf, and O(n) extra space for the recursion and the current partial solution", "O(n log n) time and O(1) space", "O(n^2) time and O(n^2) space", "O(2^n) space, since every branch is stored"]
    answer: 0
    explanation: The search tree has at most n * (n - 1) * ... * 1 leaves. Only the current path is kept in memory, so the extra space is the depth of the recursion, plus whatever the output needs.
  - id: q.dsa.backtracking.2
    stem: After the recursive call returns, why does a backtracking function undo its choice?
    options: ["To save memory", "So the shared state is exactly as it was before the choice, ready for the next option", "Because Python requires it", "To sort the solutions"]
    answer: 1
    explanation: All branches share one partial solution and one set of marks. If a choice is not undone, it leaks into its sibling branches and they search the wrong problem.
  - id: q.dsa.backtracking.3
    stem: Where should pruning happen?
    options: ["Only at the leaves, once a full solution is built", "As early as possible, as soon as a partial solution breaks a rule that more choices cannot fix", "Never; pruning can lose answers", "Only in the first level of the tree"]
    answer: 1
    explanation: Pruning at depth d cuts off the whole subtree below it. Checking only complete solutions is the brute force.
  - id: q.dsa.backtracking.4
    stem: A backtracking function appends `path` to its results without copying it. What happens?
    options: ["Nothing; it works", "Every stored result is the same list object, which changes as the search goes on and usually ends empty", "Python raises an error", "Only the last result is lost"]
    answer: 1
    explanation: Appending stores a reference to the list, not a snapshot of it. Store `path[:]` or `list(path)` instead.
assignment: >
  Write `sentences(text, words)` that returns every way to split `text` into words from the set `words`, as
  strings joined by spaces, using backtracking. Add asserts for empty text, text that cannot be split, a word
  that is a prefix of another word, and a word used more than once, and compare it with a brute force that tries
  every set of cut positions on 500 random short inputs.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for backtracking

The statement asks for **all** of something: every arrangement, every subset, every way to split, place or
fill. Or it asks whether **any** arrangement meets a set of rules, and the input is small (often n of 20 or
less), which is a hint that an exponential search is expected. Words such as "all combinations", "every
possible", "generate", "place so that no two..." and puzzles with rules on a board are the usual signals.

## The template and its invariant

Write a recursive function that receives how far the solution has got. If the solution is complete, record a
copy and return. Otherwise loop over the choices for the next step; skip any choice that breaks a rule
(pruning); otherwise choose it (change the shared state), explore (recurse), and un-choose it (change the state
back). The invariant is "when a call returns, the shared state is exactly as it was when the call began". That
is what lets every branch reuse one list and one set of marks. The time is the size of the search tree, which
is exponential or factorial; pruning makes the tree smaller but rarely changes the worst case. The extra space
is the depth of the recursion plus the output.

## Common mistakes

- Storing the partial solution itself instead of a copy, so every result ends up the same list.
- Forgetting to undo one part of a choice, such as a mark in a set, so sibling branches see a wrong state.
- Producing the same answer twice in a different order. Give the choices an order (for example, only pick items after the last one picked) when order does not matter.
- When the input has repeated values, sort it and skip a value equal to the one just tried at the same level.
- Pruning too late: checking the rules only on complete solutions turns backtracking back into brute force.

## Practise it

- All subsets: each value is either in or out, and the empty set counts.
- All permutations: every value is used exactly once, and the order matters.
- Combinations that reach a target: a value may repeat, but the same combination in another order must not.
