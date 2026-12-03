---
id: lesson.cs.os.processes
title: Processes
type: note
track: os
topics:
- Processes
est_min: 25
objectives:
- Define a process and what the OS keeps for each one.
- Name the main process states and transitions.
prerequisites: []
real_world: Gunicorn and Uvicorn workers, Celery workers and Docker containers are all processes; knowing their
  isolation explains why workers do not share Python objects.
visual: "           admitted          scheduled\n   new ───────────▶ ready ─────────────▶ running ──▶ terminated\n\
  \                      ▲  ◀── preempted ──┘   │\n                      └──── I/O done ◀─ blocked ◀┘ waits for\
  \ I/O\n"
visual_alt: 'A state diagram: a new process becomes ready, is scheduled to running, can be preempted back to ready,
  can block waiting for I/O and return to ready when the I/O finishes, and finally terminates.'
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
walkthrough: "import os\nfrom multiprocessing import Process\n\ndef work() -> None:\n    print(\"child pid\", os.getpid(),\
  \ \"parent\", os.getppid())\n\nif __name__ == \"__main__\":\n    print(\"parent pid\", os.getpid())\n    p = Process(target=work)\n\
  \    p.start()\n    p.join()\n"
quiz:
- id: q.cs.os.processes.1
  stem: Why can't two Gunicorn worker processes share a Python dict directly?
  options:
  - They use different Python versions
  - Each process has its own address space
  - Dicts are not thread-safe
  - Gunicorn forbids it
  answer: 1
  explanation: Separate processes do not share memory unless explicitly arranged.
- id: q.cs.os.processes.2
  stem: A process waiting for a disk read is in which state?
  options:
  - Ready
  - Running
  - Blocked
  - Terminated
  answer: 2
  explanation: It cannot run until the I/O completes.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## What a process is
A **process** is a running program with its own **address space** (code, data, heap, stack), open files and
other resources. The OS tracks each one in a **process control block (PCB)**: its ID, state, saved registers,
memory mappings and open file descriptors.

## Isolation
Processes do not see each other's memory. That makes them robust (one crash does not corrupt another) and is
why sharing data between processes needs explicit mechanisms: pipes, sockets, shared memory or a database.

## States
A process is **ready** (waiting for a CPU), **running**, or **blocked** (waiting for I/O or an event). The
scheduler moves processes between ready and running; I/O moves them to blocked and back.

## Creating processes
On Unix, `fork()` copies the current process and `exec()` replaces its program. Python's `multiprocessing`
and `subprocess` modules build on these.
