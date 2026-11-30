# 1.2 Data structures & complexity

Compiled from the daily plans. Add your own notes under each day.

## 2026-11-29

```
# 1.2 Data structures & complexity — Day 1: Big-O and dynamic arrays
Date: 2026-11-29

## Big-O in plain words
- Big-O = how the work grows when the input grows. Ignore constants.
- O(1): same time for any size. O(n): 10x data -> 10x time.
  O(n²): nested loops over the same data. O(log n): halving each step.
- Drop constants and smaller terms: 3n² + 5n + 2 -> O(n²).

## Python list = dynamic array
- Items sit side by side in memory, with spare room at the end.
- lst[i]          O(1)   jump straight to the slot
- append          O(1) on average (sometimes copies everything to a bigger block)
- insert(0,x)/pop(0)  O(n)  every item shifts one place
- x in list       O(n)   checks items one by one
- x in set        O(1) on average (hash table — coming on a later day)

## My guesses vs my results
| operation   | guess | growth per 10x n | Big-O |
| append      |       |                  |       |
| insert(0,x) |       |                  |       |
| x in list   |       |                  |       |
| x in set    |       |                  |       |
| pop() / pop(0) |    |                  |       |

## DSA warm-up
LeetCode 217 Contains Duplicate: nested loop O(n²) vs set O(n). Solved? ___

## Questions
-
```

## 2026-11-30

```
# 1.2 Data structures & complexity — Day 2: linked lists, stacks, queues
Date: 2026-11-30

## Linked list in plain words
- Each node holds a value and a pointer (`next`) to the following node.
- Nodes live anywhere in memory; the list is just the `head` pointer.
- Insert/remove at the head: O(1), no shifting.
- Find the i-th item or search for a value: O(n), you must walk the arrows.
- Trade-off vs a list (array): fast ends, slow indexing, more memory per item,
  and worse cache behaviour (1.1: jumping around memory is slow).

## Stack and queue
- Stack = LIFO (last in, first out): undo, the call stack, matching brackets.
  Python: use a list — append() and pop() are O(1) at the end.
- Queue = FIFO (first in, first out): task queues, BFS, request buffers.
  Python: use collections.deque — append() and popleft() are O(1).
  Never use list.pop(0) for a queue: O(n) per pop.

## Definitions
- node: one value + pointer(s)       - head / tail: first / last node
- singly vs doubly linked: one `next` arrow vs `next` and `prev`
- LIFO / FIFO                        - deque: double-ended queue

## My measurements (draining n items)
| items   | list.pop(0) | deque.popleft | LinkedQueue |
| 10,000  | ____        | ____          | ____        |
| 50,000  | ____        | ____          | ____        |
| 100,000 | ____        | ____          | ____        |
| 200,000 | ____        | ____          | ____        |
- My guess for list vs deque at 200k: ___x   Actual: ___x
- LinkedStack test printed 3 2 1? ___

## DSA warm-up
LeetCode 242 Valid Anagram: sort O(n log n) vs counting O(n). Solved? ___

## Questions
-
```
