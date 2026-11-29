"""Day 1 build: see Big-O with your own eyes.

Times four operations on Python lists and sets for growing n, then prints
how much slower each one got when n grew 10x.
  ~1x slower  -> O(1)  (size does not matter)
  ~10x slower -> O(n)  (work grows with size)
Run:  python3 measure.py
"""
import sys
import time

SIZES = [1_000, 10_000, 100_000, 1_000_000]
REPEAT = 1_000  # how many times we do the small operations


def timed(fn):
    start = time.perf_counter()
    fn()
    return time.perf_counter() - start


def per_op_append(n):
    lst = []
    return timed(lambda: [lst.append(i) for i in range(n)]) / n


def per_op_insert_front(n):
    lst = list(range(n))
    return timed(lambda: [lst.insert(0, -1) for _ in range(REPEAT)]) / REPEAT


def per_op_in_list(n):
    lst = list(range(n))
    return timed(lambda: [(-1 in lst) for _ in range(REPEAT // 10)]) / (REPEAT // 10)


def per_op_in_set(n):
    s = set(range(n))
    return timed(lambda: [(-1 in s) for _ in range(REPEAT)]) / REPEAT


TESTS = [
    ("append", per_op_append),
    ("insert(0, x)", per_op_insert_front),
    ("x in list", per_op_in_list),
    ("x in set", per_op_in_set),
]

print(f"{'operation':<14}" + "".join(f"{n:>12,}" for n in SIZES) + "   growth per 10x n")
for name, fn in TESTS:
    times = [fn(n) for n in SIZES]
    growth = (times[-1] / times[0]) ** (1 / (len(SIZES) - 1))
    cells = "".join(f"{t * 1e9:>10.0f}ns" for t in times)
    print(f"{name:<14}{cells}   x{growth:.1f}")

print("\nBonus: the list grabs extra room in steps (that is why append is O(1) on average)")
lst, last = [], sys.getsizeof([])
for i in range(40):
    lst.append(i)
    size = sys.getsizeof(lst)
    if size != last:
        print(f"  length {len(lst):>3}: {size} bytes")
        last = size
