---
id: lesson.mle.pandas-clean-group-join
title: "Pandas: loading, cleaning, grouping and joining"
type: text
track: ai-ml
topics: [Pandas, Data analysis]
est_min: 50
objectives:
  - Load a CSV into a DataFrame and check its shape, column types and missing values before doing anything else.
  - "Clean common problems: duplicate rows, untidy text and missing values, choosing what each one means."
  - Summarise data with `groupby` and named aggregations.
  - Join two tables with `merge`, choose the right `how`, and detect rows that did not match.
prerequisites: [lesson.mle.numpy-arrays-vectorisation]
real_world: >
  Most of the time on a real ML project goes into getting data into a usable table, not into the model.
  Duplicated rows inflate counts, spelling variants such as "mumbai" and " Mumbai " split one group into
  several, and a join that silently drops or duplicates rows changes every number after it. Pandas is the
  everyday tool for this work in Python.
visual: |
  orders.csv ──read_csv──► 7 rows
     │ drop_duplicates          -1 row  (order 4 appeared twice)
     │ strip + title-case city   " Delhi " -> "Delhi", "mumbai" -> "Mumbai"
     │ dropna(amount)           -1 row  (order 2 had no amount)
     ▼
  5 clean rows ──groupby(city)──► one row per city: orders, revenue, avg
     │
     └─merge(customers, on=customer_id, how="left")──► + segment column
                                    order 6 (customer c9) has no match -> NaN
visual_alt: >
  A CSV of 7 order rows is loaded. Dropping an exact duplicate removes one row, tidying the city text merges
  spelling variants, and dropping the row with no amount removes another, leaving 5 clean rows. Grouping by
  city gives one summary row per city. A left merge with the customers table adds a segment column; order 6,
  from an unknown customer, gets a missing value.
visual_caption: Inspect, clean, then summarise and join, checking the row count at every step.
references:
  - {resource: pandas-getting-started, role: primary, note: "The getting started tutorials on reading data, selecting subsets, summary statistics and combining tables."}
  - {resource: kaggle-pandas, role: secondary, note: "Short hands-on exercises on indexing, grouping, missing values and combining data."}
  - {resource: yt-campusx-pandas, role: secondary, note: "A Pandas playlist in Hindi and English."}
walkthrough: |
  import io
  import pandas as pd

  orders_csv = io.StringIO("""order_id,customer_id,amount,city,order_date
  1,c1,250.0,Pune,2026-01-03
  2,c2,,mumbai,2026-01-04
  3,c1,120.5,Pune,2026-01-04
  4,c3,999.0, Delhi ,2026-01-05
  4,c3,999.0, Delhi ,2026-01-05
  5,c2,80.0,Mumbai,2026-01-07
  6,c9,40.0,Pune,2026-01-08
  """)
  customers = pd.DataFrame({"customer_id": ["c1", "c2", "c3"],
                            "segment": ["student", "pro", "pro"]})

  df = pd.read_csv(orders_csv, parse_dates=["order_date"])
  print(df.shape)
  print(df.dtypes)
  print(df.isna().sum().to_dict())

  # Clean: drop exact duplicate rows, tidy text, decide what a missing amount means.
  df = df.drop_duplicates()
  df["city"] = df["city"].str.strip().str.title()
  df = df.dropna(subset=["amount"])          # here: an order with no amount is unusable
  print(df.shape, sorted(df["city"].unique()))

  # Group: one row per city with several aggregates.
  by_city = df.groupby("city").agg(orders=("order_id", "count"),
                                   revenue=("amount", "sum"),
                                   avg=("amount", "mean")).round(1)
  print(by_city)

  # Join: bring in each customer's segment. how="left" keeps orders with no match.
  joined = df.merge(customers, on="customer_id", how="left", validate="many_to_one")
  print(joined[["order_id", "customer_id", "segment"]])
  print("unmatched orders:", joined["segment"].isna().sum())
  print(joined.groupby("segment")["amount"].sum())

  # Output (pandas 3; pandas 2 shows text columns as "object" instead of "str"):
  # (7, 5)
  # order_id                int64
  # customer_id               str
  # amount                float64
  # city                      str
  # order_date     datetime64[us]
  # dtype: object
  # {'order_id': 0, 'customer_id': 0, 'amount': 1, 'city': 0, 'order_date': 0}
  # (5, 5) ['Delhi', 'Mumbai', 'Pune']
  #         orders  revenue    avg
  # city
  # Delhi        1    999.0  999.0
  # Mumbai       1     80.0   80.0
  # Pune         3    410.5  136.8
  #    order_id customer_id  segment
  # 0         1          c1  student
  # 1         3          c1  student
  # 2         4          c3      pro
  # 3         5          c2      pro
  # 4         6          c9      NaN
  # unmatched orders: 1
  # segment
  # pro        1079.0
  # student     370.5
  # Name: amount, dtype: float64
