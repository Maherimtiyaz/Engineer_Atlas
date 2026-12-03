---
id: lesson.cs.dbms.relationships
title: Relationships
type: note
track: dbms
topics:
- Relationships
est_min: 20
objectives:
- Model one-to-one, one-to-many and many-to-many relationships.
- Use a junction table for many-to-many.
prerequisites: []
real_world: Users and notes (one-to-many), notes and tags (many-to-many), users and profiles (one-to-one) appear
  in almost every backend you will build.
visual: "  users 1 ───< notes          one user, many notes (FK notes.user_id)\n  notes >───< tags            via\
  \ junction table:\n               note_tags(note_id → notes.id, tag_id → tags.id, PRIMARY KEY (note_id, tag_id))\n"
visual_alt: Users have a one-to-many relationship with notes through a foreign key on notes. Notes and tags have
  a many-to-many relationship through a junction table note_tags whose primary key is the pair of note_id and tag_id.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
quiz:
- id: q.cs.dbms.relationships.1
  stem: Where does the foreign key go in a one-to-many relationship?
  options:
  - On the 'one' side
  - On the 'many' side
  - In a separate table always
  - Nowhere
  answer: 1
  explanation: Each child row points to its single parent.
- id: q.cs.dbms.relationships.2
  stem: How do you store a many-to-many relationship?
  options:
  - A comma-separated column
  - A junction table with two foreign keys
  - Two foreign keys on one table
  - A JSON file
  answer: 1
  explanation: The junction table holds one row per pair.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## One-to-many
The most common relationship. Put the **foreign key on the "many" side**: `notes.user_id` references
`users.id`. One user, many notes; each note has one user.

## Many-to-many
A note can have many tags and a tag many notes. Relational tables cannot hold lists in a column cleanly, so
add a **junction table** (`note_tags`) with one foreign key to each side and a composite primary key on the
pair, which also stops duplicates.

## One-to-one
Two tables share the same key, or one has a unique foreign key to the other (for example `profiles.user_id
UNIQUE`). Use it to split rarely used or sensitive columns from a hot table.

## Diagrams
An **entity-relationship (ER) diagram** shows entities, attributes and relationship cardinalities before you
write any SQL.
