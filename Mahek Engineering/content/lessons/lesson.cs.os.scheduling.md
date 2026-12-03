---
id: lesson.cs.os.scheduling
title: CPU scheduling
type: note
track: os
topics:
- Scheduling
est_min: 25
objectives:
- Explain preemptive scheduling and time slices.
- Compare FCFS, shortest job first, round robin and priority scheduling.
prerequisites: []
real_world: CPU limits in Docker and Kubernetes, and noisy neighbours on shared machines, are scheduling effects;
  long CPU-bound requests make every other request on that core wait.
visual: "  round robin, time slice = 2\n  ready queue:  A(5)  B(3)  C(1)\n  timeline:     A A │ B B │ C │ A A │\
  \ B │ A\n                0   2     4   5     7   8  9\n"
visual_alt: 'Round robin with a time slice of 2 units: A, B and C needing 5, 3 and 1 units. The CPU runs A for 2,
  B for 2, C for 1, A for 2, B for 1, then A for 1, finishing at time 9.'
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
quiz:
- id: q.cs.os.scheduling.1
  stem: What problem does aging solve in priority scheduling?
  options:
  - Too many context switches
  - Starvation of low-priority work
  - Memory leaks
  - Deadlocks
  answer: 1
  explanation: Waiting work gradually gains priority until it runs.
- id: q.cs.os.scheduling.2
  stem: Which algorithm gives each ready thread a fixed time slice in turn?
  options:
  - FCFS
  - Shortest job first
  - Round robin
  - Priority
  answer: 2
  explanation: That is round robin.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## The scheduler's job
The **scheduler** decides which ready thread runs on each CPU core, and for how long. A **context switch**
saves one thread's registers and loads another's; it is cheap but not free.

## Preemption
In **preemptive** scheduling, the OS can interrupt a running thread when its **time slice** ends or a
higher-priority thread becomes ready. Modern desktop and server OSes are preemptive.

## Classic algorithms
- **First come, first served (FCFS)**: simple; one long job delays everyone behind it.
- **Shortest job first**: minimises average waiting time, but needs to know job lengths and can starve long jobs.
- **Round robin**: each thread gets a fixed time slice in turn; good responsiveness.
- **Priority**: higher priority runs first; **aging** raises the priority of waiting work to avoid starvation.

Real schedulers such as Linux's combine these ideas to balance fairness, latency and throughput.
