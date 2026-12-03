---
id: lesson.cs.dbms.joins
title: Joins
type: note
track: dbms
topics:
- Joins
est_min: 30
objectives:
- Choose between INNER, LEFT, RIGHT, FULL and CROSS joins.
- Predict how NULLs appear in outer joins.
prerequisites: []
real_world: '''Show every user, even those without notes'' is a LEFT JOIN; using INNER by mistake silently drops
  users from a report.'
visual: "  users              notes                 INNER JOIN       LEFT JOIN (users ⟕ notes)\n  id name      \
  \      id user_id title      Asha  TCP         Asha  TCP\n  1  Asha            10 1       TCP        Asha  DNS\
  \         Asha  DNS\n  2  Ravi            11 1       DNS                          Ravi  NULL\n"
visual_alt: Users Asha and Ravi, and two notes both belonging to Asha. An inner join returns two rows for Asha.
  A left join returns Asha's two rows plus one row for Ravi with NULL for the note.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
walkthrough: '-- Every user and how many notes they have, including users with none.

  SELECT u.id, u.name, count(n.id) AS notes

  FROM users AS u

  LEFT JOIN notes AS n ON n.user_id = u.id

  GROUP BY u.id, u.name

  ORDER BY notes DESC;

  '
quiz:
- id: q.cs.dbms.joins.1
  stem: Which join keeps every user even if they have no notes?
  options:
  - INNER JOIN users and notes
  - users LEFT JOIN notes
  - users RIGHT JOIN notes
  - CROSS JOIN
  answer: 1
  explanation: LEFT JOIN keeps all rows of the left table.
- id: q.cs.dbms.joins.2
  stem: After users LEFT JOIN notes, what does count(n.id) return for a user with no notes?
  options:
  - '0'
  - '1'
  - 'NULL'
  - An error
  answer: 0
  explanation: count(column) ignores NULLs; count(*) would return 1.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Join types
- **INNER JOIN**: only rows with a match on both sides.
- **LEFT JOIN**: every row from the left table; columns from the right are **NULL** where there is no match.
- **RIGHT JOIN**: the mirror of LEFT (usually rewritten as LEFT by swapping the tables).
- **FULL JOIN**: every row from both sides, NULLs where unmatched.
- **CROSS JOIN**: every combination (the Cartesian product); rarely what you want by accident.

## Counting with outer joins
`count(*)` counts rows, including the NULL-padded row for a user with no notes (giving 1). `count(n.id)` counts
only non-NULL note IDs (giving 0). Use the column form after a LEFT JOIN.

## Filters and outer joins
A `WHERE n.title = 'x'` after a LEFT JOIN removes the NULL rows and turns it into an inner join in effect. Put
conditions on the right table inside the `ON` clause to keep unmatched left rows.
