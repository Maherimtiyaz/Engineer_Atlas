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
