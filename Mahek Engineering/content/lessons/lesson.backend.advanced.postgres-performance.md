---
id: lesson.backend.advanced.postgres-performance
title: PostgreSQL performance - plans, indexes and N+1 queries
type: text
track: backend
topics: [PostgreSQL, Query optimization, Indexing]
est_min: 65
objectives:
  - Read `EXPLAIN (ANALYZE, BUFFERS)` output and find the node that does the work, using buffers as well as time.
  - Choose between a single-column, a composite and a partial index for a real query, and say what each one costs.
  - Find N+1 queries from SQLAlchemy by counting statements, fix them with a loader option, and stop them coming back in tests.
prerequisites: [lesson.cs.dbms.indexes, lesson.backend.data.sqlalchemy-orm]
real_world: >
  Most slow endpoints are not slow because of Python. They send one query that reads far more rows than it
  returns, or they send hundreds of small queries where one would do. Both problems stay hidden on a laptop
  with a few hundred rows and appear in production when one customer has a hundred thousand orders. The fix is
  nearly always an index shaped like the query, or a loader option, and the skill is measuring before and after
  so you know which one you need.
visual: |
  Query: WHERE customer_id = 1 AND status = 'pending' ORDER BY created_at DESC LIMIT 20

  index                            what PostgreSQL does                         pages read
  none                             read all 1,000,000 rows, sort the matches    ~8,400
  (customer_id)                    fetch all ~100,000 rows of customer 1, sort  ~8,400
  (customer_id, created_at)        walk newest-first, skip shipped rows         ~58
  (customer_id, created_at)
     WHERE status = 'pending'      walk newest-first, every entry is a match    ~19

  N+1:  SELECT orders ... LIMIT 200          1 query
        SELECT customer WHERE id = ?         + 1 per distinct customer  = 174 queries
  fix:  joinedload(Order.customer)           1 query
visual_alt: >
  A table comparing four index choices for one query on a million-row orders table. With no index or an index
  on customer_id alone, PostgreSQL reads about 8,400 pages. A composite index on customer_id and created_at
  reads about 58 pages, and a partial version of it that only contains pending orders reads about 19. Below,
  an ORM loop sends 174 queries for 200 orders, and a joinedload option brings it down to one.
visual_caption: The best index matches the filter, the sort order and the rows you actually want; the best ORM query is one query.
references:
  - {resource: postgresql-tutorial, role: primary, note: "The PostgreSQL manual that this tutorial belongs to has chapters on using EXPLAIN and on index types, including partial indexes."}
  - {resource: sqlalchemy-tutorial, role: supporting, note: "The ORM querying part covers relationship loading and loader options such as selectinload and joinedload."}
  - {resource: pg4e-course, role: optional, note: "Background on PostgreSQL internals and indexing if the plan nodes are new to you."}
