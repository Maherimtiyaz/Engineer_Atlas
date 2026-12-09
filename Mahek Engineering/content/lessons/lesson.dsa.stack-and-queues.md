---
id: lesson.dsa.stack-and-queues
title: Stacks and queues
type: text
track: dsa
topics: [Stack and queues]
est_min: 45
objectives:
  - Choose a stack when the most recent unfinished item must be dealt with first, and a queue when the oldest must.
  - Use a Python list as a stack and `collections.deque` as a queue, and explain why `list.pop(0)` is the wrong tool for a queue.
  - Keep a monotonic stack, whose items stay in sorted order, and explain why each item is pushed and popped at most once, so the scan is O(n).
prerequisites: [lesson.dsa.arrays]
real_world: >
  Every function call you make goes on the call stack, and an editor's undo history is a stack of changes.
  Parsers use stacks to match brackets and tags, and to evaluate expressions. Queues hold work in arrival order:
  print jobs, web requests waiting for a worker, messages in a broker, and the timestamps a rate limiter keeps
  for the last minute of requests.
visual: |
  Stack (last in, first out): simplify "/home/user/../docs"

     read "home"   push   [home]
     read "user"   push   [home, user]
     read ".."     pop    [home]                  <- undoes the most recent folder
     read "docs"   push   [home, docs]            ->  "/home/docs"

  Queue (first in, first out): hits in the last 1000 ms, at t = 2500

     left (oldest)                     right (newest)
     [ 1 | 100 | 1000 | 1001 | 2500 ]
       ^    ^     ^      ^
       all <= 2500 - 1000, so popleft() each   ->  [ 2500 ]  ->  1 hit
visual_alt: >
  Top: reading the parts of a path one by one. "home" and "user" are pushed onto a stack; ".." pops "user", the
  most recent folder; "docs" is pushed, leaving home and docs, which gives "/home/docs". Bottom: a queue of hit
  times 1, 100, 1000, 1001 and 2500. At time 2500 with a 1000 ms window, the four oldest times are too old and
  are removed from the left, leaving only 2500, so the count is 1.
