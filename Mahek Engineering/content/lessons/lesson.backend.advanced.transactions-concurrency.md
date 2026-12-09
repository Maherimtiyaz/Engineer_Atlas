---
id: lesson.backend.advanced.transactions-concurrency
title: Transactions under concurrency - lost updates, locks and retries
type: text
track: backend
topics: [PostgreSQL, Transactions, Isolation levels, Deadlocks]
est_min: 65
objectives:
  - Reproduce a lost update with real concurrent connections and explain why READ COMMITTED allows it.
  - Prevent it four ways (atomic UPDATE, SELECT ... FOR UPDATE, a version column, REPEATABLE READ with retry) and choose between them by contention and by how long the work takes.
  - Cause a deadlock on purpose, prevent it by locking rows in a fixed order, and write a bounded retry for the errors PostgreSQL expects you to retry.
prerequisites: [lesson.cs.dbms.acid, lesson.backend.data.sql-from-python]
real_world: >
  Two requests that read a balance, stock count or seat map and then write a new value based on what they
  read will, sooner or later, run at the same moment. Without care, one write silently overwrites the other:
  no error, no log line, just money or stock that does not add up at the end of the month. Wrapping the code in
  a transaction does not fix this on its own; PostgreSQL's default isolation level allows it. You have to pick
  a concurrency strategy on purpose, and each one has a cost.
visual: |
  time ─────────────────────────────────────────────────────────►
  A: BEGIN  SELECT balance → 0   ......work......  UPDATE balance = 1  COMMIT
  B: BEGIN    SELECT balance → 0   ......work......  UPDATE balance = 1  COMMIT
                                                     final balance = 1, not 2  (lost update)

  FOR UPDATE   B's SELECT waits until A commits, then reads 1        → 2, slower
  version col  B's UPDATE ... WHERE version = 0 matches 0 rows       → B retries → 2
  REPEATABLE   B's UPDATE raises SerializationFailure                → B retries → 2
  atomic       UPDATE SET balance = balance + 1 (no read in Python)  → 2

  deadlock:  A locks row 1, wants row 2   B locks row 2, wants row 1   → PostgreSQL aborts one
  fix:       both lock rows in id order (1 then 2)                     → B waits, no cycle
visual_alt: >
  A timeline of two transactions A and B. Both read a balance of 0, both do some work, both write 1, so the
  final balance is 1 instead of 2: a lost update. Below, four fixes: FOR UPDATE makes B wait and then read 1;
  a version column makes B's update match no rows so B retries; REPEATABLE READ makes B's update fail with a
  serialization error so B retries; an atomic UPDATE does the arithmetic in the database. At the bottom, a
  deadlock where A and B lock two rows in opposite orders, fixed by always locking in id order.
visual_caption: Every fix either makes the second writer wait, makes it retry, or removes the read from Python altogether.
references:
  - {resource: postgresql-tutorial, role: primary, note: "The PostgreSQL manual that this tutorial belongs to has a chapter on concurrency control covering isolation levels, explicit locking and deadlocks."}
  - {resource: yt-neso-dbms, role: supporting, note: "The videos on concurrency control and serializability give the theory behind these anomalies."}
  - {resource: sqlalchemy-tutorial, role: optional, note: "If you use the ORM, look up with_for_update() and the version_id_col mapper option, which implement the same two patterns."}
