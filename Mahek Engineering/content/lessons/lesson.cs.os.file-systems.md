---
id: lesson.cs.os.file-systems
title: File systems
type: note
track: os
topics:
- File systems
est_min: 25
objectives:
- Explain what an inode stores and how directories work on Unix.
- Explain journaling and why fsync matters for durability.
prerequisites: []
real_world: Log files filling a disk, running out of inodes, and data lost because a write was never flushed are
  real incidents; databases call fsync for exactly this reason.
visual: "  directory /notes            inode 1042\n  ┌────────────────────┐      owner, permissions, size, timestamps\n\
  \  │ tcp.md  → 1042     │ ───▶ pointers to data blocks\n  │ dns.md  → 1043     │      (the file name is NOT stored\
  \ here)\n  └────────────────────┘\n"
visual_alt: A directory maps file names to inode numbers; tcp.md points to inode 1042, which holds the owner, permissions,
  size, timestamps and pointers to data blocks, but not the file name.
references:
- resource: yt-neso-operating-system
  role: primary
  note: English playlist covering this topic.
- resource: ostep-book
  role: deep
  note: The matching chapters of the free OSTEP textbook.
quiz:
- id: q.cs.os.file-systems.1
  stem: Where is a file's name stored on a Unix file system?
  options:
  - In its inode
  - In the directory entry
  - In the first data block
  - In the superblock only
  answer: 1
  explanation: Directories map names to inode numbers.
- id: q.cs.os.file-systems.2
  stem: Why does a database call fsync after writing its log?
  options:
  - To compress the log
  - To make sure the data reached stable storage before confirming the commit
  - To free memory
  - To speed up reads
  answer: 1
  explanation: Without it, a crash could lose writes that were reported as committed.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Files, inodes and directories
On Unix-like systems, a file's metadata lives in an **inode**: owner, permissions, size, timestamps and where
its data blocks are. A **directory** is a list of names pointing to inode numbers. That is why a **hard link**
is just a second name for the same inode, and why a disk can run out of **inodes** before it runs out of space.

## Permissions
Read, write and execute bits for owner, group and others (`rwxr-x---`). Directories need execute (`x`) to be
entered.

## Caching and durability
Writes usually go to the OS **page cache** first and reach the disk later. `fsync()` forces a file's data to
stable storage. Databases rely on this: PostgreSQL syncs its write-ahead log before reporting a commit as done.

## Journaling
A **journaling** file system (ext4, XFS, NTFS) records intended metadata changes in a journal first, so after a
crash it can recover to a consistent state quickly instead of scanning the whole disk.
