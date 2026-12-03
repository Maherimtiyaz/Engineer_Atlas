---
id: lesson.cs.dbms.database-fundamentals
title: Database fundamentals
type: note
track: dbms
topics:
- Database fundamentals
est_min: 20
objectives:
- Explain what a DBMS gives you over plain files.
- 'Describe the relational model: tables, rows, columns, schema.'
prerequisites: []
real_world: Choosing PostgreSQL for your API's data, rather than JSON files on disk, buys you concurrent access,
  constraints, transactions and fast queries.
visual: "  table: notes                      schema (structure)\n  ┌────┬─────────────┬───────────┐   id      integer,\
  \ primary key\n  │ id │ title       │ user_id   │   title   text, not null\n  ├────┼─────────────┼───────────┤\
  \   user_id integer → users.id\n  │ 1  │ TCP basics  │ 7         │\n  │ 2  │ DNS records │ 7         │   one row\
  \ = one note\n  └────┴─────────────┴───────────┘\n"
visual_alt: A table named notes with columns id, title and user_id and two rows, next to its schema listing each
  column's type and constraints.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
quiz:
- id: q.cs.dbms.database-fundamentals.1
  stem: Which is a benefit a DBMS gives over writing JSON files?
  options:
  - Smaller files
  - Safe concurrent access with transactions and constraints
  - No need for a schema ever
  - Faster disks
  answer: 1
  explanation: Concurrency control, constraints and transactions are the core benefits.
- id: q.cs.dbms.database-fundamentals.2
  stem: In SQL, who decides which index to use for a query?
  options:
  - The programmer, always
  - The query planner
  - The operating system
  - The network
  answer: 1
  explanation: SQL is declarative; the planner chooses the execution strategy.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Why a DBMS
A **database management system** stores data and lets many users and programs read and change it **safely at
the same time**. Compared with files, it adds a query language, **constraints** that keep data valid,
**transactions**, **indexes** for speed, access control, and recovery after crashes.

## The relational model
Data lives in **tables** (relations). Each **row** is one record; each **column** has a name and a type. The
**schema** defines tables, columns, types and constraints. Tables are linked through **keys** (next note).

## Declarative queries
SQL describes **what** you want, not how to get it. The database's **query planner** chooses how: which
indexes to use and in what order to join. That is why the same query can be fast or slow depending on indexes
and statistics.
