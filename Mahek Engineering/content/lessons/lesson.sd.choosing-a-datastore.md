---
id: lesson.sd.choosing-a-datastore
title: Choosing a data store - relational, key-value or document
type: text
track: system-design
topics: [Database selection]
est_min: 50
objectives:
  - Describe what relational, key-value and document stores are each good at, and what each makes hard.
  - Start a data model from the access patterns - the reads and writes the API needs - not from the entities alone.
  - Add an index for a known query and confirm with a query plan that the database uses it.
prerequisites: [lesson.cs.dbms.indexes, lesson.cs.dbms.acid, lesson.sd.api-design]
real_world: >
  Choosing the store is one of the few design decisions that is expensive to undo, because data outlives code.
  A relational database such as PostgreSQL is the usual safe default for business data. Key-value stores are
  used for sessions, caches and lookups by id at high rates, and document stores for records that are read and
  written as one nested unit. Many systems use more than one.
visual: |
  Access pattern                       Relational (SQL)        Key-value              Document
  ───────────────────────────────────  ──────────────────────  ─────────────────────  ──────────────────────
  get order 1234 by id                 yes (primary key)       yes (fastest path)     yes (one read)
  order with all its items             JOIN                    one value if stored    one read, embedded
  user 42's 5 most recent orders       index (user_id,created) only if you keep a     index on user_id
                                                               second key yourself
  total lamps ever sold                one SUM query           scan everything        scan, or aggregation
  several rows changed atomically      transactions            usually one key only   usually one document
visual_alt: >
  A table compares three store types across five access patterns. Getting an order by id works well in all
  three. Reading an order with its items needs a join in SQL but is one read in a document store. A user's
  recent orders needs an index in SQL or the document store and a hand-maintained second key in a key-value
  store. A total across all orders is one SQL query but a full scan in a key-value store. Changing several
  records atomically is what relational transactions are for; the others usually guarantee it for one key or
  one document only.
visual_caption: List the access patterns first, then pick the store that serves the important ones without heroics.
references:
  - {resource: postgresql-tutorial, role: primary, note: "Re-read 'Transactions' in the Advanced Features part with these trade-offs in mind."}
  - {resource: redis-learn, role: supplementary, note: "A key-value store in practice; notice which questions it answers by key and which it cannot."}
  - {resource: yt-gauravsen-system-design, role: supplementary, note: "Find the videos on choosing a database."}
walkthrough: |
  # One shop's data in three shapes: relational (SQLite), key-value (dict) and document (nested dicts).
  import json
  import random
  import sqlite3

  random.seed(7)
  ORDERS = [{"id": i, "user_id": random.randint(1, 500), "created": i,
             "items": [{"sku": random.choice(["pen", "book", "lamp"]), "qty": random.randint(1, 3)}
                       for _ in range(random.randint(1, 3))]}
            for i in range(1, 5001)]

  # --- Relational: normalised tables, joins, constraints, ad-hoc queries
  db = sqlite3.connect(":memory:")
  db.executescript("""
      CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE order_items (order_id INTEGER NOT NULL REFERENCES orders(id),
                                sku TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0));
  """)
  with db:                                   # one transaction for the whole load
      for o in ORDERS:
          db.execute("INSERT INTO orders VALUES (?, ?, ?)", (o["id"], o["user_id"], o["created"]))
          db.executemany("INSERT INTO order_items VALUES (?, ?, ?)",
                         [(o["id"], it["sku"], it["qty"]) for it in o["items"]])

  RECENT_FOR_USER = "SELECT id FROM orders WHERE user_id = ? ORDER BY created DESC LIMIT 5"


  def plan(sql: str) -> str:
      return " | ".join(row[-1] for row in db.execute("EXPLAIN QUERY PLAN " + sql, (42,)))


  before = plan(RECENT_FOR_USER)
  db.execute("CREATE INDEX idx_orders_user_created ON orders (user_id, created)")
  after = plan(RECENT_FOR_USER)
  print("plan before index:", before)
  print("plan after index: ", after)
  recent_sql = [r[0] for r in db.execute(RECENT_FOR_USER, (42,))]

  lamps_sql = db.execute("SELECT SUM(qty) FROM order_items WHERE sku = 'lamp'").fetchone()[0]

  # --- Key-value: one key, one value. Fast lookups by key, nothing else.
  kv: dict[str, str] = {f"order:{o['id']}": json.dumps(o) for o in ORDERS}
  one = json.loads(kv["order:1234"])                 # exactly what a key-value store is good at
  # "recent orders for user 42" has no key, so you either scan everything...
  recent_scan = sorted((json.loads(v) for v in kv.values() if json.loads(v)["user_id"] == 42),
                       key=lambda o: o["created"], reverse=True)[:5]
  # ...or maintain a second key yourself on every write (the app now owns an index)
  kv_user_index: dict[str, list[int]] = {}
  for o in ORDERS:
      kv_user_index.setdefault(f"user:{o['user_id']}:orders", []).append(o["id"])
  recent_kv = sorted(kv_user_index["user:42:orders"], reverse=True)[:5]

  # --- Document: the order and its items stored together, read in one go
  docs = {o["id"]: o for o in ORDERS}
  whole_order = docs[1234]                           # no join: items come with the order
  lamps_docs = sum(it["qty"] for d in docs.values() for it in d["items"] if it["sku"] == "lamp")

  print("recent orders for user 42:", recent_sql)
  print("order 1234 items:", whole_order["items"])
  print("lamps sold:", lamps_sql, "(one SQL query) =", lamps_docs, "(scan of every document)")

  assert before.startswith("SCAN") and after.startswith("SEARCH") and "idx_orders_user_created" in after
  assert recent_sql == [o["id"] for o in recent_scan] == recent_kv
  assert one == whole_order
  assert lamps_sql == lamps_docs
  print("all checks passed")

  # Output:
  # plan before index: SCAN orders | USE TEMP B-TREE FOR ORDER BY
  # plan after index:  SEARCH orders USING COVERING INDEX idx_orders_user_created (user_id=?)
  # recent orders for user 42: [4708, 3499, 3371, 2478, 2444]
  # order 1234 items: [{'sku': 'book', 'qty': 3}]
  # lamps sold: 6604 (one SQL query) = 6604 (scan of every document)
  # all checks passed
