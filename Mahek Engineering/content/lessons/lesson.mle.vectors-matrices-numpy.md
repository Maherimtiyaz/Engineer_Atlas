---
id: lesson.mle.vectors-matrices-numpy
title: Vectors, matrices and dot products in NumPy
type: text
track: ai-ml
topics: [Mathematics for ML]
est_min: 45
objectives:
  - Represent a data point as a vector and a dataset as a matrix with one row per example.
  - Compute a dot product, a vector length and the cosine similarity of two vectors, by hand and with NumPy.
  - Read a matrix-vector product `X @ w` as one weighted sum per row, and predict the shape of the result before running it.
prerequisites: []
real_world: >
  Almost every model you will train stores its inputs as a matrix and its parameters as vectors. A linear
  model's prediction is a dot product, a neural network layer is a matrix product, and the similarity search
  behind recommendations and RAG compares vectors with cosine similarity. Shape errors are the most common
  bug in ML code, and they are easy to avoid once you can predict shapes on paper.
visual: |
  one house = a vector            the dataset = a matrix X (3 rows x 3 cols)
  [area, rooms, age]              ┌ 1.2  3.0  0.5 ┐ ── house 0
  [1.2,  3.0,   0.5]              │ 0.9  2.0  1.5 │ ── house 1
                                  └ 2.0  4.0  0.2 ┘ ── house 2

  X @ w  with  w = [50, 10, -5]:
  house 0:  1.2*50 + 3.0*10 + 0.5*(-5) =  87.5
  house 1:  0.9*50 + 2.0*10 + 1.5*(-5) =  57.5
  house 2:  2.0*50 + 4.0*10 + 0.2*(-5) = 139.0
  shapes:  (3, 3) @ (3,)  ->  (3,)      inner sizes must match
visual_alt: >
  A single house is a vector of three numbers: area, rooms and age. Three houses stacked as rows form a
  3 by 3 matrix X. Multiplying X by a weight vector w of length 3 gives one weighted sum per row: 87.5,
  57.5 and 139.0. The inner sizes of the two shapes must match, and the result has one value per row.
visual_caption: A matrix-vector product is one dot product per row.
references:
  - {resource: yt-3b1b-linear-algebra, role: primary, note: "Watch the opening videos on vectors, linear combinations and matrix multiplication, then the one on dot products."}
  - {resource: numpy-beginners, role: secondary, note: "Creating arrays, shapes and basic array operations."}
  - {resource: yt-campusx-maths-ml, role: secondary, note: "Hindi and English explanations of the same linear algebra ideas, aimed at ML."}
walkthrough: |
  import numpy as np

  # Two houses described by the same three features: area (100 m2), rooms, age (10 years)
  a = np.array([1.2, 3.0, 0.5])
  b = np.array([0.9, 2.0, 1.5])

  print("a + b      ", a + b)                 # element by element
  print("2 * a      ", 2 * a)                 # scale every element
  print("a . b      ", np.dot(a, b), a @ b)   # sum of products: 1.2*0.9 + 3*2 + 0.5*1.5
  print("length |a| ", np.linalg.norm(a).round(3), np.sqrt(a @ a).round(3))
  cos = (a @ b) / (np.linalg.norm(a) * np.linalg.norm(b))
  print("cosine     ", cos.round(3))          # 1 = same direction, 0 = unrelated (perpendicular)

  # A matrix: one row per house, one column per feature
  X = np.array([[1.2, 3.0, 0.5],
                [0.9, 2.0, 1.5],
                [2.0, 4.0, 0.2]])
  w = np.array([50.0, 10.0, -5.0])            # a weight for each feature
  print("X.shape    ", X.shape, " w.shape", w.shape)
  print("X @ w      ", X @ w)                 # one dot product per row = one prediction per house
  print("X.T.shape  ", X.T.shape)
  print("X @ X.T\n", (X @ X.T).round(2))      # every pair of houses' dot products
  try:
      X @ np.array([1.0, 2.0])
  except ValueError as e:
      print("shape error:", str(e)[:60])

  # Output:
  # a + b       [2.1 5.  2. ]
  # 2 * a       [2.4 6.  1. ]
  # a . b       7.83 7.83
  # length |a|  3.27 3.27
  # cosine      0.901
  # X.shape     (3, 3)  w.shape (3,)
  # X @ w       [ 87.5  57.5 139. ]
  # X.T.shape   (3, 3)
  # X @ X.T
  #  [[10.69  7.83 14.5 ]
  #  [ 7.83  7.06 10.1 ]
  #  [14.5  10.1  20.04]]
  # shape error: matmul: Input operand 1 has a mismatch in its core dimension
