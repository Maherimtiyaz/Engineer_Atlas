---
id: lesson.cs.os.deadlocks
title: Deadlocks
type: note
track: os
topics:
- Deadlocks
est_min: 25
objectives:
- State the four conditions for deadlock.
- Prevent deadlock with lock ordering or timeouts.
prerequisites: []
real_world: Two transactions updating the same rows in opposite order deadlock in PostgreSQL too; the database detects
  it and aborts one, and your code must retry.
visual: "  thread 1 holds lock A, waits for lock B\n  thread 2 holds lock B, waits for lock A\n\n        A ──held\
  \ by──▶ T1 ──waits for──▶ B\n        ▲                                │\n        └──waits for── T2 ◀──held by─────┘\
  \   circular wait = deadlock\n"
visual_alt: Thread 1 holds lock A and waits for lock B, while thread 2 holds lock B and waits for lock A, forming
  a circular wait.
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
quiz:
- id: q.cs.os.deadlocks.1
  stem: Which rule prevents circular wait?
  options:
  - Use more threads
  - Always acquire locks in the same order
  - Never use locks
  - Use bigger time slices
  answer: 1
  explanation: A fixed global order makes a cycle impossible.
- id: q.cs.os.deadlocks.2
  stem: PostgreSQL reports a deadlock and aborts your transaction. What should the application do?
  options:
  - Crash
  - Retry the transaction
  - Disable locking
  - Restart the database
  answer: 1
  explanation: The other transaction proceeds; retrying yours usually succeeds.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## What a deadlock is
A **deadlock** is a set of threads each waiting for a resource another one holds, so none can continue.

## The four conditions (Coffman)
Deadlock needs **all four**:
1. **Mutual exclusion**: a resource is held by one thread at a time.
2. **Hold and wait**: a thread holds one resource while waiting for another.
3. **No preemption**: resources cannot be taken away.
4. **Circular wait**: a cycle of threads each waiting for the next.

## Prevention in practice
Break one condition:
- **Lock ordering**: always acquire locks in the same global order (for example by ID). This removes circular wait.
- **Timeouts**: give up and retry if a lock is not acquired in time.
- **Hold less**: take one lock at a time and keep critical sections short.

Databases detect deadlocks and abort one transaction with an error; well-written code retries it.
