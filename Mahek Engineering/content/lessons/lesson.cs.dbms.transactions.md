---
id: lesson.cs.dbms.transactions
title: Transactions
type: note
track: dbms
topics:
- Transactions
est_min: 25
objectives:
- Use BEGIN, COMMIT and ROLLBACK.
- Explain why a multi-step change must be one transaction.
prerequisites: []
real_world: Moving credits between two accounts, or creating an order and its line items, must succeed or fail as
  a whole; your ORM session and FastAPI dependency usually manage this transaction.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
walkthrough: 'BEGIN;

  UPDATE accounts SET balance = balance - 100 WHERE id = 1;

  UPDATE accounts SET balance = balance + 100 WHERE id = 2;

  -- if anything above failed, nothing is applied:

  COMMIT;      -- or ROLLBACK; to undo both

  '
independent_exercise: With psycopg or SQLAlchemy, write a function `transfer(conn, from_id, to_id, amount)` that
  runs both updates in one transaction and raises (leaving both balances unchanged) when the sender's balance would
  go negative.
quiz:
- id: q.cs.dbms.transactions.1
  stem: Two UPDATEs move money between accounts and the second fails. What should happen?
  options:
  - The first stays applied
  - Both are undone by rolling back the transaction
  - The database retries forever
  - The second is skipped
  answer: 1
  explanation: A transaction is all or nothing.
- id: q.cs.dbms.transactions.2
  stem: Why avoid calling a slow external API inside an open transaction?
  options:
  - APIs cannot be called from Python
  - The transaction holds locks and resources for the whole wait
  - It disables indexes
  - It makes the API faster
  answer: 1
  explanation: Long transactions block other work and bloat the database.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- visual
- guided_exercise
- assignment
review_by: '2027-12-01'
---
## A unit of work
A **transaction** groups statements so they take effect **all together or not at all**. Start with `BEGIN`,
end with `COMMIT` to keep the changes or `ROLLBACK` to discard them. If the connection drops or a statement
fails, the database rolls back the uncommitted work.

## Autocommit
Outside an explicit transaction, each statement is its own transaction. Drivers and ORMs differ: psycopg 3
opens a transaction on the first statement unless autocommit is on; SQLAlchemy sessions wrap work until you
commit. Know which mode you are in.

## Keep them short
A transaction holds locks and keeps old row versions alive. Do not wait for a slow HTTP call or user input
inside one; do the slow work first, then open a short transaction to write the results.
