---
id: lesson.cs.dbms.acid
title: ACID
type: note
track: dbms
topics:
- ACID
est_min: 20
objectives:
- Explain each of the four ACID properties.
- Connect durability to the write-ahead log.
prerequisites: []
real_world: ACID is why a relational database is the default home for money, orders and user accounts; knowing which
  property you rely on helps you judge NoSQL trade-offs.
visual: "  A  Atomicity    all statements of a transaction, or none\n  C  Consistency  every commit moves the data\
  \ from one valid state to another (constraints hold)\n  I  Isolation    concurrent transactions do not see each\
  \ other's partial work\n  D  Durability   once committed, it survives a crash (WAL written and synced first)\n"
visual_alt: 'A list of the four ACID properties: Atomicity, Consistency, Isolation and Durability, each with a one-line
  definition.'
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
quiz:
- id: q.cs.dbms.acid.1
  stem: Which ACID property guarantees a committed change survives a crash?
  options:
  - Atomicity
  - Consistency
  - Isolation
  - Durability
  answer: 3
  explanation: Durability, provided in PostgreSQL by the synced write-ahead log.
- id: q.cs.dbms.acid.2
  stem: A constraint makes balance >= 0. A transaction would make it negative. Which property stops the commit?
  options:
  - Consistency
  - Durability
  - Isolation
  - None
  answer: 0
  explanation: Constraints keep the database in a valid state.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## The four properties
- **Atomicity**: a transaction's changes apply completely or not at all.
- **Consistency**: a committed transaction leaves the database valid: constraints, foreign keys and checks
  hold. (Your application rules are your responsibility.)
- **Isolation**: concurrent transactions behave as if they ran in some order, to the degree set by the
  **isolation level** (next note).
- **Durability**: after `COMMIT` returns, the change survives crashes and power loss.

## How durability works
PostgreSQL writes every change to the **write-ahead log (WAL)** and syncs it to disk before acknowledging the
commit. After a crash it replays the WAL. The WAL also feeds replication and point-in-time recovery.

## The trade-off
These guarantees cost coordination. Some systems relax them (eventual consistency) for scale or availability.
Choose deliberately, per use case.