walkthrough: |
  # Part 1: indexes, measured.  perf.py   (pip install "psycopg[binary]" sqlalchemy)
  # Use an empty scratch database: this script drops and recreates two tables.
  import psycopg

  DSN = "postgresql://lab:lab@localhost:5432/lab_advanced"

  SETUP = """
  DROP TABLE IF EXISTS orders, customers;
  CREATE TABLE customers (
      id   bigint PRIMARY KEY,
      name text NOT NULL
  );
  CREATE TABLE orders (
      id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      customer_id bigint NOT NULL REFERENCES customers (id),
      status      text NOT NULL,
      total_cents integer NOT NULL,
      created_at  timestamptz NOT NULL
  );
  INSERT INTO customers SELECT g, 'customer ' || g FROM generate_series(1, 20000) AS g;
  -- 1,000,000 orders. Customer 1 is a big marketplace account with about 10% of them;
  -- about 3% of all orders are still 'pending'. setseed makes random() repeatable.
  SELECT setseed(0.42);
  INSERT INTO orders (customer_id, status, total_cents, created_at)
  SELECT CASE WHEN random() < 0.10 THEN 1 ELSE 2 + floor(random() * 19999)::bigint END,
         CASE WHEN random() < 0.03 THEN 'pending' ELSE 'shipped' END,
         100 + floor(random() * 50000)::int,
         timestamptz '2025-01-01' + make_interval(secs => g * 30)
  FROM generate_series(1, 1000000) AS g;
  ANALYZE customers, orders;
  """

  QUERY = """
  SELECT id, total_cents, created_at FROM orders
  WHERE customer_id = %s AND status = 'pending'
  ORDER BY created_at DESC LIMIT 20
  """


  def plan(conn, label):
      rows = conn.execute("EXPLAIN (ANALYZE, BUFFERS) " + QUERY, (1,)).fetchall()
      lines = [r[0] for r in rows]
      nodes = [l.strip().lstrip("-> ").split("  (")[0] for l in lines if "(cost=" in l]
      buffers = next(l.strip() for l in lines if l.strip().startswith("Buffers:"))
      total = next(l for l in lines if l.startswith("Execution Time"))
      print(f"{label:<28} {' > '.join(nodes[:3])}")
      print(f"{'':<28} {buffers} | {total}")


  with psycopg.connect(DSN, autocommit=True) as conn:
      conn.execute(SETUP)
      plan(conn, "no index")

      conn.execute("CREATE INDEX orders_customer_idx ON orders (customer_id)")
      plan(conn, "(customer_id)")

      conn.execute("CREATE INDEX orders_customer_created_idx ON orders (customer_id, created_at)")
      plan(conn, "(customer_id, created_at)")

      conn.execute("""CREATE INDEX orders_pending_idx ON orders (customer_id, created_at)
                      WHERE status = 'pending'""")
      plan(conn, "partial, pending only")

      for name in ("orders_customer_idx", "orders_customer_created_idx", "orders_pending_idx"):
          size = conn.execute("SELECT pg_size_pretty(pg_relation_size(%s::regclass))", (name,)).fetchone()[0]
          print(f"{name:<28} {size}")

  # Output from one run (PostgreSQL 16; times and hit/read splits vary by machine and cache):
  # no index                     Limit > Gather Merge > Sort
  #                              Buffers: shared hit=8448 | Execution Time: 42.277 ms
  # (customer_id)                Limit > Sort > Bitmap Heap Scan on orders
  #                              Buffers: shared hit=8337 read=87 | Execution Time: 30.625 ms
  # (customer_id, created_at)    Limit > Index Scan Backward using orders_customer_created_idx on orders
  #                              Buffers: shared hit=53 read=5 | Execution Time: 0.245 ms
  # partial, pending only        Limit > Index Scan Backward using orders_pending_idx on orders
  #                              Buffers: shared hit=17 read=2 | Execution Time: 0.074 ms
  # orders_customer_idx          7008 kB
  # orders_customer_created_idx  30 MB
  # orders_pending_idx           936 kB

  # Part 2: finding N+1.  nplus1.py   (run after perf.py; it reads the same tables)
  import time

  from sqlalchemy import ForeignKey, create_engine, event, select
  from sqlalchemy.orm import DeclarativeBase, Mapped, Session, joinedload, mapped_column, raiseload, relationship, selectinload


  class Base(DeclarativeBase):
      pass


  class Customer(Base):
      __tablename__ = "customers"
      id: Mapped[int] = mapped_column(primary_key=True)
      name: Mapped[str]


  class Order(Base):
      __tablename__ = "orders"
      id: Mapped[int] = mapped_column(primary_key=True)
      customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
      status: Mapped[str]
      total_cents: Mapped[int]
      customer: Mapped[Customer] = relationship()   # lazy="select" is the default


  engine = create_engine("postgresql+psycopg://lab:lab@localhost:5432/lab_advanced")
  statements: list[str] = []


  @event.listens_for(engine, "before_cursor_execute")
  def count(conn, cursor, statement, params, context, executemany):
      statements.append(statement)


  def report(label, options=()):
      statements.clear()
      start = time.perf_counter()
      with Session(engine) as session:
          stmt = (select(Order).where(Order.status == "pending")
                  .order_by(Order.id.desc()).limit(200).options(*options))
          rows = [(o.id, o.customer.name) for o in session.scalars(stmt)]
      ms = (time.perf_counter() - start) * 1000
      print(f"{label:<14} {len(rows)} rows, {len(statements):>3} queries, {ms:6.1f} ms")


  report("lazy (N+1)")
  report("selectinload", [selectinload(Order.customer)])
  report("joinedload", [joinedload(Order.customer)])
  try:
      report("raiseload", [raiseload("*")])      # in tests: make any lazy load an error
  except Exception as e:
      print("raiseload     ", type(e).__name__)

  # Output from one run (query counts are fixed by the data; times vary by machine):
  # lazy (N+1)     200 rows, 174 queries,   90.1 ms
  # selectinload   200 rows,   2 queries,   13.3 ms
  # joinedload     200 rows,   1 queries,    6.7 ms
  # raiseload      InvalidRequestError