walkthrough: |
  # pip install "psycopg[binary]"
  import threading
  import time

  import psycopg
  from psycopg import errors

  DSN = "postgresql://lab:lab@localhost:5432/lab_advanced"
  WORKERS = 10
  WORK = 0.05          # seconds between reading and writing, like a call to a payment service
  MAX_TRIES = 20       # never retry forever: give up and report an error instead


  def reset():
      with psycopg.connect(DSN) as conn:
          conn.execute("DROP TABLE IF EXISTS accounts")
          conn.execute("""CREATE TABLE accounts (
              id      int PRIMARY KEY,
              balance int NOT NULL,
              version int NOT NULL DEFAULT 0)""")
          conn.execute("INSERT INTO accounts (id, balance) VALUES (1, 0), (2, 0)")


  def balance():
      with psycopg.connect(DSN) as conn:
          return conn.execute("SELECT balance FROM accounts WHERE id = 1").fetchone()[0]


  def run(label, deposit):
      """Start WORKERS threads at the same moment; each deposits 1 into account 1."""
      reset()
      gate, retries = threading.Barrier(WORKERS), []

      def worker():
          with psycopg.connect(DSN) as conn:
              gate.wait()
              retries.append(deposit(conn))

      threads = [threading.Thread(target=worker) for _ in range(WORKERS)]
      start = time.perf_counter()
      for t in threads:
          t.start()
      for t in threads:
          t.join()
      took = time.perf_counter() - start
      print(f"{label:<22} balance={balance():>2} (expected {WORKERS})  retries={sum(retries):>2}  {took:.2f}s")


  def naive(conn):                                   # read, think, write: the lost update
      with conn.transaction():
          (b,) = conn.execute("SELECT balance FROM accounts WHERE id = 1").fetchone()
          time.sleep(WORK)
          conn.execute("UPDATE accounts SET balance = %s WHERE id = 1", (b + 1,))
      return 0


  def atomic(conn):                                  # let the database do the arithmetic
      with conn.transaction():
          time.sleep(WORK)
          conn.execute("UPDATE accounts SET balance = balance + 1 WHERE id = 1")
      return 0


  def for_update(conn):                              # pessimistic: lock the row before reading
      with conn.transaction():
          (b,) = conn.execute("SELECT balance FROM accounts WHERE id = 1 FOR UPDATE").fetchone()
          time.sleep(WORK)
          conn.execute("UPDATE accounts SET balance = %s WHERE id = 1", (b + 1,))
      return 0


  def optimistic(conn):                              # no lock; the write checks nothing changed
      for tries in range(MAX_TRIES):
          with conn.transaction():
              b, v = conn.execute("SELECT balance, version FROM accounts WHERE id = 1").fetchone()
              time.sleep(WORK)
              cur = conn.execute(
                  "UPDATE accounts SET balance = %s, version = version + 1 WHERE id = 1 AND version = %s",
                  (b + 1, v))
              if cur.rowcount == 1:
                  return tries
          # rowcount 0: someone else changed the row first; read again and retry
      raise RuntimeError("too much contention")


  def repeatable_read(conn):                         # the database detects the conflict for us
      for tries in range(MAX_TRIES):
          try:
              with conn.transaction():
                  conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
                  (b,) = conn.execute("SELECT balance FROM accounts WHERE id = 1").fetchone()
                  time.sleep(WORK)
                  conn.execute("UPDATE accounts SET balance = %s WHERE id = 1", (b + 1,))
                  return tries
          except errors.SerializationFailure:
              pass                                   # rolled back; run the whole transaction again
      raise RuntimeError("too much contention")


  run("naive read-then-write", naive)
  run("atomic UPDATE", atomic)
  run("SELECT ... FOR UPDATE", for_update)
  run("optimistic (version)", optimistic)
  run("REPEATABLE READ+retry", repeatable_read)


  # == Deadlock: two transfers lock the same two rows in opposite order ==
  def transfer(conn, src, dst, amount, ordered):
      with conn.transaction():
          if ordered:      # the fix: always lock rows in one global order (here, by id)
              conn.execute("SELECT id FROM accounts WHERE id IN (%s, %s) ORDER BY id FOR UPDATE", (src, dst))
          conn.execute("UPDATE accounts SET balance = balance - %s WHERE id = %s", (amount, src))
          time.sleep(0.2)
          conn.execute("UPDATE accounts SET balance = balance + %s WHERE id = %s", (amount, dst))


  def two_transfers(ordered):
      reset()
      results = {}

      def worker(name, src, dst):
          with psycopg.connect(DSN) as conn:
              try:
                  transfer(conn, src, dst, 5, ordered)
                  results[name] = "committed"
              except errors.DeadlockDetected:
                  results[name] = "DeadlockDetected (rolled back)"

      threads = [threading.Thread(target=worker, args=("1->2", 1, 2)),
                 threading.Thread(target=worker, args=("2->1", 2, 1))]
      start = time.perf_counter()
      for t in threads:
          t.start()
      for t in threads:
          t.join()
      print(f"ordered={ordered!s:<5}", dict(sorted(results.items())), f"{time.perf_counter() - start:.2f}s")


  two_transfers(ordered=False)
  two_transfers(ordered=True)

  # Output from one run (PostgreSQL 16, default deadlock_timeout of 1s; times vary by machine,
  # and which of the two deadlocked transfers PostgreSQL aborts can vary):
  # naive read-then-write  balance= 1 (expected 10)  retries= 0  0.11s
  # atomic UPDATE          balance=10 (expected 10)  retries= 0  0.10s
  # SELECT ... FOR UPDATE  balance=10 (expected 10)  retries= 0  0.61s
  # optimistic (version)   balance=10 (expected 10)  retries=45  0.59s
  # REPEATABLE READ+retry  balance=10 (expected 10)  retries=45  0.60s
  # ordered=False {'1->2': 'committed', '2->1': 'DeadlockDetected (rolled back)'} 1.22s
  # ordered=True  {'1->2': 'committed', '2->1': 'committed'} 0.42s
guided_exercise: >
  Run the script against an empty scratch database. Then set WORKERS to 20 and run again: the lost update
  still leaves a balance of 1, FOR UPDATE takes about twice as long, and the retries grow from 45 to 190.
  Work out why the retries are 9+8+...+1 with 10 workers (each round exactly one worker wins). Next, change
  REPEATABLE READ to SERIALIZABLE and confirm the result is the same for this read-then-write. Finally, delete
  the `if cur.rowcount == 1` check in `optimistic` so it always returns, and watch the balance go wrong
  again: a version column only protects you if you check that the UPDATE matched a row.
