---
id: lesson.cs.os.threads
title: Threads
type: note
track: os
topics:
- Threads
est_min: 25
objectives:
- Contrast threads with processes.
- Explain what CPython's global interpreter lock means for threads.
prerequisites: []
real_world: Thread pools run blocking I/O (for example `asyncio.to_thread` or a sync database driver) without blocking
  an event loop; knowing the GIL tells you when threads help and when you need processes.
visual: "  process\n  ┌─────────────────────────────────────────┐\n  │ shared: code, heap, globals, open files │\n\
  \  │  thread 1: own stack + registers        │\n  │  thread 2: own stack + registers        │\n  └─────────────────────────────────────────┘\n"
visual_alt: One process box containing shared code, heap, globals and open files, with two threads inside it that
  each have their own stack and registers.
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
quiz:
- id: q.cs.os.threads.1
  stem: In standard CPython, which workload speeds up with more threads?
  options:
  - Pure-Python number crunching
  - Many slow HTTP requests
  - Sorting a list in Python
  - None, ever
  answer: 1
  explanation: Threads overlap waiting; the GIL is released during I/O.
- id: q.cs.os.threads.2
  stem: What do threads of one process share?
  options:
  - Nothing
  - Their stacks
  - The heap and global data
  - Their registers
  answer: 2
  explanation: Each thread has its own stack and registers but shares the process memory.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Threads inside a process
A **thread** is a sequence of execution inside a process. Threads of the same process **share** its memory and
open files but each has its own **stack** and registers. Creating and switching threads is cheaper than for
processes, and sharing memory is easy, which is also what makes them risky (next notes: synchronisation).

## Python and the GIL
In the standard CPython build, the **global interpreter lock (GIL)** lets only one thread execute Python
bytecode at a time. So:
- **I/O-bound** work (network, disk, waiting on a database) benefits from threads, because the GIL is released
  while waiting.
- **CPU-bound** pure-Python work does not get faster with threads; use processes, or libraries such as NumPy
  that release the GIL in native code.

CPython 3.13 added an optional **free-threaded** build without the GIL; it is opt-in and not yet the default.
