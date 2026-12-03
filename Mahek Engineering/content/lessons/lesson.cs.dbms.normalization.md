---
id: lesson.cs.dbms.normalization
title: Normalization
type: note
track: dbms
topics:
- Normalization
est_min: 30
objectives:
- Explain the anomalies normalization prevents.
- Recognise 1NF, 2NF and 3NF violations.
- Know when to denormalize.
prerequisites: []
real_world: A user's email copied into every order row will eventually disagree with itself; normalizing keeps one
  source of truth, and deliberate denormalization is used for read-heavy reports.
visual: "  not normalized: orders(order_id, customer_name, customer_email, product, price)\n                  customer\
  \ email repeated on every order → update anomalies\n\n  3NF:  customers(id, name, email)\n        products(id,\
  \ name, price)\n        orders(id, customer_id → customers, product_id → products)\n"
visual_alt: An unnormalized orders table repeats customer details on every row. The 3NF design splits it into customers,
  products and orders tables linked by foreign keys.
references:
- resource: yt-neso-dbms
  role: primary
  note: English playlist covering this topic.
- resource: postgresql-tutorial
  role: deep
  note: Try the ideas in PostgreSQL's official tutorial.
quiz:
- id: q.cs.dbms.normalization.1
  stem: A table stores a list of phone numbers as '555-1, 555-2' in one column. Which normal form does it break?
  options:
  - 1NF
  - 2NF
  - 3NF
  - None
  answer: 0
  explanation: 1NF requires atomic values.
- id: q.cs.dbms.normalization.2
  stem: orders(order_id, customer_id, customer_city) stores the city on every order. What problem does this invite?
  options:
  - Faster joins
  - Update anomalies when a customer moves
  - Smaller storage
  - Deadlocks
  answer: 1
  explanation: The city depends on the customer, not the order, so copies can disagree.
completion: quiz >= 50% and the key ideas written in your notes
not_applicable:
- walkthrough
- guided_exercise
- independent_exercise
- assignment
review_by: '2027-12-01'
---
## The problem
Storing the same fact in several places causes **anomalies**: an **update** that changes one copy but not the
others, an **insert** that cannot happen without unrelated data, and a **delete** that loses facts by accident.

## Normal forms
- **1NF**: each column holds one atomic value; no repeating groups or lists in a cell.
- **2NF**: 1NF, and every non-key column depends on the **whole** primary key (matters for composite keys).
- **3NF**: 2NF, and non-key columns depend **only on the key**, not on other non-key columns (no transitive
  dependencies, such as storing a city's postcode next to a customer's city).
- **BCNF** tightens 3NF for some edge cases with overlapping candidate keys.

## Denormalization
Normalization optimizes for correct writes. For read-heavy workloads you may **denormalize** on purpose (a
cached count, a reporting table, a materialized view), accepting the work of keeping copies in sync.