independent_exercise: >
  Write `transfer_with_retry(conn, src, dst, amount, attempts=5)` that calls `transfer(..., ordered=False)` and
  retries on `DeadlockDetected` and `SerializationFailure` only, sleeping a random time that doubles with each
  attempt, and re-raises after the last attempt. Run two opposite transfers at once and show that both
  commit (one of them after a retry) and that both balances end at 0. Then explain in two sentences why
  ordering the locks is still better than retrying.
quiz:
  - id: q.pbeadv.5
    stem: Two requests run `SELECT stock FROM items WHERE id = 1` and then `UPDATE items SET stock = <value read - 1>` inside transactions at PostgreSQL's default isolation level. Both read 5. What is the final stock?
    options: ["3, because each transaction is atomic", "An error, because READ COMMITTED forbids this", "5, because both roll back", "4, because the second UPDATE overwrites the first with a value computed from a stale read"]
    answer: 3
    explanation: READ COMMITTED lets both read 5. Each writes 4. Atomicity is about all-or-nothing, not about other transactions' reads.
  - id: q.pbeadv.6
    stem: A booking request must read a seat, call a payment service that takes about 2 seconds, then mark the seat sold. Conflicts on the same seat are rare. Which approach fits best?
    options: ["Optimistic locking with a version column, checked by the final UPDATE, with the payment call outside any transaction", "SELECT ... FOR UPDATE before the payment call, holding the row lock for 2 seconds", "Raise the isolation level and keep the transaction open across the call", "No protection; conflicts are rare"]
    answer: 0
    explanation: Holding a lock or an open transaction across a slow external call blocks other work and ties up connections. With rare conflicts, an optimistic check at write time is cheap; the rare loser retries or gets a clear error.
  - id: q.pbeadv.7
    stem: Why did the optimistic and REPEATABLE READ versions in the walkthrough need 45 retries for 10 workers?
    options: ["The database was slow", "Retries are random", "Each round only one worker can win, so the others all retry: 9 + 8 + ... + 1", "PostgreSQL limits each row to one update per second"]
    answer: 2
    explanation: Under heavy contention on one row, optimistic schemes waste work that grows with the square of the number of writers. That is when a lock or an atomic UPDATE is the better choice.
  - id: q.pbeadv.8
    stem: Transfer A locks account 1 then account 2; transfer B locks account 2 then account 1. What is the most reliable fix?
    options: ["Raise deadlock_timeout", "Lock the rows of every transfer in the same order, for example by ascending id", "Run transfers with autocommit on", "Catch DeadlockDetected and ignore it"]
    answer: 1
    explanation: A deadlock needs a cycle of waits. A single global lock order removes the cycle. Retrying on DeadlockDetected is a safety net, not the fix, and ignoring it loses the transfer.
assignment: >
  Add a stock reservation endpoint to your API (or a `reserve(item_id, qty)` function) that must never sell
  more than the stock. Write a test that fires 20 concurrent reservations at an item with stock 10 using real
  connections, and assert that exactly 10 succeed and stock ends at 0. Pick one strategy from this lesson and
  justify it in a comment: how long the work between read and write takes, and how often requests collide.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Why a transaction is not enough

PostgreSQL's default isolation level, READ COMMITTED, gives each statement a fresh snapshot. Two
transactions can therefore both read the same old value, compute a new one in Python, and write it, and the
second write wins without any error. This is a lost update. The walkthrough reproduces it with ten real
connections: the balance ends at 1, not 10. The simplest fix is to stop reading the value into Python at all:
`UPDATE ... SET balance = balance + 1` takes a row lock and works on the latest committed value. Use it, with
a `CHECK` constraint or a `WHERE balance >= %s` guard, whenever the change can be written as one statement.

## Wait or retry

When the logic needs the value in Python, choose. Pessimistic locking (`SELECT ... FOR UPDATE`) makes the
other writers wait: correct and simple, but every writer is serialised and the lock is held for as long as
the transaction is open, so never hold one across a slow HTTP call. Optimistic locking (a `version` column and
`UPDATE ... WHERE version = %s`, checking `rowcount`) never blocks, and REPEATABLE READ or SERIALIZABLE make
PostgreSQL detect the conflict and raise `SerializationFailure`. Both are cheap when conflicts are rare and
wasteful when they are common: in the walkthrough, ten writers on one row needed 45 retries. Retries must
rerun the whole transaction, including the read, must be capped, and should back off with random jitter.

## Deadlocks

A deadlock is a cycle: A holds row 1 and waits for row 2 while B holds row 2 and waits for row 1. PostgreSQL
checks for cycles after `deadlock_timeout` (1 second by default), aborts one transaction with
`DeadlockDetected` and lets the other finish. Prevent the cycle by taking locks in one global order, for
example `SELECT ... WHERE id IN (...) ORDER BY id FOR UPDATE` before the updates. Keep a bounded retry for
`DeadlockDetected` and `SerializationFailure` anyway, because a large system cannot guarantee a lock order
everywhere, and keep transactions short so they hold locks for as little time as possible.
