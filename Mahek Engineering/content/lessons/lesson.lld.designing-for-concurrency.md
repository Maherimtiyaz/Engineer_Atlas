---
id: lesson.lld.designing-for-concurrency
title: Designing classes for concurrency
type: text
track: lld
topics: [OOP, Threads, Synchronization]
est_min: 60
objectives:
  - Find check-then-act and read-modify-write races in a class, and prove one with a test that starts many threads at the same moment.
  - Make a class thread-safe by writing down its invariant and guarding every access to the state behind it with one lock.
  - Use immutable value objects as snapshots that threads can share without locks, and replace them as a whole.
  - Choose between a lock and a queue with a single owner thread, and keep slow I/O outside any lock.
prerequisites: [lesson.lld.exercise-ticket-booking, lesson.lld.dataclasses-and-value-objects]
real_world: >
  Web servers, background workers and API clients run many threads at once, and shared objects such as rate
  limiters, caches, connection pools and counters are where concurrency bugs live. The bugs rarely show in
  unit tests, then appear under load as a limit that lets through five times its capacity, a counter that
  drifts, or a request queue frozen behind one lock held during a slow network call. Python's global
  interpreter lock does not prevent them: it stops two threads running bytecode at the same moment, not a
  thread switch between your check and your update, and free-threaded builds of Python remove it entirely.
visual: |
  check-then-act without a lock                 with a lock around the whole decision
  T1: tokens > 0 ? yes ───┐                     T1: ┌ lock ── tokens>0? yes ── tokens -= 1 ┐ unlock
  T2: tokens > 0 ? yes ──┐│  (both saw 1)       T2:   waits ........................... ┌ lock ── tokens>0? no ┐
  T1:          tokens -= 1 ┘│                      
  T2:          tokens -= 1  ┘ -> tokens = -1       invariant 0 <= tokens <= capacity always holds

  lock                                   queue + one owner thread
  many threads ──► [lock] ──► state      many threads ──► queue ──► owner thread ──► state
  short critical sections only           no shared state; back-pressure from a bounded queue
visual_alt: >
  On the left, two threads both check that one token is left before either takes it, so both take it and the
  count goes to minus one. On the right, the check and the update happen inside one lock, so the second thread
  waits and then sees no tokens. Below, two designs: many threads using a lock around shared state with short
  critical sections, or many threads sending messages to a bounded queue that one owner thread reads, so no
  state is shared at all.
visual_caption: A race is a gap between deciding and acting; a lock or a single owner removes the gap.
references:
  - {resource: python-tutorial, role: primary, note: "Read the multi-threading section in the second part of the brief tour of the standard library."}
  - {resource: ostep-book, role: supplementary, note: "Read the concurrency chapters on locks and condition variables for what happens underneath."}
  - {resource: pytest-docs, role: further, note: "Use the documentation on running tests repeatedly and on fixtures to make concurrency tests reusable."}