guided_exercise: >
  Work out `a @ b` on paper first (1.08 + 6.0 + 0.75), then run the script and compare. Next, predict the
  shape of `X @ X.T` before looking (3 rows times 3 rows gives a 3 by 3 table), and check that entry [0, 1]
  equals `a @ b`, because rows 0 and 1 of X are a and b. Finally, add a fourth column to X (say, distance to
  the station) without changing w, run `X @ w`, read the shape error, and fix it by giving w a fourth weight.
independent_exercise: >
  Write `cosine(u, v)` and `most_similar(X, q)`, which returns the index of the row of X with the highest
  cosine similarity to the query vector q. Use one matrix-vector product for all rows rather than a Python
  loop. Test it with a query equal to one of the rows (it must return that row) and with a query that is a
  scaled copy of a row, such as `3 * X[2]` (cosine ignores length, so it must still return 2).
quiz:
  - id: q.mlemath.1
    stem: What is the dot product of [1, 2, 3] and [4, 0, -1]?
    options: ["1", "4", "[4, 0, -3]", "7"]
    answer: 0
    explanation: "1*4 + 2*0 + 3*(-1) = 4 + 0 - 3 = 1. A dot product is one number, not a vector."
  - id: q.mlemath.2
    stem: X has shape (100, 5) and w has shape (5,). What is the shape of `X @ w`?
    options: ["(5,)", "(100,)", "(100, 5)", "It raises a shape error"]
    answer: 1
    explanation: The inner sizes (5 and 5) match and disappear; you get one weighted sum for each of the 100 rows.
  - id: q.mlemath.3
    stem: Two vectors have cosine similarity 0. What does that tell you?
    options: ["They are equal", "They point in opposite directions", "They are perpendicular: no shared direction", "One of them is all zeros"]
    answer: 2
    explanation: Cosine 1 means the same direction, -1 opposite, 0 perpendicular. A zero vector has no defined cosine at all.
  - id: q.mlemath.4
    stem: Which shapes can be multiplied with `@`?
    options: ["(2, 3) @ (2, 3)", "(2, 3) @ (3, 4)", "(3, 4) @ (2, 3)", "(4,) @ (3,)"]
    answer: 1
    explanation: "The number of columns of the left must equal the number of rows of the right. (2, 3) @ (3, 4) gives (2, 4)."
assignment: >
  Build a tiny "similar products" finder: describe 6 products as vectors of 4 numeric features each, stack
  them into a matrix, and for every product print the name of its most similar other product using cosine
  similarity. Write down the expected shape of every array you create as a comment next to it.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Vectors and the dot product

A vector is an ordered list of numbers. In ML it usually describes one example: one house, one user, one
sentence after it has been turned into numbers. The dot product of two vectors of the same length multiplies
them element by element and adds the results. It is large when the vectors point the same way. The length
(norm) of a vector is the square root of its dot product with itself, and dividing the dot product by both
lengths gives the cosine similarity, which compares direction only.

## Matrices as stacked examples

A matrix is a table of numbers. The usual convention is one row per example and one column per feature, so a
dataset of 1,000 houses with 3 features has shape (1000, 3). `X @ w` takes the dot product of every row with
w, which is exactly how a linear model makes a prediction for every example at once. `X.T` (the transpose)
swaps rows and columns.

## Think in shapes

For `A @ B`, the last size of A must equal the first size of B, and those two sizes disappear from the result:
(m, n) @ (n, p) gives (m, p), and (m, n) @ (n,) gives (m,). Before running any matrix code, write the shapes
down. When NumPy raises a "mismatch in its core dimension" error, print `.shape` for every operand and compare
them with what you expected.
