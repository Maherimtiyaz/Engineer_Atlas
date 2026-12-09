---
id: lesson.mle.numpy-arrays-vectorisation
title: NumPy arrays, axes, broadcasting and vectorisation
type: text
track: ai-ml
topics: [NumPy]
est_min: 45
objectives:
  - Inspect an array's shape, number of dimensions and dtype, and index rows, columns and slices.
  - Reduce along axis 0 or axis 1 and predict the shape of the result.
  - Use broadcasting and boolean masks to replace Python loops.
  - Measure the speed difference between a Python loop and a vectorised NumPy expression.
prerequisites: [lesson.mle.vectors-matrices-numpy]
real_world: >
  NumPy arrays sit under Pandas, scikit-learn and PyTorch tensors, which copy most of its ideas. Feature
  scaling, masking out bad rows and computing per-column statistics are all one-line array operations once
  you understand axes and broadcasting, and they run many times faster than the same work in a Python loop.
  Getting an axis wrong is a silent bug: the code runs and returns the wrong numbers.
visual: |
  scores (4 students x 3 tests)          axis=0 runs DOWN the rows
                 t0   t1   t2            axis=1 runs ACROSS the columns
  student 0  [  72   85   90 ]  ── mean(axis=1) ─► 82.33   (one per student)
  student 1  [  55   60   48 ]                   ► 54.33
  student 2  [  88   92   95 ]                   ► 91.67
  student 3  [  40   75   66 ]                   ► 60.33
                │    │    │
        mean(axis=0): 63.75  78.0  74.75         (one per test)

  broadcasting: (4, 3) - (3,)  ──►  the (3,) row is reused for all 4 rows
visual_alt: >
  A 4 by 3 array of scores, one row per student and one column per test. Taking the mean along axis 1 gives
  one value per student: 82.33, 54.33, 91.67 and 60.33. Taking the mean along axis 0 gives one value per
  test: 63.75, 78.0 and 74.75. Subtracting a length 3 row from the 4 by 3 array reuses that row for every
  student; this is broadcasting.
visual_caption: The axis you reduce over is the one that disappears from the shape.
references:
  - {resource: numpy-beginners, role: primary, note: "Indexing and slicing, basic array operations, broadcasting and more useful array operations."}
  - {resource: yt-campusx-numpy, role: secondary, note: "A NumPy playlist in Hindi and English covering arrays, broadcasting and vectorisation."}
walkthrough: |
  import time
  import numpy as np

  # Rows are students, columns are three test scores out of 100.
  scores = np.array([[72, 85, 90],
                     [55, 60, 48],
                     [88, 92, 95],
                     [40, 75, 66]], dtype=float)
  print("shape", scores.shape, "ndim", scores.ndim, "dtype", scores.dtype)
  print("row 0      ", scores[0])          # first student
  print("column 1   ", scores[:, 1])       # second test, every student
  print("mean axis=0", scores.mean(axis=0).round(2))   # down the rows: one per test
  print("mean axis=1", scores.mean(axis=1).round(2))   # across columns: one per student

  # Broadcasting: (4, 3) minus (3,) subtracts each test's mean from its column.
  centred = scores - scores.mean(axis=0)
  print("centred column means", centred.mean(axis=0).round(10))

  # Boolean masks select rows without a loop.
  passed_all = (scores >= 50).all(axis=1)
  print("passed every test:", passed_all, "->", scores[passed_all].shape[0], "students")
  print("reshape", np.arange(12).reshape(3, 4).shape, " flatten", scores.ravel().shape)

  # Vectorised versus a Python loop on one million numbers.
  x = np.random.default_rng(0).normal(size=1_000_000)
  t0 = time.perf_counter()
  total = 0.0
  for v in x:
      total += v * v
  t_loop = time.perf_counter() - t0
  t0 = time.perf_counter()
  total_vec = np.sum(x * x)
  t_vec = time.perf_counter() - t0
  print("same answer:", np.isclose(total, total_vec))
  print(f"loop {t_loop:.3f}s  vectorised {t_vec:.4f}s  (about {t_loop / t_vec:.0f}x faster)")

  # Output (the timings are from one run on one machine; yours will differ):
  # shape (4, 3) ndim 2 dtype float64
  # row 0       [72. 85. 90.]
  # column 1    [85. 60. 92. 75.]
  # mean axis=0 [63.75 78.   74.75]
  # mean axis=1 [82.33 54.33 91.67 60.33]
  # centred column means [0. 0. 0.]
  # passed every test: [ True False  True False] -> 2 students
  # reshape (3, 4)  flatten (12,)
  # same answer: True
  # loop 0.198s  vectorised 0.0046s  (about 43x faster)