walkthrough: |
  # Thread-safe classes: a token-bucket rate limiter, a bounded cache and a queue owner.
  # Run: python3 concurrency.py   (or: pytest -q concurrency.py)
  import queue
  import threading
  import time
  from collections import OrderedDict
  from dataclasses import dataclass
  from typing import Callable, Hashable


  # ===== 1) The bug: check-then-act without a lock =====
  class UnsafeLimiter:
      def __init__(self, capacity: int) -> None:
          self.tokens = capacity

      def allow(self) -> bool:
          if self.tokens > 0:              # check ...
              time.sleep(0.001)            # (widens the gap so the race shows up every run)
              self.tokens -= 1             # ... then act: another thread may have acted in between
              return True
          return False


  # ===== 2) An immutable config snapshot and a locked token bucket =====
  @dataclass(frozen=True)
  class Limits:
      capacity: int            # burst size
      per_second: float        # refill rate

      def __post_init__(self) -> None:
          if self.capacity < 1 or self.per_second <= 0:
              raise ValueError(f"bad limits: {self}")


  class TokenBucket:
      """Invariant: 0 <= tokens <= capacity. Every read and write of _tokens and
      _last happens while holding _lock, so no thread sees a half-done update."""

      def __init__(self, limits: Limits, clock: Callable[[], float] = time.monotonic) -> None:
          self._limits = limits              # replaced as a whole, never mutated
          self._clock = clock
          self._lock = threading.Lock()
          self._tokens = float(limits.capacity)
          self._last = clock()

      def allow(self, cost: float = 1.0) -> bool:
          with self._lock:
              limits = self._limits          # one consistent snapshot for this call
              now = self._clock()
              self._tokens = min(limits.capacity, self._tokens + (now - self._last) * limits.per_second)
              self._last = now
              if self._tokens >= cost:
                  self._tokens -= cost
                  return True
              return False

      def reconfigure(self, limits: Limits) -> None:
          with self._lock:                   # swap the whole object; clamp tokens to the new cap
              self._limits = limits
              self._tokens = min(self._tokens, limits.capacity)


  # ===== 3) A bounded LRU cache that never holds its lock during a slow load =====
  class BoundedCache:
      def __init__(self, max_items: int) -> None:
          self._data: OrderedDict[Hashable, object] = OrderedDict()
          self._max = max_items
          self._lock = threading.Lock()

      def get_or_load(self, key: Hashable, load: Callable[[], object]) -> object:
          with self._lock:
              if key in self._data:
                  self._data.move_to_end(key)
                  return self._data[key]
          value = load()                     # slow I/O happens outside the lock
          with self._lock:
              self._data[key] = value        # two threads may both load; last write wins (accepted trade-off)
              self._data.move_to_end(key)
              while len(self._data) > self._max:
                  self._data.popitem(last=False)
              return value

      def __len__(self) -> int:
          with self._lock:
              return len(self._data)


  # ===== 4) No lock at all: one thread owns the state, others send it messages =====
  class CounterOwner:
      def __init__(self) -> None:
          self._inbox: queue.Queue = queue.Queue(maxsize=1000)   # bounded: producers wait when full
          self.totals: dict[str, int] = {}
          self._thread = threading.Thread(target=self._run)
          self._thread.start()

      def add(self, key: str, n: int) -> None:
          self._inbox.put((key, n))

      def close(self) -> None:
          self._inbox.put(None)              # sentinel: stop after everything before it
          self._thread.join()

      def _run(self) -> None:
          while (msg := self._inbox.get()) is not None:
              key, n = msg
              self.totals[key] = self.totals.get(key, 0) + n   # only this thread touches totals


  # ===== tests =====
  def hammer(fn: Callable[[], object], n_threads: int) -> list:
      results, barrier = [], threading.Barrier(n_threads)
      lock = threading.Lock()

      def worker() -> None:
          barrier.wait()                     # start every thread at the same moment
          r = fn()
          with lock:
              results.append(r)

      threads = [threading.Thread(target=worker) for _ in range(n_threads)]
      for t in threads:
          t.start()
      for t in threads:
          t.join()
      return results


  class FakeClock:
      def __init__(self) -> None:
          self.now = 1000.0

      def __call__(self) -> float:
          return self.now


  def test_unsafe_limiter_overshoots() -> None:
      unsafe = UnsafeLimiter(capacity=10)
      allowed = sum(hammer(unsafe.allow, 50))
      print(f"unsafe limiter allowed {allowed} of 50 with capacity 10; tokens left {unsafe.tokens}")
      assert allowed > 10


  def test_bucket_never_exceeds_capacity_under_threads() -> None:
      bucket = TokenBucket(Limits(capacity=10, per_second=1), clock=FakeClock())
      assert sum(hammer(bucket.allow, 50)) == 10


  def test_refill_and_reconfigure() -> None:
      clock = FakeClock()
      bucket = TokenBucket(Limits(capacity=5, per_second=2), clock=clock)
      assert [bucket.allow() for _ in range(6)] == [True] * 5 + [False]
      clock.now += 1.0                       # 1 s at 2 tokens/s = 2 tokens
      assert [bucket.allow() for _ in range(3)] == [True, True, False]
      clock.now += 100                       # refill is capped at capacity
      bucket.reconfigure(Limits(capacity=2, per_second=2))
      assert [bucket.allow() for _ in range(3)] == [True, True, False]


  def test_bad_limits_are_rejected() -> None:
      try:
          Limits(capacity=0, per_second=1)
          raise AssertionError("expected ValueError")
      except ValueError:
          pass


  def test_cache_is_bounded_and_loads_in_parallel() -> None:
      cache = BoundedCache(max_items=3)
      keys = iter(range(8))
      key_lock = threading.Lock()

      def one_load() -> object:
          with key_lock:
              k = next(keys)
          return cache.get_or_load(k, lambda: time.sleep(0.2) or k * k)

      start = time.perf_counter()
      values = hammer(one_load, 8)
      elapsed = time.perf_counter() - start
      print(f"8 slow loads of 0.2 s each took {elapsed:.2f} s; cache holds {len(cache)} items")
      assert sorted(values) == [k * k for k in range(8)]
      assert len(cache) == 3 and elapsed < 0.2 * 8 / 2   # far less than one load after another


  def test_queue_owner_counts_exactly() -> None:
      owner = CounterOwner()
      hammer(lambda: [owner.add("clicks", 1) for _ in range(1000)], 8)
      owner.close()
      assert owner.totals == {"clicks": 8000}


  if __name__ == "__main__":
      for name, fn in list(globals().items()):
          if name.startswith("test_"):
              fn()
      print("all tests passed")

  # Output (one run; the unsafe count and the time vary by run and machine):
  # unsafe limiter allowed 50 of 50 with capacity 10; tokens left -40
  # 8 slow loads of 0.2 s each took 0.20 s; cache holds 3 items
  # all tests passed