guided_exercise: >
  Run the script, then comment out the `drop_duplicates` line and run again: Delhi now shows 2 orders and
  1998.0 revenue, a number that looks plausible and is wrong. Put it back, then remove `.str.strip().str.title()`
  and also comment out the `dropna` line: the city list becomes `[' Delhi ', 'Mumbai', 'Pune', 'mumbai']`,
  so Mumbai is split into two groups, and the "mumbai" group shows a revenue of 0.0 because `sum` skips the
  missing amount.
  Finally change `how="left"` to `how="inner"` and notice that order 6 disappears from the joined table
  without any warning. Write one sentence for each change about how you would have noticed it.
independent_exercise: >
  Instead of dropping the order with no amount, fill it with the median amount of the same city
  (`groupby("city")["amount"].transform("median")` is one way) and record which rows were filled in a new
  boolean column `amount_imputed`. Then add a `month` column from `order_date` with `.dt.month` and produce a
  table of revenue per segment per month with `pivot_table`. Check the totals: the pivot leaves out order 6,
  whose segment is missing, so the pivot total plus the amounts of rows with no segment must equal
  `joined["amount"].sum()`.
quiz:
  - id: q.mledata.5
    stem: After `df.merge(other, on="id", how="left")` the result has more rows than df. What is the most likely cause?
    options: ["Left joins always add rows", "Some ids appear more than once in `other`, so matching rows are duplicated", "Missing values were filled in", "The merge sorted the rows"]
    answer: 1
    explanation: Each left row is repeated once per match. `validate="many_to_one"` turns this silent duplication into an error.
  - id: q.mledata.6
    stem: Which line gives one row per city with the number of orders and the total amount?
    options: ["`df.groupby(\"city\").agg(n=(\"order_id\", \"count\"), total=(\"amount\", \"sum\"))`", "`df.sort_values(\"city\")`", "`df[\"city\"].value_counts().sum()`", "`df.pivot(\"city\")`"]
    answer: 0
    explanation: Named aggregations in `agg` give one output column per (column, function) pair.
  - id: q.mledata.7
    stem: A city column contains "Pune", "pune" and " Pune". What should you do before grouping?
    options: ["Nothing; groupby ignores case", "Normalise the text, for example with `.str.strip().str.title()`", "Drop the column", "Sort the column"]
    answer: 1
    explanation: Grouping compares exact values, so the three spellings would become three groups.
assignment: >
  Find a small public CSV dataset with at least two related tables (or split one table into two yourself).
  Write a cleaning script that prints the shape and missing-value counts after every step, joins the tables
  with `validate` set, and saves the cleaned result to a new CSV. Explain each cleaning decision in a comment.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Look before you clean

Start every dataset with `df.shape`, `df.dtypes`, `df.head()` and `df.isna().sum()`. Check that numbers were
read as numbers and dates as dates (`parse_dates` helps). A column of numbers that loads as text usually hides
a stray value such as "unknown" or "1,200" (Pandas already reads "n/a" and empty cells as missing).

## Cleaning is a set of decisions

`drop_duplicates()` removes repeated rows. The `.str` methods tidy text. Missing values need a decision, not
a reflex: drop the row when it is unusable, fill it when a sensible value exists, and keep a flag column when
the fact that it was missing may matter. Assign the result back (`df = df.dropna(...)`), because most Pandas
methods return a new DataFrame.

## Grouping and joining

`groupby(key).agg(...)` splits the rows by key, applies functions to each group and combines the results into
one row per group. `merge` joins two tables on a key: `inner` keeps only matches, `left` keeps every left row
and fills missing matches with NaN. Count rows before and after every join, and use `validate` to state what
you expect, such as many orders to one customer.
