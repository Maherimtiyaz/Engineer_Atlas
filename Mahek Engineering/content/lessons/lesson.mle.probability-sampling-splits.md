---
id: lesson.mle.probability-sampling-splits
title: Probability, distributions, sampling and the train/test split
type: text
track: ai-ml
topics: [Statistics and probability]
est_min: 50
objectives:
  - Estimate a probability by simulation with a seeded NumPy random generator.
  - Compute mean, variance and standard deviation by formula and with NumPy, and know when to use ddof=1.
  - Draw samples from normal and uniform distributions and explain why larger samples give steadier estimates.
  - Split data into train and test sets that do not overlap, and explain why the test set must stay unseen.
prerequisites: [lesson.mle.vectors-matrices-numpy]
real_world: >
  Every model is fitted on a sample of the world and then used on data it has never seen. Mean and variance
  describe your features, distributions describe the noise, and the size of a sample decides how much you can
  trust a number such as an accuracy. The train/test split is the basic tool that tells you whether a model
  learned something general or only memorised the rows it saw.
visual: |
  one sample of n heights ──► its mean ── a different sample gives a different mean

  spread of sample means:   n = 5     ├────────────●────────────┤  std 3.76
                            n = 50          ├──────●──────┤        std 1.15
                            n = 5000              ├●┤              std 0.12

  all rows ──shuffle──► [ train 80% ............ | test 20% .. ]
                          fit the model here       score it here, once
visual_alt: >
  Repeated samples of size 5 have means spread widely, with a standard deviation of 3.76. Samples of size 50
  spread less, 1.15, and samples of size 5000 hardly spread at all, 0.12. Below, all rows are shuffled and cut
  into a training part of 80 percent, used to fit the model, and a test part of 20 percent, used once to score
  it.
visual_caption: Bigger samples give steadier estimates; a held-out test set gives an honest score.
references:
  - {resource: khan-statistics, role: primary, note: "The units on summarising quantitative data (mean, variance, standard deviation) and on random variables."}
  - {resource: yt-campusx-statistics-ml, role: secondary, note: "Statistics for ML in Hindi and English, including distributions and sampling."}
  - {resource: google-mlcc, role: secondary, note: "The material on datasets, generalisation and splitting data."}
walkthrough: |
  import numpy as np

  rng = np.random.default_rng(42)          # a seeded generator: same numbers every run

  # 1. Probability as a long-run frequency: roll a fair die many times.
  rolls = rng.integers(1, 7, size=60_000)  # 1..6
  print("P(six) estimate:", round(np.mean(rolls == 6), 4), " exact:", round(1 / 6, 4))

  # 2. Mean and variance, by the formula and by NumPy.
  x = np.array([2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0])
  mean = x.sum() / len(x)
  var = ((x - mean) ** 2).sum() / len(x)
  print("mean", mean, np.mean(x), " var", var, np.var(x), " std", np.std(x))
  print("sample var (ddof=1):", round(np.var(x, ddof=1), 4))

  # 3. Distributions: draw from a normal and a uniform, compare to their parameters.
  heights = rng.normal(loc=165, scale=8, size=10_000)   # mean 165 cm, std 8 cm
  print("normal  mean %.2f std %.2f" % (heights.mean(), heights.std()))
  print("within 1 std: %.3f" % np.mean(np.abs(heights - 165) < 8))
  u = rng.uniform(0, 1, size=10_000)
  print("uniform mean %.3f var %.4f (theory 0.5, %.4f)" % (u.mean(), u.var(), 1 / 12))

  # 4. Sampling: small samples give noisy estimates of the mean.
  for n in (5, 50, 5000):
      means = [rng.choice(heights, size=n).mean() for _ in range(1000)]
      print(f"n={n:5d}: sample means spread (std) {np.std(means):.2f}")

  # 5. A train/test split: shuffle the row indices once, then cut.
  n_rows = 10
  idx = rng.permutation(n_rows)
  cut = int(0.8 * n_rows)
  train_idx, test_idx = idx[:cut], idx[cut:]
  print("train", sorted(train_idx.tolist()), " test", sorted(test_idx.tolist()))
  assert set(train_idx).isdisjoint(test_idx)

  # Output:
  # P(six) estimate: 0.1658  exact: 0.1667
  # mean 5.0 5.0  var 4.0 4.0  std 2.0
  # sample var (ddof=1): 4.5714
  # normal  mean 164.97 std 8.07
  # within 1 std: 0.674
  # uniform mean 0.501 var 0.0830 (theory 0.5, 0.0833)
  # n=    5: sample means spread (std) 3.76
  # n=   50: sample means spread (std) 1.15
  # n= 5000: sample means spread (std) 0.12
  # train [0, 3, 4, 5, 6, 7, 8, 9]  test [1, 2]
