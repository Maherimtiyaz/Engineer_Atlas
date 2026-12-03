---
id: lesson.cs.dbms.isolation-levels
title: Isolation levels
type: note
track: dbms
topics:
- Isolation levels
est_min: 30
objectives:
- Name the anomalies isolation levels prevent.
- Know PostgreSQL's levels and its default.
- Choose between a stricter level and explicit row locks.
prerequisites: []
real_world: Lost updates and double bookings in web apps come from Read Committed plus read-then-write code; SELECT
  … FOR UPDATE or Serializable with retries fixes them.
visual: "                      dirty read   non-repeatable read   phantom   serialization anomaly\n  Read Uncommitted*\
  \     no            possible              possible  possible\n  Read Committed        no            possible \
  \             possible  possible\n  Repeatable Read       no            no                    no*       possible\n\
  \  Serializable          no            no                    no        no\n  * PostgreSQL: Read Uncommitted behaves\
  \ as Read Committed; its Repeatable Read also prevents phantoms\n"
visual_alt: A table of PostgreSQL isolation levels against anomalies. Dirty reads never happen. Read Committed allows
  non-repeatable reads, phantoms and serialization anomalies. Repeatable Read prevents non-repeatable reads and
  phantoms but not serialization anomalies. Serializable prevents all of them.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
walkthrough: '-- Prevent a lost update with a row lock (works at the default level):

  BEGIN;

  SELECT seats_left FROM events WHERE id = 42 FOR UPDATE;   -- others wait here

  UPDATE events SET seats_left = seats_left - 1 WHERE id = 42 AND seats_left > 0;

  COMMIT;

  '
quiz:
- id: q.cs.dbms.isolation-levels.1
  stem: What is PostgreSQL's default isolation level?
  options:
  - Read Uncommitted
  - Read Committed
  - Repeatable Read
  - Serializable
  answer: 1
  explanation: Read Committed.
- id: q.cs.dbms.isolation-levels.2
  stem: At Serializable, PostgreSQL aborts your transaction with a serialization failure. What should the app do?
  options:
  - Give up
  - Retry the transaction
  - Switch to Read Uncommitted
  - Ignore it
  answer: 1
  explanation: Serializable relies on applications retrying aborted transactions.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Anomalies
- **Dirty read**: seeing another transaction's uncommitted data.
- **Non-repeatable read**: reading the same row twice and getting different values.
- **Phantom**: re-running a query and getting new rows that match.
- **Serialization anomaly**: a result impossible in any one-at-a-time order of the transactions.

## PostgreSQL's levels
The SQL standard defines four levels. In PostgreSQL:
- **Read Committed** is the **default**: each statement sees data committed before it started.
- **Repeatable Read** uses one snapshot for the whole transaction (and, in PostgreSQL, also prevents phantoms).
- **Serializable** detects dangerous patterns and aborts one transaction with a serialization error; your code
  must **retry**.
- Read Uncommitted is accepted but behaves like Read Committed.

## Choosing
For "read a value, then write based on it", either lock the row (`SELECT … FOR UPDATE`), write it as one
atomic `UPDATE … WHERE` statement, or use Serializable with retries.