guided_exercise: >
  Run the program a few times and note that the unsafe count changes but the safe tests always pass. Delete
  the `time.sleep(0.001)` line and run the unsafe test 20 times in a shell loop: the race is now rare or
  absent on most machines, which is exactly why such bugs pass review and reach production. Put the sleep
  back. Next, move the `value = load()` line inside the first `with self._lock:` block, run again and watch
  the cache test fail because the eight loads now run one after another (about 1.6 s). Finally, in
  `TokenBucket.allow`, read `self._limits` outside the lock and explain in a comment why a concurrent
  `reconfigure` could now mix the old capacity with the new token count.
independent_exercise: >
  Write a thread-safe `SlidingWindowLimiter(limit, window_s, clock)` that allows at most `limit` calls in any
  `window_s` seconds per key (for example per user id), storing a deque of timestamps per key. Keep one lock
  for the dict of keys, and make sure a key's deque is never read or changed outside it. Test it with an
  injected fake clock: 30 threads hitting one key at once allow exactly `limit` calls; after moving the clock
  forward by `window_s` the limit resets; and two keys do not share a budget. Then remove keys whose deque is
  empty so memory does not grow forever, and test that too.
quiz:
  - id: q.lldadv.1
    stem: "`if self.tokens > 0: self.tokens -= 1` runs in 50 threads with capacity 10. Why can more than 10 calls succeed?"
    options: ["Python integers overflow", "The GIL runs threads in parallel on several cores", "A thread can be switched out between the check and the decrement, so several threads see the same last token", "Threads cannot read attributes"]
    answer: 2
    explanation: It is a check-then-act race. The fix is to make the check and the update one atomic step, by doing both under one lock.
  - id: q.lldadv.2
    stem: A cache holds its lock while it loads a missing value from a database that takes 200 ms. What is the effect with 8 threads asking for 8 different keys?
    options: ["The loads run one after another, so the last caller waits about 1.6 s", "No effect; locks are free", "The cache returns wrong values", "Python raises a deadlock error"]
    answer: 0
    explanation: Only one thread can hold the lock, so the slow loads are serialised. Check and store under the lock, and load outside it.
  - id: q.lldadv.3
    stem: Why can many threads read a frozen dataclass `Limits` object without a lock?
    options: ["Frozen dataclasses use a hidden lock", "Its fields never change after construction, so there is no half-finished update to see; a writer swaps in a whole new object", "Python copies objects for each thread", "Reading never needs a lock in any language"]
    answer: 1
    explanation: Immutability removes the shared mutable state that races need. Read the reference once into a local so one call uses one consistent snapshot.
  - id: q.lldadv.4
    stem: A metrics counter is updated from 40 threads and each update must also be written to a file in order. Which design fits best?
    options: ["A lock around the counter, and each thread writes the file itself", "No lock, because the GIL makes `+=` safe", "One lock per thread", "Threads put updates on a bounded queue; one owner thread updates the counter and writes the file"]
    answer: 3
    explanation: A single owner keeps the order and removes sharing. The bounded queue gives back-pressure if the writer falls behind.
assignment: >
  Take a class from one of your own projects that could be shared between threads (a client with a token
  cache, a counter, an in-memory store). Write its invariant in the docstring, add a test that hammers it with
  20 or more threads started by a barrier, and make it pass with either a lock or a single-owner queue. In two
  sentences, say why you chose that design.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Where races come from

A race needs shared mutable state and at least one thread changing it. The two common shapes are
check-then-act (if there is a token, take it) and read-modify-write (`count += 1`, which is a read, an add and
a write). The GIL in CPython does not make these safe: the interpreter can switch threads between any two
bytecodes, and free-threaded Python builds run threads truly in parallel. To prove a race, start many threads
at the same moment with a `threading.Barrier`; the walkthrough widens the gap with a tiny sleep so the bug
shows every run, which is a common trick for making a flaky race reproducible.

## Thread-safe classes

Write the invariant first (0 <= tokens <= capacity), then make every method that reads or writes the state
behind it hold the same lock for the whole decision, and never return the internal mutable object. Keep
critical sections short: do slow I/O outside the lock and accept a duplicate load, or use a per-key future if
duplicates are expensive. Inject the clock so tests can control time. Immutable objects need no locks at
all, so model configuration and snapshots as frozen dataclasses and replace them as a whole.

## Locks or queues

A lock suits small shared state with short operations. A queue with one owner thread suits work that must
happen in order or that touches something slow (a file, a socket): producers never share state, and a
bounded queue pushes back when the owner falls behind. Both scale only within one process; across processes
or servers the same rules move into the database (row locks, conditional updates) or into Redis, as in the
earlier booking exercise. Also watch for deadlock when one method takes two locks: always take them in the
same order.