guided_exercise: >
  Compute the mean and variance of x on paper: the mean is 40 / 8 = 5, the squared distances from 5 add up to
  32, so the variance is 32 / 8 = 4 and the standard deviation is 2. Check that against the output, then
  explain why `ddof=1` divides by 7 instead and gives a slightly larger number. In part 4, compare each spread
  with 8 divided by the square root of n (3.58, 1.13 and 0.11): the spread of a sample mean shrinks like
  1 / sqrt(n). Finally, change the seed to 1 and run again; every simulated number moves a little, the exact
  ones (mean 5, variance 4) do not.
independent_exercise: >
  Write `train_test_split_idx(n, test_frac, seed)` that returns two index arrays. Test that they do not overlap,
  that together they contain every index from 0 to n-1, that the test size is `round(n * test_frac)`, and that
  the same seed gives the same split. Then simulate a classifier that is right 80% of the time and score it on
  test sets of 20 and of 2,000 rows, 500 times each: report how far the measured accuracy wanders in each case.
quiz:
  - id: q.mlemath.9
    stem: The values are [1, 3, 5]. What is the population variance (divide by n)?
    options: ["2", "8/3", "4", "3"]
    answer: 1
    explanation: "The mean is 3; the squared distances are 4, 0 and 4, which sum to 8; 8 / 3 is about 2.67. With ddof=1 it would be 8 / 2 = 4."
  - id: q.mlemath.10
    stem: Why do we pass a seed, as in `np.random.default_rng(42)`?
    options: ["It makes the numbers more random", "It makes the results reproducible, so a run can be repeated exactly", "It is required by NumPy", "It makes sampling faster"]
    answer: 1
    explanation: The same seed produces the same sequence, so experiments and bugs can be reproduced.
  - id: q.mlemath.11
    stem: A model scores 99% on the rows it was trained on and 70% on a held-out test set. What does this suggest?
    options: ["The test set is broken", "The model memorised the training data and does not generalise well (overfitting)", "The model is excellent", "The two scores should be averaged"]
    answer: 1
    explanation: The test score is the honest estimate for new data. A large gap between train and test is the classic sign of overfitting.
  - id: q.mlemath.12
    stem: Accuracy is measured on test sets of 20 rows and of 2,000 rows. Which estimate is steadier from one test set to the next?
    options: ["20 rows", "2,000 rows", "They are equally steady", "It depends only on the model"]
    answer: 1
    explanation: The spread of an average shrinks like 1 / sqrt(n), so a larger test set gives a more trustworthy number.
assignment: >
  Write a short notebook or script that simulates 1,000 people's heights, shows the mean, standard deviation
  and the share within 1 and 2 standard deviations, and splits the rows 80/20 with your own function. Add a
  paragraph explaining in plain words why the test rows must never be used to choose anything about the model.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Probability and distributions

A probability is the long-run share of trials in which something happens, and a simulation estimates it by
counting. A distribution describes which values a random quantity takes and how often. The normal
distribution is a bell shape set by its mean and standard deviation (about 68% of values fall within one
standard deviation of the mean). The uniform distribution makes every value in a range equally likely.

## Mean, variance and samples

The mean is the average. The variance is the average squared distance from the mean, and the standard
deviation is its square root, in the same units as the data. NumPy's `np.var` divides by n; pass `ddof=1` to
divide by n - 1, the usual estimate when your data is a sample of a larger population. Any number computed
from a sample wanders from sample to sample, and the wandering of a mean shrinks like 1 / sqrt(n).

## Train and test

Shuffle the rows once with a seed, keep most for training and hold the rest out as a test set. Fit and tune
the model only on training data, then score it on the test set at the end. If test rows influence any choice,
such as features, scaling or settings, the test score stops being an honest estimate of how the model will do
on new data.
