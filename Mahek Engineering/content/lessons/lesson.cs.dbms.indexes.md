---
id: lesson.cs.dbms.indexes
title: Indexes
type: note
track: dbms
topics:
- Indexes
est_min: 30
objectives:
- Explain how a B-tree index speeds up lookups and what it costs.
- Read EXPLAIN output to see whether an index is used.
prerequisites: []
real_world: The most common fix for a slow endpoint is a missing index on a foreign key or a filter column; the
  most common cause of slow writes is too many unused indexes.
visual: "  B-tree on notes(user_id)\n                [ 40 | 80 ]\n          ┌─────────┼──────────┐\n     [10|20|30]\
  \  [50|60|70]  [90|95]      ← sorted keys, few levels\n          │\n     leaf: user_id 7 → row locations     \
  \ lookup ≈ O(log n), not O(n)\n"
visual_alt: A B-tree index on notes.user_id with a root node, three internal nodes of sorted keys and leaves that
  point to row locations, giving logarithmic lookups.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
walkthrough: '-- Before: a sequential scan over every note.

  EXPLAIN ANALYZE SELECT * FROM notes WHERE user_id = 7;


  CREATE INDEX notes_user_id_idx ON notes (user_id);


  -- After: an Index Scan (or Bitmap Index Scan) using notes_user_id_idx.

  EXPLAIN ANALYZE SELECT * FROM notes WHERE user_id = 7;

  '
quiz:
- id: q.cs.dbms.indexes.1
  stem: An index on (user_id, created_at). Which query can use it directly?
  options:
  - WHERE created_at > now() - interval '1 day'
  - WHERE user_id = 7 ORDER BY created_at
  - WHERE title = 'x'
  - None of them
  answer: 1
  explanation: It is ordered by user_id first, then created_at within each user.
- id: q.cs.dbms.indexes.2
  stem: What is a cost of adding an index?
  options:
  - Slower reads
  - Extra storage and slower writes
  - It disables transactions
  - Nothing
  answer: 1
  explanation: Writes must also update the index.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## What an index is
An **index** is a separate data structure that lets the database find rows without scanning the whole table.
PostgreSQL's default is the **B-tree**: a balanced, sorted tree that supports equality, ranges (`<`, `>`,
`BETWEEN`) and `ORDER BY` on its columns in about O(log n).

## Costs
Every index takes disk space and must be updated on every `INSERT`, `UPDATE` and `DELETE` that touches its
columns. Index what your queries filter, join and sort by, and drop indexes nobody uses.

## Composite indexes
An index on `(user_id, created_at)` serves `WHERE user_id = ?` and `WHERE user_id = ? ORDER BY created_at`,
but not `WHERE created_at > ?` alone, because it is sorted by its **leftmost** column first.

## Checking
`EXPLAIN` shows the plan; `EXPLAIN ANALYZE` runs the query and shows real timings. Look for **Seq Scan** on
large tables where you expected an **Index Scan**. Note: PostgreSQL does not index foreign keys automatically.
