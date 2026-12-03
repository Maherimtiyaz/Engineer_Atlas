---
id: lesson.cs.dbms.keys
title: Keys
type: note
track: dbms
topics:
- Keys
est_min: 20
objectives:
- Define primary, candidate, composite, foreign and unique keys.
- Choose between a natural and a surrogate primary key.
prerequisites: []
real_world: Every API resource ID is a primary key; foreign keys stop orphaned rows such as notes pointing at deleted
  users.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
walkthrough: "CREATE TABLE users (\n    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,   -- surrogate\
  \ key\n    email      text NOT NULL UNIQUE                               -- candidate key\n);\n\nCREATE TABLE\
  \ notes (\n    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,\n    user_id    bigint NOT NULL REFERENCES\
  \ users(id) ON DELETE CASCADE,  -- foreign key\n    title      text NOT NULL\n);\n"
quiz:
- id: q.cs.dbms.keys.1
  stem: What does a foreign key guarantee?
  options:
  - The column is unique
  - Each value exists as a key in the referenced table
  - The column is indexed for free in every database
  - The value never changes
  answer: 1
  explanation: It enforces referential integrity.
- id: q.cs.dbms.keys.2
  stem: Why do many apps use a surrogate primary key even when a natural key exists?
  options:
  - Natural keys can change
  - Surrogate keys are always shorter
  - SQL forbids natural keys
  - It disables constraints
  answer: 0
  explanation: A stable generated ID avoids cascading updates when the natural value changes.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- visual
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## Kinds of keys
- A **candidate key** is any set of columns that uniquely identifies a row (for example `email`).
- The **primary key** is the candidate key you choose as the row's identity. It is unique and not null.
- A **composite key** uses more than one column (for example `(order_id, line_no)`).
- A **unique constraint** enforces uniqueness on other candidate keys.
- A **foreign key** says a column's value must exist as a key in another table, which keeps references valid.

## Natural or surrogate?
A **natural key** comes from the data (an email, an ISBN); a **surrogate key** is generated (an identity
column or a UUID). Natural keys can change (people change emails), so most applications use a surrogate
primary key plus a unique constraint on the natural one.

## Foreign key actions
`ON DELETE CASCADE` deletes dependent rows; `RESTRICT` blocks the delete; `SET NULL` clears the reference.
Choose deliberately.
