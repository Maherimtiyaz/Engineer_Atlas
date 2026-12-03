---
id: lesson.cs.os.memory-management
title: Memory management
type: note
track: os
topics:
- Memory management
est_min: 25
objectives:
- Describe the stack and the heap and what lives in each.
- Explain fragmentation and why allocators matter.
prerequisites: []
real_world: Memory leaks in long-running workers, out-of-memory kills in containers and slow allocation-heavy code
  are everyday backend problems; Python's reference counting and garbage collector sit on top of these ideas.
visual: "  high addresses\n  ┌──────────────┐\n  │ stack  ↓     │  function frames, local variables (per thread)\n\
  \  │              │\n  │ heap   ↑     │  dynamically allocated objects\n  │ data / bss   │  globals\n  │ code\
  \ (text)  │  the program's instructions\n  └──────────────┘\n  low addresses\n"
visual_alt: 'A process''s memory layout from high to low addresses: the stack growing down, free space, the heap
  growing up, global data, and the program code.'
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
quiz:
- id: q.cs.os.memory-management.1
  stem: Where are a function's local variables normally stored?
  options:
  - On the heap
  - On the stack
  - In the code segment
  - On disk
  answer: 1
  explanation: Each call gets a stack frame that is popped when the function returns.
- id: q.cs.os.memory-management.2
  stem: How does CPython free most objects?
  options:
  - Only with a periodic garbage collector
  - When their reference count reaches zero
  - Never, until the process exits
  - When the stack is full
  answer: 1
  explanation: Reference counting frees objects immediately; the GC handles cycles.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## The layout of a process
A process's address space holds **code**, **global data**, a **heap** for dynamically allocated memory and a
**stack** per thread for function calls and local variables. The stack is allocated and freed automatically as
functions return; heap memory lives until it is freed.

## Allocation and fragmentation
An **allocator** hands out heap blocks and takes them back. Over time free memory can split into many small
gaps (**fragmentation**), so a large request may fail even when total free memory is enough.

## In Python
Every Python object lives on the heap. CPython frees most objects as soon as their **reference count** drops
to zero, and a cycle-detecting **garbage collector** handles reference cycles. A "leak" in Python is usually a
reference you kept by accident: a growing cache, a global list or a closure.

## Containers and limits
A container's memory limit is enforced by the kernel; exceeding it gets the process killed (OOM). Measure
peak memory, not just average.