guided_exercise: >
  Run perf.py, then nplus1.py, against an empty scratch database. In perf.py, change the query parameter from
  1 to 4242, a small customer, and run again: every plan with an index is now fast, because a small customer
  has few rows to sort. That is why the problem only appears for big accounts. Change it back, and in the
  final step change the query to `status = 'shipped'`. Use EXPLAIN to check which index PostgreSQL picks now
  (the partial index cannot be used, because shipped rows are not in it) and note the "Rows Removed by
  Filter" line. In nplus1.py, explain why the lazy version sends 174 queries for 200 orders and not 201
  (hint: the session's identity map loads customer 1 only once).
independent_exercise: >
  The finance team runs `SELECT count(*) FROM orders WHERE created_at >= '2025-06-01' AND created_at <
  '2025-06-02'`. Show with EXPLAIN ANALYZE that none of the three indexes helps it and explain why using the
  leftmost-column rule. Add the index you think it needs, measure before and after, and write down the extra
  disk space it costs and which writes it will slow down. Then drop `orders_customer_idx` and show that the
  composite index still serves `WHERE customer_id = %s` on its own, so the single-column index was redundant.
quiz:
  - id: q.pbeadv.1
    stem: "`EXPLAIN (ANALYZE, BUFFERS)` shows `Buffers: shared hit=8337 read=87` for one plan and `shared hit=53 read=5` for another. Why are buffers a better guide than Execution Time when you compare them on your laptop?"
    options: ["Buffers count pages touched, which does not depend on how warm your cache or how fast your machine is", "Execution Time is always wrong in EXPLAIN ANALYZE", "Buffers show the network time to the client", "Buffers count the number of rows returned"]
    answer: 0
    explanation: Time depends on the cache and the hardware; pages touched is a property of the plan, so it carries over to production much better.
  - id: q.pbeadv.2
    stem: "A dashboard runs `WHERE tenant_id = $1 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50`. Only 1% of rows are not deleted, and a few tenants own most rows. Which index fits best?"
    options: ["CREATE INDEX ON items (updated_at)", "CREATE INDEX ON items (deleted_at)", "CREATE INDEX ON items (tenant_id, updated_at) WHERE deleted_at IS NULL", "CREATE INDEX ON items (updated_at, tenant_id)"]
    answer: 2
    explanation: Equality column first, then the sort column, and a partial WHERE that keeps only the 1% of rows the query wants. The index stays small and every entry it walks is a match.
  - id: q.pbeadv.3
    stem: An endpoint returns 50 posts with their author names. A statement counter in a test shows 37 queries. What does that tell you?
    options: ["PostgreSQL retried 36 queries", "Lazy loading: one query for the posts plus one per distinct author not already in the session", "The connection pool has 37 connections", "selectinload is already on"]
    answer: 1
    explanation: The count is 1 + the number of distinct authors, because the session's identity map does not load the same author twice. Either way it is N+1 and a loader option fixes it.
  - id: q.pbeadv.4
    stem: What is the main cost of adding the composite index (customer_id, created_at) to a busy orders table?
    options: ["Reads of other tables become slower", "PostgreSQL stops using the primary key", "Transactions can no longer roll back", "More disk space, and every INSERT and every UPDATE of those columns must also write the index"]
    answer: 3
    explanation: In the walkthrough it took 30 MB on a million rows. Every index is paid for on each write, so drop indexes nothing uses.
assignment: >
  Take the slowest list endpoint in your bookmarks API (or the orders example). Load it with at least 200,000
  generated rows, with one user who owns a large share of them. Record EXPLAIN (ANALYZE, BUFFERS) and the
  statement count for one request, add one index and one loader option, and record both again. Write the
  before and after numbers, and the cost of the index in disk space, in your README.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Read the plan, not the clock

`EXPLAIN` shows the plan PostgreSQL chose; `EXPLAIN (ANALYZE, BUFFERS)` also runs it and reports real rows,
time and pages touched for every node. Start at the most indented nodes and look for the one that reads far
more rows than the query returns. Compare plans by buffers as well as time: time depends on your cache and
machine, but pages touched is a property of the plan. Always test with realistic, skewed data. A table where
every customer has 50 rows hides the problem that one customer with 100,000 rows exposes. Run `ANALYZE`
after loading data so the planner's statistics are current.

## Choosing an index

Shape the index like the query: equality columns first, then the column you sort or range-scan on, so
PostgreSQL can walk the index in order and stop after `LIMIT` rows. A partial index (`... WHERE status =
'pending'`) holds only the rows a hot query wants, so it is smaller and every entry is a match, but it can
only be used when the query's WHERE clause implies the index's condition. Every index costs disk space and
write time, and a composite index makes a single-column index on its first column redundant. On a live table,
`CREATE INDEX CONCURRENTLY` avoids blocking writes while it builds, at the cost of a slower build that cannot
run inside a transaction.

## Finding N+1 before production

Lazy relationships send one query per object the first time you touch them. Count statements with an
engine event in tests, as the walkthrough does, and assert an upper bound for important endpoints.
`selectinload` sends one extra query with `WHERE id IN (...)`, which suits collections; `joinedload` adds a
join, which suits many-to-one links like order to customer. `raiseload("*")`, or `lazy="raise"` on a
relationship, turns any accidental lazy load into an error, so new N+1 queries fail a test instead of
reaching production. In production, the `pg_stat_statements` extension (enabled in the server settings) shows
which statements run most often and take the most total time.
