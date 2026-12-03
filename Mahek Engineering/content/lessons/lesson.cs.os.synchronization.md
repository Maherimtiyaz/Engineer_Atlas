---
id: lesson.cs.os.synchronization
title: Synchronization
type: note
track: os
topics:
- Synchronization
est_min: 30
objectives:
- Explain a race condition with an example.
- Choose between a lock, a semaphore and a condition variable.
prerequisites: []
real_world: Double bookings, lost updates to a counter and corrupted caches are race conditions; the same ideas
  apply to threads, async tasks and database rows (SELECT … FOR UPDATE).
visual: "  counter = 5            thread A           thread B\n                         read 5\n               \
  \                             read 5\n                         write 6\n                                     \
  \       write 6      ← one increment lost\n  with a lock around read+write: A then B → 7\n"
visual_alt: Two threads both read a counter value of 5, then both write 6, so one increment is lost. With a lock
  around the read and write, the result is 7.
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
walkthrough: "import threading\n\ncounter = 0\nlock = threading.Lock()\n\ndef add(n: int) -> None:\n    global counter\n\
  \    for _ in range(n):\n        with lock:           # remove the lock and the total can come out wrong\n   \
  \         counter += 1\n\nthreads = [threading.Thread(target=add, args=(100_000,)) for _ in range(4)]\nfor t in\
  \ threads: t.start()\nfor t in threads: t.join()\nprint(counter)               # 400000\n"
quiz:
- id: q.cs.os.synchronization.1
  stem: Why can `counter += 1` lose updates when run by two threads?
  options:
  - Integers are immutable
  - It is a read-modify-write that can interleave
  - Python has no integers
  - The GIL forbids it
  answer: 1
  explanation: Both threads can read the same old value before either writes.
- id: q.cs.os.synchronization.2
  stem: You want at most 5 concurrent calls to an external API. Which primitive fits?
  options:
  - A mutex
  - A semaphore initialised to 5
  - A condition variable
  - A process
  answer: 1
  explanation: A semaphore allows up to n holders.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Race conditions
A **race condition** happens when the result depends on the timing of concurrent operations. `counter += 1`
is a read, an add and a write; two threads can interleave them and lose an update. The code that must not be
interleaved is a **critical section**.

## Tools
- **Mutex / lock**: only one thread holds it at a time. Use it around critical sections, keep them short.
- **Semaphore**: a counter that allows up to *n* holders; good for limiting concurrency (for example 5
  connections at once).
- **Condition variable**: lets a thread wait until another signals that something changed (a queue became
  non-empty).

## Beyond threads
`asyncio` has its own `Lock`, `Semaphore` and `Event`, because tasks interleave at `await` points.
Databases solve the same problem with transactions and row locks.