guided_exercise: >
  Before running, write down the shape of `scores.mean(axis=0)`, `scores.mean(axis=1)` and
  `scores.mean(axis=1, keepdims=True)`, then check them. Now centre each student's row instead of each column:
  `scores - scores.mean(axis=1)` raises a broadcasting error because (4, 3) and (4,) do not line up from the
  right. Fix it with `keepdims=True` (giving shape (4, 1)) and check that every row of the result now has mean
  0. Run the timing part three times and note how much the numbers move.
independent_exercise: >
  Write `standardise(X)` that returns `(X - mean) / std` per column, using broadcasting and no loops, and a
  `clip_outliers(X, k)` that replaces any value more than k standard deviations from its column mean with that
  limit (look up `np.clip`, which accepts arrays as limits). Test both on a (1000, 4) random array: after
  `standardise`, every column has mean close to 0 and std close to 1.
quiz:
  - id: q.mledata.1
    stem: A has shape (200, 6). What is the shape of `A.sum(axis=0)`?
    options: ["(200,)", "(6,)", "(200, 6)", "(1,)"]
    answer: 1
    explanation: Summing down the rows removes axis 0 and leaves one total per column.
  - id: q.mledata.2
    stem: Which pair of shapes broadcasts together without an error?
    options: ["(5, 3) and (5,)", "(5, 3) and (3,)", "(5, 3) and (2, 3)", "(5, 3) and (4,)"]
    answer: 1
    explanation: Shapes are compared from the right. 3 matches 3 and the missing axis is stretched to 5. (5,) would need a shape of (5, 1).
  - id: q.mledata.3
    stem: What does `X[X[:, 0] > 10]` return?
    options: ["The first column, filtered", "Every row whose first value is greater than 10", "A boolean array", "Every value greater than 10, flattened"]
    answer: 1
    explanation: "`X[:, 0] > 10` is one True or False per row; indexing with it keeps the matching rows and all their columns."
  - id: q.mledata.4
    stem: Why is `np.sum(x * x)` much faster than a Python for-loop over x?
    options: ["NumPy uses a GPU automatically", "The loop runs in compiled code over a block of same-typed numbers instead of handling one Python object per step", "NumPy skips some elements", "Python loops are limited to 1,000 steps"]
    answer: 1
    explanation: Vectorised operations avoid the per-element overhead of the Python interpreter. NumPy does not use a GPU.
assignment: >
  Take any numeric CSV (or generate 10,000 rows with 5 columns), load it with `np.loadtxt` or `np.genfromtxt`,
  and report per-column mean, standard deviation, min and max with no Python loops. Then count the rows where
  any value is more than 3 standard deviations from its column mean, using one boolean mask.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Arrays, shapes and dtypes

A NumPy array holds numbers of one type (its `dtype`, such as float64) in a grid with a fixed `shape`.
`a[i]` picks a row, `a[:, j]` a column, and `a[1:3, :2]` a block. A slice is a view of the same memory, so
changing it changes the original; call `.copy()` when you need an independent array. `reshape` changes the
shape without changing the data, as long as the number of elements stays the same.

## Axes and broadcasting

Reductions such as `sum`, `mean`, `max` and `all` take an `axis`. The axis you name is the one that
disappears: on a (rows, cols) array, axis 0 gives one result per column and axis 1 one result per row.
Broadcasting lets arrays of different shapes combine: compare the shapes from the right, and each pair of
sizes must be equal or one of them must be 1. `keepdims=True` keeps the reduced axis as size 1, which is
often what you need to broadcast the result back.

## Vectorise instead of looping

A Python loop over an array handles one Python object per step. A vectorised expression hands the whole
array to compiled code. Replace loops with arithmetic on whole arrays, boolean masks for filtering, and
reductions with an axis. When performance matters, measure: the speed-up depends on the machine and the
operation, so do not rely on any single number.
