---
id: lesson.cs.dbms.sql
title: SQL
type: note
track: dbms
topics:
- SQL
est_min: 35
objectives:
- Write SELECT queries with filtering, grouping and ordering.
- Explain the logical order in which a query's clauses run.
prerequisites: []
real_world: Reports, admin pages and analytics queries are SQL; understanding GROUP BY and HAVING replaces slow
  Python loops over rows with one query.
visual: "  written order:   SELECT … FROM … WHERE … GROUP BY … HAVING … ORDER BY … LIMIT\n  logical order:   FROM/JOIN\
  \ → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT\n"
visual_alt: SQL clauses are written as SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT but are logically
  evaluated as FROM and JOIN, WHERE, GROUP BY, HAVING, SELECT, ORDER BY, LIMIT.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
walkthrough: '-- Notes per user in 2026, only users with at least 3 notes, most first.

  SELECT u.email, count(*) AS notes

  FROM notes AS n

  JOIN users AS u ON u.id = n.user_id

  WHERE n.created_at >= ''2026-01-01'' AND n.created_at < ''2027-01-01''

  GROUP BY u.email

  HAVING count(*) >= 3

  ORDER BY notes DESC

  LIMIT 10;

  '
independent_exercise: Write a query that returns each tag with the number of notes that use it, including tags with
  zero notes, sorted by count and then name.
quiz:
- id: q.cs.dbms.sql.1
  stem: Which clause filters groups after aggregation?
  options:
  - WHERE
  - HAVING
  - ORDER BY
  - LIMIT
  answer: 1
  explanation: WHERE filters rows before grouping; HAVING filters groups.
- id: q.cs.dbms.sql.2
  stem: Why can't you use a SELECT alias inside WHERE?
  options:
  - Aliases are not allowed in SQL
  - WHERE is evaluated before SELECT
  - WHERE only works on numbers
  - It is allowed in all databases
  answer: 1
  explanation: The alias does not exist yet when WHERE runs.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- assignment
review_by: '2027-12-01'
---
## The building blocks
- `SELECT` chooses columns and expressions; `FROM` and `JOIN` choose tables.
- `WHERE` filters **rows**; `GROUP BY` forms groups; aggregates (`count`, `sum`, `avg`) summarise each group.
- `HAVING` filters **groups** after aggregation; `ORDER BY` sorts; `LIMIT` and `OFFSET` page results.

## Logical order
The database evaluates `FROM/JOIN`, then `WHERE`, then `GROUP BY`, then `HAVING`, then `SELECT`, then
`ORDER BY`, then `LIMIT`. That explains common errors: you cannot use a `SELECT` alias in `WHERE` (it does not
exist yet), but you can in `ORDER BY`.

## Dates and ranges
Filter time with **half-open ranges** (`>= start AND < end`) rather than `BETWEEN` on timestamps, so the
boundary is never counted twice or missed.

## Parameters, never string building
From Python, always pass values as **parameters** (`cursor.execute(sql, params)` or your ORM). Building SQL
with f-strings invites SQL injection.
