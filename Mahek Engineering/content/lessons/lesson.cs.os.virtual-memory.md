---
id: lesson.cs.os.virtual-memory
title: Virtual memory
type: note
track: os
topics:
- Virtual memory
est_min: 30
objectives:
- Explain how page tables map virtual addresses to physical memory.
- Describe page faults, swapping and the TLB.
prerequisites: []
real_world: Virtual memory is why each container thinks it owns its memory, why memory-mapped files are fast, and
  why a machine that starts swapping becomes suddenly slow.
visual: "  virtual address = page number + offset\n        page 3, offset 0x2A\n             │\n  page table: page\
  \ 3 ──▶ frame 17     (TLB caches recent translations)\n             │\n  physical address = frame 17 + offset\
  \ 0x2A\n  page not in RAM? → page fault → OS loads it from disk (or kills the process)\n"
visual_alt: A virtual address is split into a page number and an offset. The page table maps page 3 to physical
  frame 17, and the physical address is frame 17 plus the same offset. A missing page causes a page fault that the
  OS handles.
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
quiz:
- id: q.cs.os.virtual-memory.1
  stem: What does a page table map?
  options:
  - Files to directories
  - Virtual pages to physical frames
  - Threads to cores
  - Ports to processes
  answer: 1
  explanation: It translates virtual memory to physical memory.
- id: q.cs.os.virtual-memory.2
  stem: Why does heavy swapping make a server slow?
  options:
  - Swap is encrypted
  - Pages must be read from disk, which is far slower than RAM
  - It disables the TLB
  - It stops the scheduler
  answer: 1
  explanation: Disk access is orders of magnitude slower than memory.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## The illusion
With **virtual memory**, each process sees its own large, private address space. The hardware's memory
management unit translates every **virtual address** to a **physical address** using **page tables** the OS
maintains.

## Pages and frames
Memory is divided into fixed-size **pages** (commonly 4 KiB). A page table maps virtual pages to physical
**frames**. Pages can be shared (the same library code in many processes) or copied on write (after `fork()`).

## Page faults and swapping
If a process touches a page that is not in RAM, the CPU raises a **page fault** and the OS loads the page, for
example from a memory-mapped file or swap space. Heavy **swapping** makes the system very slow, because disk is
orders of magnitude slower than RAM.

## The TLB
Translating every address through page tables would be slow, so CPUs cache recent translations in the
**translation lookaside buffer (TLB)**.