visual_caption: A stack serves the newest item first; a queue serves the oldest first. Both add and remove in O(1).
references:
  - {resource: python-tutorial, role: primary, note: "Read the Data Structures chapter on using lists as stacks and as queues, and on collections.deque."}
  - {resource: neetcode-roadmap, role: secondary, note: "The roadmap groups practice problems by pattern; work through its stack group after this lesson."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for stack, queue and monotonic stack for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use the videos on stacks and queues for more practice."}
  - {resource: visualgo-animations, role: secondary, note: "Use the list animations, which include stack and queue, to watch push and pop step by step."}
walkthrough: |
  import random
  from collections import deque
  from itertools import combinations


  # Stack: simplify a Unix-style file path. ".." undoes the most recent folder: last in, first out.
  def simplify_path(path: str) -> str:
      stack: list[str] = []                 # invariant: stack holds the folders of the path read so far
      for part in path.split("/"):
          if part in ("", "."):
              continue                      # "//" and "." do not move anywhere
          if part == "..":
              if stack:
                  stack.pop()               # go up one folder (going up from "/" stays at "/")
          else:
              stack.append(part)
      return "/" + "/".join(stack)
  # O(n) time, O(n) space for a path of n characters


  # Monotonic stack: remove k digits from a number (keeping the order) to make it as small as possible.
  def remove_digits(num: str, k: int) -> str:
      stack: list[str] = []                 # invariant: digits on the stack never decrease from bottom to top
      for d in num:
          while k and stack and stack[-1] > d:
              stack.pop()                   # a bigger digit before a smaller one: dropping it helps most
              k -= 1
          stack.append(d)
      if k:
          stack = stack[:-k]                # digits are non-decreasing, so drop the last k
      return "".join(stack).lstrip("0") or "0"
  # O(n) time: each digit is pushed once and popped at most once. O(n) space.


  def remove_digits_brute(num: str, k: int) -> str:
      keep = len(num) - k                   # try every choice of digits to keep: O(C(n, k) * n) time
      if keep == 0:
          return "0"
      return str(min(int("".join(c)) for c in combinations(num, keep)))


  # Queue: count the requests seen in the last `window` milliseconds (a simple rate limiter).
  class RecentHits:
      def __init__(self, window_ms: int) -> None:
          self.window = window_ms
          self.times: deque[int] = deque()  # invariant: holds exactly the hits inside the window, oldest first

      def hit(self, t: int) -> int:
          """Record a hit at time t (times never go backwards); return hits in (t - window, t]."""
          self.times.append(t)
          while self.times[0] <= t - self.window:
              self.times.popleft()          # O(1) at the left end; list.pop(0) would shift every item
          return len(self.times)
  # Each hit is appended once and removed once: O(1) amortised time per call, O(w) space for w hits in the window.


  def recent_hits_brute(all_times: list[int], window: int) -> list[int]:
      return [sum(1 for s in all_times[: i + 1] if s > t - window) for i, t in enumerate(all_times)]   # O(n^2)


  assert simplify_path("/home/user/../docs/./notes/") == "/home/docs/notes"
  assert simplify_path("/../..") == "/"                     # going up from the root
  assert simplify_path("") == "/"                           # empty input
  assert simplify_path("/a") == "/a"                        # one folder
  assert simplify_path("/a//b///c/../../") == "/a"          # repeated slashes

  assert remove_digits("4321", 2) == "21"
  assert remove_digits("10200", 1) == "200"                 # leading zeros are dropped
  assert remove_digits("12345", 2) == "123"                 # already increasing: drop from the end
  assert remove_digits("7", 1) == "0"                       # one digit, all removed
  assert remove_digits("", 0) == "0"                        # empty input
  assert remove_digits("1111", 2) == "11"                   # duplicates

  r = RecentHits(1000)
  assert [r.hit(t) for t in [1, 100, 1000, 1001, 2500]] == [1, 2, 3, 3, 1]
  r = RecentHits(10)
  assert [r.hit(t) for t in [5, 5, 5]] == [1, 2, 3]         # duplicates at the same time

  for _ in range(2000):                                     # compare with the brute forces on random input
      num = "".join(random.choice("0123456789") for _ in range(random.randint(0, 8)))
      k = random.randint(0, len(num))
      assert remove_digits(num, k) == remove_digits_brute(num, k), (num, k)
      ts = sorted(random.randint(0, 60) for _ in range(random.randint(1, 15)))
      w = random.randint(1, 20)
      r = RecentHits(w)
      assert [r.hit(t) for t in ts] == recent_hits_brute(ts, w)
  print("all stack and queue checks passed")

  # Output:
  # all stack and queue checks passed
guided_exercise: >
  Run the program. Then trace `remove_digits("1432219", 3)` on paper: after each digit, write the stack and how
  many removals are left. You should finish with "1219", with the 4, the 3 and one 2 popped. Say in one sentence
  why the 1 at the start is never popped. Next, use `time.perf_counter` to time emptying a list of 100,000
  numbers with `pop(0)`, and a `deque` of the same numbers with `popleft()`. Repeat with 200,000 numbers and
  write down how each time changes when n doubles. One grows in step with n and the other much faster; explain
  why using what `pop(0)` has to do to the rest of the list.
independent_exercise: >
  Build a queue out of two Python lists used only as stacks (append and pop from the end): a class `TwoStackQueue`
  with `push(x)`, `pop()` and `peek()`, where `pop` and `peek` raise `IndexError` when the queue is empty. Every
  operation must be O(1) amortised: move items from one stack to the other only when you must. Test it against
  `collections.deque` with 10,000 random operations, including pops from an empty queue, and explain in two
  sentences why each item is moved at most once.
quiz:
  - id: q.dsa.stack-and-queues.1
    stem: Why does `RecentHits` use `collections.deque` instead of a list with `pop(0)`?
    options: ["A list cannot hold integers", "deque removes from the left in O(1), while list.pop(0) shifts every remaining item, which is O(n)", "deque keeps its items sorted", "list.pop(0) removes the newest item"]
    answer: 1
    explanation: A list is fast only at its right end. A deque is fast at both ends, which is what a queue needs.
  - id: q.dsa.stack-and-queues.2
    stem: "`remove_digits` has a `while` loop inside a `for` loop. What is its time complexity on n digits?"
    options: ["O(n^2), because the loops are nested", "O(n log n)", "O(n), because each digit is pushed once and popped at most once", "O(k * n)"]
    answer: 2
    explanation: Count the work per item, not per loop. All the pops together can never outnumber the pushes, so the total is at most 2n operations.
  - id: q.dsa.stack-and-queues.3
    stem: Which signal in a problem statement points most strongly to a stack?
    options: ["Items must be handled in the order they arrived", "The most recent unfinished item must be matched or undone first, as with nested brackets or a back button", "You must find the shortest path in a grid", "You need the k largest values"]
    answer: 1
    explanation: Nesting and undoing are last in, first out. Arrival order is a queue, shortest paths are graph search, and k largest is a heap.
  - id: q.dsa.stack-and-queues.4
    stem: In `remove_digits`, what is true of the stack after every step?
    options: ["It holds the digits in their original order with none removed", "Its digits never decrease from bottom to top", "Its digits never increase from bottom to top", "It is always exactly k digits long"]
    answer: 1
    explanation: That is the monotonic stack invariant. A new digit pops every bigger digit above it while removals remain, then goes on top.
assignment: >
  Write a `BrowserHistory` class with `visit(url)`, `back(steps)` and `forward(steps)`, each returning the
  current page, using two stacks. Visiting a new page must clear the forward history, and `back` or `forward`
  with more steps than are available must stop at the first or last page. Write tests for each rule and state the
  time complexity of every method.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a stack or a queue

Reach for a **stack** when the newest unfinished thing must be handled first: brackets or tags that must close in
the reverse order they opened, an expression to evaluate, an "undo" or "go back" step, or a walk that must return
to where it came from. Reach for a **queue** when things must be handled in the order they arrived: tasks waiting
their turn, events inside a time window, or the next layer of a search. A third signal is a question about the
"next greater", "previous smaller" or "nearest" item for every position, which a monotonic stack answers in one
pass instead of a nested loop.

## The template and its invariant

In Python, a list is a stack: `stack.append(x)` pushes, `stack.pop()` pops, `stack[-1]` peeks, and `if stack:`
checks it is not empty. A `collections.deque` is a queue: `q.append(x)` adds at the back and `q.popleft()`
removes from the front, both in O(1). For a monotonic stack, scan the input once; before pushing each item, pop
every item on top that breaks the order you want to keep, and do the work for each popped item at that moment.
Write the invariant as a comment, for example "the stack's values never decrease from bottom to top". Each item
is pushed once and popped at most once, so the scan is O(n) time and O(n) space even though the code has a loop
inside a loop.

## Common mistakes

- Calling `pop()` or reading `stack[-1]` on an empty stack. Check `if stack` first, and decide what an empty stack means for the answer.
- Forgetting the items left on the stack when the input ends. They often need handling too.
- Using `list.pop(0)` as a queue. It shifts every other item, so a loop of them becomes O(n^2).
- Reaching for a stack when order does not matter. If you only need to count things, a counter or a dictionary is simpler.
- Using the wrong comparison (`<` or `<=`) in a monotonic stack, so equal values are handled the wrong way.

## Practise it

- Balanced brackets: think about which opener each closer has to match.
- Evaluate reverse Polish notation: notice where the operands are when an operator arrives, and read the statement's rule about division carefully.
- Days until a warmer day: notice which earlier days are still waiting for an answer when a new day arrives.
