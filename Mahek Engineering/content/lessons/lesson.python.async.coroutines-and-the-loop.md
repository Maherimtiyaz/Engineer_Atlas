---
id: lesson.python.async.coroutines-and-the-loop
title: Coroutines and the event loop
type: text
track: python
topics: [Async programming]
est_min: 45
objectives:
  - Explain what calling an `async def` function returns, and what `await` does.
  - Describe how a single-threaded event loop switches between coroutines.
  - Recognise code that blocks the event loop.
prerequisites: []
real_world: >
  FastAPI, HTTPX and most AI SDKs are async. An endpoint that calls a model API and a database
  spends most of its time waiting; the event loop lets one process serve other requests during that wait.
visual: |
  one thread, one event loop

    time ──────────────────────────────────────────────▶
    loop   │ run A ┊ run B ┊ (idle) ┊ run A ┊ run B │
    A      │ ███ await sleep(1) ┄┄┄┄┄┄┄┄┄ ███ done
    B      │      ███ await sleep(1) ┄┄┄┄┄┄┄┄┄ ███ done

  ███ = running Python code    ┄┄ = waiting (the loop runs something else)
visual_alt: >
  A timeline with one event loop. Coroutine A runs briefly, then awaits a sleep; the loop switches to
  coroutine B, which also runs briefly and awaits. While both wait, the loop is idle. When each wait ends,
  the loop resumes A, then B, and both finish.
visual_caption: Only one coroutine runs at any moment; `await` is where the loop is allowed to switch.
references:
  - {resource: python-asyncio-docs, role: primary, note: "Read 'Coroutines and Tasks'."}
walkthrough: |
  import asyncio, time

  async def fetch(name: str, delay: float) -> str:
      await asyncio.sleep(delay)      # yields control to the loop while "waiting"
      return f"{name} done"

  async def main() -> None:
      start = time.perf_counter()
      a = await fetch("a", 1)         # waits 1 s
      b = await fetch("b", 1)         # then another 1 s
      print(a, b, f"{time.perf_counter() - start:.1f}s")   # about 2.0 s: sequential

  asyncio.run(main())
guided_exercise: >
  Replace `asyncio.sleep(delay)` with `time.sleep(delay)` and run it again. The total time is the same,
  but explain why the second version would freeze every other request in a web server.
independent_exercise: >
  Write `async def countdown(n)` that prints n down to 1, awaiting `asyncio.sleep(0.1)` between numbers,
  and run two countdowns one after the other with `asyncio.run`.
quiz:
  - id: q.async.1
    stem: What does calling `fetch("a", 1)` (an `async def` function) return before it is awaited?
    options: ["The string \"a done\"", "A coroutine object", "A Task that is already running", "None"]
    answer: 1
    explanation: Calling an async function creates a coroutine object; nothing runs until it is awaited or scheduled as a task.
  - id: q.async.2
    stem: Inside a coroutine, which call blocks the whole event loop?
    options: ["await asyncio.sleep(1)", "time.sleep(1)", "await asyncio.to_thread(time.sleep, 1)", "await some_async_client.get(url)"]
    answer: 1
    explanation: "`time.sleep` is a normal blocking call: the loop's only thread stops, so no other coroutine can run."
  - id: q.async.5
    stem: Inside a coroutine, which of these block the event loop? Select all that apply.
    options: ["time.sleep(2)", "requests.get(url) (a synchronous HTTP client)", "await asyncio.sleep(2)", "A pure-Python loop of 100 million iterations"]
    answers: [0, 1, 3]
    explanation: Blocking I/O and long CPU work both hold the loop's only thread; `await asyncio.sleep` hands control back to the loop.
assignment: >
  In a small FastAPI app, add one endpoint that uses `time.sleep(2)` and one that uses
  `await asyncio.sleep(2)`. Call each 3 times at once and record the total time for each.
completion: "quiz >= 80% and independent exercise done"
review_by: 2027-06-01
---
## The idea

An `async def` function is a **coroutine function**. Calling it does not run its body: it returns a
**coroutine object**, a paused computation. The body runs only when something **awaits** it, or when the
event loop runs it as a **task**.

The **event loop** is a scheduler running on a single thread. When a coroutine reaches `await` on something
that is not ready yet (a timer, a socket read), it **yields** control. The loop then resumes another
coroutine that is ready. That is all "concurrency" means in asyncio: many waits overlapping, not many
CPU instructions running at the same time.

## Why blocking calls hurt

Because there is only one thread, a call that blocks without awaiting (`time.sleep`, a synchronous HTTP
client, heavy CPU work) stops the loop. Every other request served by that loop waits too.
For blocking work you cannot avoid, `await asyncio.to_thread(func, ...)` runs it in a worker thread so the
loop stays free.

## In the walkthrough

The two `await fetch(...)` calls run **one after the other**, so the program takes about 2 seconds.
`await` means "wait for this before continuing", not "run this in the background". The next lesson
shows how to start both waits at once.
