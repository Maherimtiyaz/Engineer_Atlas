---
id: lesson.python.async.running-tasks-concurrently
title: Running tasks concurrently
type: text
track: python
topics: [Async programming]
est_min: 50
objectives:
  - Run several coroutines concurrently with `asyncio.gather` and with `asyncio.TaskGroup`.
  - Explain how errors and cancellation behave in each.
  - Choose a timeout strategy with `asyncio.timeout`.
prerequisites: [lesson.python.async.coroutines-and-the-loop]
real_world: >
  An AI endpoint often needs a vector search, a user lookup and a cache check before it calls the model.
  Running the three lookups concurrently can cut the request time to the slowest one instead of their sum.
visual: |
  sequential awaits                    TaskGroup
  ──────────────────────────────      ──────────────────────────────
  fetch a  ██████████ (1 s)            fetch a  ██████████ (1 s)
  fetch b            ██████████        fetch b  ██████████ (1 s)
  total    ≈ 2 s                       total    ≈ 1 s

  if b raises inside a TaskGroup:  a is cancelled ✗ → ExceptionGroup is raised
visual_alt: >
  Two timelines. On the left, awaiting fetch a then fetch b takes about 2 seconds because the waits happen one
  after another. On the right, both run inside a TaskGroup and their waits overlap, so the total is about
  1 second. A note says that if b raises inside the TaskGroup, a is cancelled and an ExceptionGroup is raised.
visual_caption: Concurrency overlaps the waits; the TaskGroup also guarantees nothing is left running on failure.
references:
  - {resource: python-asyncio-docs, role: primary, note: "Read 'Task Groups' and 'Timeouts'."}
walkthrough: |
  import asyncio, time

  async def fetch(name: str, delay: float) -> str:
      await asyncio.sleep(delay)
      return f"{name} done"

  async def main() -> None:
      start = time.perf_counter()
      async with asyncio.TaskGroup() as tg:          # Python 3.11+
          ta = tg.create_task(fetch("a", 1))
          tb = tg.create_task(fetch("b", 1))
      print(ta.result(), tb.result(), f"{time.perf_counter() - start:.1f}s")   # about 1.0 s

  asyncio.run(main())
guided_exercise: >
  Rewrite `main` with `results = await asyncio.gather(fetch("a", 1), fetch("b", 1))` and confirm it also
  takes about 1 second. Then make `fetch("b", ...)` raise `ValueError` and compare what each version does
  with the other task.
independent_exercise: >
  Write `async def fetch_all(names, delay, limit)` that fetches every name concurrently but never runs more
  than `limit` at once (hint: `asyncio.Semaphore`). Wrap the whole call in `asyncio.timeout(3)`.
quiz:
  - id: q.async.3
    stem: Two tasks are created in an `asyncio.TaskGroup` and one raises an exception. What happens to the other?
    options: ["It keeps running until it finishes", "It is cancelled, and the errors are raised together as an ExceptionGroup", "It is restarted", "Nothing; the exception is ignored"]
    answer: 1
    explanation: A TaskGroup cancels the remaining tasks when one fails, then raises the failures in an ExceptionGroup.
  - id: q.async.4
    stem: "With default arguments, if one awaitable passed to `asyncio.gather` raises, what does `gather` do?"
    options: ["Cancels all the others", "Propagates the first exception to the caller; the other awaitables are not cancelled", "Returns the exception in the result list", "Retries the failed awaitable"]
    answer: 1
    explanation: "By default gather raises the first exception immediately; the others keep running. With return_exceptions=True, exceptions are returned in the results instead."
assignment: >
  Fetch 20 URLs from a public test API with HTTPX's async client: sequentially, then with a TaskGroup,
  then with a semaphore of 5. Record the three timings in your notes.
completion: "quiz >= 80% and independent exercise done"
review_by: 2027-06-01
---
## Starting waits at the same time

To overlap two waits, both coroutines must be **scheduled** before you wait for either. A **task** wraps a
coroutine and hands it to the event loop, which starts running it at the next opportunity.

- `asyncio.TaskGroup` (Python 3.11+) is the structured way: tasks created inside the `async with` block are
  all awaited when the block ends. If one fails, the group **cancels the rest** and raises the failures as an
  `ExceptionGroup`. Nothing is left running in the background by accident.
- `asyncio.gather(*aws)` runs awaitables concurrently and returns their results **in the order given**. By
  default the first exception propagates and the **other awaitables keep running**; with
  `return_exceptions=True` the exceptions are returned in the result list instead.

## Limits and timeouts

Concurrency without a limit can overload the service you call. An `asyncio.Semaphore(n)` caps how many
coroutines enter a section at once. `async with asyncio.timeout(seconds):` (Python 3.11+) cancels the work
inside the block when time runs out and raises `TimeoutError`.