guided_exercise: >
  Run the script and read both query plans. Drop the `created` column from the index (index only `user_id`)
  and print the plan again - what extra step appears, and why? Then add one more access pattern, "all orders
  that contain a book", and answer it in all three shapes. Which shape needed the most code?
independent_exercise: >
  For a library app (members, books, copies, loans), write the five most important access patterns as
  sentences. Choose a store for the core data and justify it in three sentences. Create the tables in SQLite
  with the indexes your patterns need, insert a few thousand rows, and print EXPLAIN QUERY PLAN for each query
  to show that every one is served by an index or a primary key.
quiz:
  - id: q.sdapi.5
    stem: Which need points most strongly to a relational database?
    options: ["Look up a session by its token", "Move stock between two warehouses so both rows change or neither does, and run ad-hoc reports", "Store a cached HTML page", "Keep a counter of page views"]
    answer: 1
    explanation: Multi-row transactions, constraints and flexible queries are what relational databases are built for.
  - id: q.sdapi.6
    stem: In a key-value store, how do you answer "all orders for user 42" quickly?
    options: ["The store indexes every field automatically", "Keep a second key such as `user:42:orders` up to date on every write, or scan everything", "Use a JOIN", "It cannot store orders at all"]
    answer: 1
    explanation: A key-value store only finds values by key. Any other question needs a key you maintain yourself, or a scan.
  - id: q.sdapi.7
    stem: What is the main advantage of embedding an order's items inside the order document?
    options: ["Reports across all orders become faster", "The order and its items are read and written together in one operation", "It removes the need for ids", "It enforces that quantities are positive"]
    answer: 1
    explanation: Embedding fits data that is always used together. Questions across many documents still need scans or extra indexes.
  - id: q.sdapi.8
    stem: The query plan for `SELECT ... WHERE user_id = ? ORDER BY created DESC LIMIT 5` changes from SCAN to SEARCH after an index on (user_id, created). What changed?
    options: ["The table was sorted on disk", "The database now jumps to user 42's entries in the index, already in created order, instead of reading every row", "The query now returns fewer rows", "Nothing; SEARCH and SCAN mean the same"]
    answer: 1
    explanation: The index matches both the filter and the sort, so the database reads a few index entries and stops after five.
assignment: >
  Write the data-model section for the link-saving service - access patterns, chosen store with reasons,
  tables or documents, and indexes. Create it in SQLite or PostgreSQL and attach the query plans that show
  each access pattern uses an index.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Start from access patterns

List what the API reads and writes, how often, and how large each piece is. Then model the data so the most
frequent and most important patterns are cheap. Entities tell you what exists; access patterns tell you how
it must be stored. Your capacity estimate tells you whether one machine is enough for now.

## Three families

Relational databases store normalised tables and give you joins, constraints, transactions across rows and
any query you think of later, with indexes for the frequent ones. Key-value stores find one value by key very
quickly and little else. Document stores keep a nested record together, which suits data read and written as
a whole, and many can index fields inside documents. When unsure, start relational: it handles most early
needs, and you can add a key-value cache or store later for one hot pattern.

## Indexes are part of the model

Each index serves specific queries and costs a little on every write. A composite index on (user_id, created)
serves "this user's newest orders" for both the filter and the order. Check with the query plan rather than
guessing, as the walkthrough does with SQLite's EXPLAIN QUERY PLAN; PostgreSQL's EXPLAIN works the same way.
