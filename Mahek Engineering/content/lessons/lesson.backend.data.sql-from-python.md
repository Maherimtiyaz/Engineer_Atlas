---
id: lesson.backend.data.sql-from-python
title: SQL from Python with psycopg
type: text
track: backend
topics: [PostgreSQL]
est_min: 45
objectives:
  - Connect to PostgreSQL from Python with psycopg 3 and run queries.
  - Pass values as query parameters, never by building the SQL string, so input cannot change the query.
  - Group statements into one transaction that commits together or rolls back together.
prerequisites: [lesson.cs.dbms.database-fundamentals]
real_world: >
  Every backend ends up sending SQL to a database. SQL injection, where user input is pasted into a query
  string, is still one of the most common serious security bugs. Parameters remove it completely, and
  transactions keep data consistent when a request fails halfway through.
visual: |
  conn.execute("INSERT INTO notes (title) VALUES (%s)", (title,))
                │                                     │
                └─ the SQL text (fixed) ──────┐       └─ the values (sent separately)
                                              ▼
                                         PostgreSQL ── never reads the values as SQL

  with conn.transaction():   UPDATE …  ✓
                             UPDATE …  ✗ error  ──►  ROLLBACK: neither change is kept
visual_alt: >
  The SQL text and the values travel to PostgreSQL separately, so the database never reads a value as SQL.
  Below, a transaction holds two updates; the second fails, so the whole transaction rolls back and neither
  change is kept.
visual_caption: Parameters keep data out of the SQL; transactions keep a group of changes all-or-nothing.
references:
  - {resource: postgresql-tutorial, role: primary, note: "Read 'The SQL Language' and 'Transactions' in the Advanced Features part."}
walkthrough: |
  # pip install "psycopg[binary]"
  import psycopg

  DSN = "postgresql://lab:lab@localhost:5432/lab_lesson"

  with psycopg.connect(DSN) as conn:   # commits if the block succeeds, rolls back if it raises
      conn.execute("DROP TABLE IF EXISTS notes")
      conn.execute("""
          CREATE TABLE notes (
              id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
              title text NOT NULL,
              likes integer NOT NULL DEFAULT 0 CHECK (likes >= 0)
          )""")
      hostile = "x'); DROP TABLE notes; --"
      for title in ["TCP handshake", hostile]:
          new_id = conn.execute(
              "INSERT INTO notes (title) VALUES (%s) RETURNING id", (title,)
          ).fetchone()[0]
          print("inserted", new_id)
      rows = conn.execute("SELECT id, title FROM notes WHERE title LIKE %s ORDER BY id", ("%",)).fetchall()
      print(rows)

  with psycopg.connect(DSN) as conn:
      try:
          with conn.transaction():                      # one unit: both updates, or neither
              conn.execute("UPDATE notes SET likes = likes + 1 WHERE id = %s", (1,))
              conn.execute("UPDATE notes SET likes = likes - 1 WHERE id = %s", (2,))  # breaks the CHECK
      except psycopg.errors.CheckViolation as e:
          print("rolled back:", e.diag.constraint_name)
      print(conn.execute("SELECT id, likes FROM notes ORDER BY id").fetchall())

  # Output:
  # inserted 1
  # inserted 2
  # [(1, 'TCP handshake'), (2, "x'); DROP TABLE notes; --")]
  # rolled back: notes_likes_check
  # [(1, 0), (2, 0)]        <- neither update was kept
guided_exercise: >
  Start a local PostgreSQL (or a free hosted one), create an empty database, change the DSN and run the
  script. Check that the hostile title was stored as plain text and the table still exists. Then delete the
  `with conn.transaction():` line (keep the two updates) and run again. The last SELECT now fails with
  `InFailedSqlTransaction`, because PostgreSQL aborted the whole open transaction. Finally connect with
  `psycopg.connect(DSN, autocommit=True)`, so each statement commits on its own, and run once more. Note 1 has
  1 like and note 2 still has 0: half of the change was kept. That is the bug transactions prevent.
independent_exercise: >
  Write `move_likes(conn, from_id, to_id, n)` that moves n likes from one note to another in one transaction,
  and raises `ValueError` if either note does not exist (check the row count of each UPDATE with
  `cursor.rowcount`). Test it with a note that exists and one that does not, and show that nothing changed
  after the failure.
quiz:
  - id: q.data.1
    stem: Why is `conn.execute(f"SELECT * FROM users WHERE name = '{name}'")` dangerous?
    options: ["It is slower than a parameter", "Input such as `' OR '1'='1` becomes part of the SQL and changes what the query does", "f-strings cannot contain quotes", "psycopg rejects f-strings"]
    answer: 1
    explanation: Building SQL from input lets the input rewrite the query. That is SQL injection.
  - id: q.data.2
    stem: In `conn.execute("... WHERE id = %s", (note_id,))`, what does psycopg do with `note_id`?
    options: ["Pastes it into the SQL text with Python string formatting", "Sends it to the server separately from the SQL, so it is always treated as a value", "Converts it to a string and escapes nothing", "Ignores it unless it is an int"]
    answer: 1
    explanation: The `%s` is a placeholder, not Python formatting. Always pass values this way, even when they look safe.
  - id: q.data.3
    stem: Inside `with conn.transaction():` the first UPDATE succeeds and the second raises an error. What is stored?
    options: ["The first update only", "Neither update", "Both updates", "It depends on the order of the rows"]
    answer: 1
    explanation: A transaction is all-or-nothing. The error rolls back everything done inside the block.
  - id: q.data.4
    stem: What does `RETURNING id` add to an INSERT?
    options: ["It reads the new row's generated id back in the same statement", "It undoes the insert", "It returns the number of rows in the table", "Nothing; it is only allowed in SELECT"]
    answer: 0
    explanation: RETURNING saves a second query to find the id the database generated.
assignment: >
  Give your bookmarks API a real PostgreSQL table: write `create_bookmark`, `get_bookmark` and
  `list_bookmarks` functions with psycopg and parameters only, and a test that tries a title containing a
  quote and a semicolon.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Connections and queries

`psycopg.connect(dsn)` opens a connection. `conn.execute(sql, params)` runs one statement and returns a
cursor; `.fetchone()` gives one row as a tuple and `.fetchall()` gives a list of them. Used as
`with psycopg.connect(...) as conn:`, the connection commits when the block ends normally, rolls back if it
raises, and then closes.

## Parameters, always

Write a `%s` placeholder where each value goes and pass the values as a tuple. psycopg sends the SQL text and
the values to the server separately, so a value can never be read as SQL, whatever characters it has. Never
build SQL with f-strings, `+` or `%` formatting from input. Placeholders cannot be used for table or column
names; if those must vary, choose them from a fixed list in your code.

## Transactions

PostgreSQL runs every statement in a transaction. `with conn.transaction():` groups several statements into
one: if any of them fails, all are rolled back. Use it whenever a request changes more than one row that must
stay consistent, such as moving money or stock from one place to another. Constraints such as `CHECK`,
`UNIQUE` and `NOT NULL` are the database refusing bad data, and they work even when your Python code has a
bug.
