---
id: lesson.mle.gradient-boosting-tuning
title: Gradient boosting and hyperparameter search done right
type: text
track: ai-ml
topics: [Supervised learning, Model evaluation]
est_min: 60
objectives:
  - Explain how gradient boosting builds an ensemble of small trees, each fitted to the errors of the trees before it.
  - Train scikit-learn's HistGradientBoostingClassifier on data with missing values and a categorical column, with early stopping.
  - Tune hyperparameters with RandomizedSearchCV over distributions instead of a fixed grid.
  - Get an honest score for a tuned model with a locked-away test set or nested cross-validation, and explain why best_score_ is optimistic.
prerequisites: [lesson.mle.trees-forests-kmeans, lesson.mle.pipelines-cv-leakage]
real_world: >
  Gradient-boosted trees are the default strong model for tabular data: fraud scores, credit risk, demand
  forecasts, ad click prediction and search ranking. Teams rarely lose because they picked the wrong library;
  they lose because they tuned on the same rows they reported, shipped a score that was a lucky maximum over
  dozens of trials, and then watched production accuracy come in lower. This lesson is about getting both the
  model and the number right.
visual: |
  Boosting: each small tree fits what the trees before it still get wrong
    prediction = base + lr*tree1 + lr*tree2 + lr*tree3 + ...      (stop when validation stalls)

  Nested cross-validation: the search is the model being scored
    outer fold 1: [ TEST ][ dev ........................................ ]
                             └─ RandomizedSearchCV: 25 settings x 3 inner folds
                                ─► refit best on the outer dev rows ─► score once on TEST
    outer fold 2: [ dev ][ TEST ][ dev ................................. ]   ... same again
    5 outer scores ─► mean +/- spread = estimate for "tune, then train" as a procedure
visual_alt: >
  Top, a boosted model's prediction is a base value plus many small trees, each scaled by the learning rate,
  added until a validation score stops improving. Below, nested cross-validation: each outer fold holds out a
  test part; inside the rest, a randomised search tries 25 settings with three inner folds, refits the best
  one and scores it once on the outer test part. Five outer scores give a mean and spread.
visual_caption: Tuning is part of training, so an honest score must come from rows the tuning never saw.
references:
  - {resource: sklearn-getting-started, role: primary, note: "The model selection and ensemble sections of the user guide, linked from this page, document every class used here."}
  - {resource: yt-campusx-100-days-ml, role: supplementary, note: "The series covers ensemble methods and hyperparameter tuning in Hindi; use it alongside this lesson."}
  - {resource: google-mlcc, role: supplementary, note: "The material on training, validation and test sets explains why the test set must stay untouched."}
walkthrough: |
  import numpy as np
  import pandas as pd
  from scipy.stats import loguniform, randint
  from sklearn.datasets import make_classification
  from sklearn.ensemble import HistGradientBoostingClassifier
  from sklearn.model_selection import (train_test_split, StratifiedKFold, RandomizedSearchCV,
                                       cross_val_score)

  # Synthetic tabular data: 10 numeric columns, a 4-level category, an interaction, 8% missing cells
  X_num, y = make_classification(n_samples=1500, n_features=10, n_informative=6, flip_y=0.08,
                                 class_sep=0.8, random_state=0)
  rng = np.random.default_rng(0)
  X = pd.DataFrame(X_num, columns=[f"f{i}" for i in range(10)])
  X["plan"] = pd.Categorical(rng.choice(["free", "basic", "pro", "team"], len(X)))
  y = np.where((X["plan"] == "team") & (X["f0"] > 0), 1, y)      # "team" plans with high f0 always convert
  X = X.mask(rng.random(X.shape) < 0.08)                          # NaNs: HGB routes them, no imputer
  X["plan"] = X["plan"].astype("category")

  # Lock the test set away FIRST. Every decision below uses X_dev only.
  X_dev, X_test, y_dev, y_test = train_test_split(X, y, test_size=0.25, stratify=y, random_state=0)

  base = HistGradientBoostingClassifier(
      categorical_features="from_dtype",     # native categorical splits for the 'plan' column
      max_iter=1000, early_stopping=True,    # add trees until the internal validation score stalls
      validation_fraction=0.15, n_iter_no_change=20, random_state=0)
  base.fit(X_dev, y_dev)
  print(f"defaults: {base.n_iter_} boosting rounds kept, test acc {base.score(X_test, y_test):.3f}")

  space = {                                  # distributions, not grids: every draw tries a new value of each
      "learning_rate": loguniform(0.01, 0.3),
      "max_leaf_nodes": randint(8, 64),
      "min_samples_leaf": randint(5, 80),
      "l2_regularization": loguniform(1e-3, 10),
  }
  inner = StratifiedKFold(n_splits=3, shuffle=True, random_state=1)
  search = RandomizedSearchCV(base, space, n_iter=25, cv=inner, scoring="accuracy",
                              random_state=0, n_jobs=-1)
  search.fit(X_dev, y_dev)                   # refits the best setting on all of X_dev at the end
  print("best:", ", ".join(f"{k}={v:.3g}" for k, v in search.best_params_.items()))
  print(f"best inner-CV acc {search.best_score_:.3f}  |  held-out test acc {search.score(X_test, y_test):.3f}")

  # Nested CV: the whole search is the "model" being scored, so the outer folds never steer the choice
  outer = StratifiedKFold(n_splits=5, shuffle=True, random_state=2)
  nested = cross_val_score(search, X_dev, y_dev, cv=outer)
  print(f"nested CV acc {nested.mean():.3f} +/- {nested.std():.3f}")

  # Why best_score_ is optimistic: tune on pure-noise labels, where the true accuracy is 0.5
  rng = np.random.default_rng(1)
  X_noise, y_noise = rng.normal(size=(150, 10)), rng.integers(0, 2, 150)
  noise_search = RandomizedSearchCV(HistGradientBoostingClassifier(max_iter=100, random_state=0), space,
                                    n_iter=40, cv=inner, random_state=0, n_jobs=-1).fit(X_noise, y_noise)
  noise_nested = cross_val_score(noise_search, X_noise, y_noise, cv=outer).mean()
  print(f"noise labels: best inner-CV acc {noise_search.best_score_:.3f}  |  nested CV acc {noise_nested:.3f}")

  # Output (one run; scikit-learn 1.9.1, pandas 3.1.2, scipy 1.18.1; numbers can differ slightly between versions):
  # defaults: 59 boosting rounds kept, test acc 0.829
  # best: l2_regularization=0.0792, learning_rate=0.0834, max_leaf_nodes=23, min_samples_leaf=18
  # best inner-CV acc 0.821  |  held-out test acc 0.845
  # nested CV acc 0.830 +/- 0.022
  # noise labels: best inner-CV acc 0.547  |  nested CV acc 0.487
guided_exercise: >
  Run the script (about a minute on our machine, mostly the nested search; it varies by machine). Note three things. Early
  stopping kept 59 of a possible 1000 rounds. Tuning moved test accuracy from 0.829 to 0.845, but with 375
  test rows the standard error of an accuracy near 0.83 is about 0.02 (sqrt(0.83 * 0.17 / 375)), so that gain
  is within noise - nested CV (0.830) agrees. And on pure-noise labels the best inner-CV score was 0.547 while
  nested CV gave 0.487: picking the maximum of many noisy scores is biased upwards. Now change the noise
  search to `n_iter=5` and `n_iter=100`; in our run best_score_ was 0.547 and 0.567, so more trials made the
  winner look better on labels that carry no signal. Then refit `base` with `early_stopping=False,
  learning_rate=0.3`: we saw all 1000 rounds used, training accuracy 1.000 and test accuracy 0.840. The
  model memorised the training rows and costs about 17 times more trees at prediction time for no gain.
  Finally drop the `plan` column from X_dev and X_test and refit `base`: our test accuracy fell to 0.800.
independent_exercise: >
  Use `load_breast_cancer` and treat the 30 columns as given. Lock away 25% as a test set. Compare a tuned
  HistGradientBoostingClassifier (RandomizedSearchCV, at least 20 draws over learning_rate, max_leaf_nodes,
  min_samples_leaf and l2_regularization) with a tuned LogisticRegression pipeline (search C on a log scale),
  using `scoring="roc_auc"` and the same inner and outer StratifiedKFold objects for both. Report for each: the
  best inner-CV score, the nested CV mean and spread, and the test score. Write two sentences on whether the
  difference between the models is larger than the spread, and which one you would ship.
quiz:
  - id: q.mleadv.1
    stem: A random search tries 100 settings with 3-fold CV and reports `best_score_ = 0.86`. Why is 0.86 a poor estimate of the tuned model's accuracy on new data?
    options: ["best_score_ is computed on training rows only", "3 folds is always too few", "It is the maximum of 100 noisy estimates on the same folds, so it is biased upwards; the folds helped choose the setting", "RandomizedSearchCV adds random noise to the score"]
    answer: 2
    explanation: Selecting the best of many noisy scores favours settings that got lucky on those folds. Score the chosen setting on rows the search never saw - a locked test set or outer folds.
  - id: q.mleadv.2
    stem: A HistGradientBoostingClassifier with `max_iter=1000, early_stopping=True` reports `n_iter_ = 59`. What happened?
    options: ["The internal validation score stopped improving, so boosting stopped after 59 rounds and kept those trees", "Only 59 rows were used", "The model crashed after 59 trees", "59 features were selected"]
    answer: 0
    explanation: Early stopping holds back a validation fraction and stops adding trees after n_iter_no_change rounds without improvement. It acts like choosing the number of trees automatically.
  - id: q.mleadv.3
    stem: You can afford 25 model fits and want to tune four hyperparameters. Why prefer randomised search to a grid?
    options: ["A grid cannot use cross-validation", "Randomised search always finds the global best", "Grid search does not support gradient boosting", "A 25-point grid tries barely two values per hyperparameter, while 25 random draws try 25 different values of each, which matters when only one or two of them really count"]
    answer: 3
    explanation: Usually a few hyperparameters dominate. Random draws explore many more distinct values of those, and log-uniform distributions suit scale parameters such as the learning rate.
  - id: q.mleadv.4
    stem: Nested CV gives 0.83 +/- 0.02 for "random search, then refit". Which model do you ship?
    options: ["The model from the outer fold with the highest score", "Run the same search on all your development data and ship its refitted best model; 0.83 is the estimate for that procedure", "Average the five outer models' hyperparameters", "None; nested CV models cannot be used"]
    answer: 1
    explanation: Nested CV scores a procedure, not one fitted model. Run the procedure once more on all available data and ship that result.
assignment: >
  Write `tune_and_evaluate(estimator, space, X, y, n_iter, scoring)` that returns a small report: best
  parameters from a search on all of X, the nested CV mean and spread, and the time taken. Run it for a
  gradient-boosted model on a tabular dataset of your choice (built-in or synthetic) and add a one-paragraph
  note on whether tuning beat the defaults by more than the outer-fold spread.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## How gradient boosting works

A random forest grows deep trees independently and averages them. Boosting grows shallow trees one after
another: each new tree is fitted to the gradient of the loss for the current predictions (for squared error,
simply the residuals), and its output is added after scaling by the learning rate. A small learning rate needs
more trees but usually generalises better; early stopping picks the number of trees for you from a held-back
validation fraction. `HistGradientBoostingClassifier` bins each feature into at most 255 buckets, which makes
it fast on large tables, routes missing values to whichever side of a split helps, and splits natively on
categorical columns. XGBoost, LightGBM and CatBoost are popular alternatives with the same core idea and more
options; learn the ideas here and the APIs transfer.

## The settings that matter

The learning rate and the number of rounds trade off against each other. Tree size (`max_leaf_nodes`,
`max_depth`) controls how complex the interactions can be. `min_samples_leaf` and `l2_regularization` stop
leaves from fitting a handful of rows. Search them with `RandomizedSearchCV` over distributions - log-uniform
for scale parameters such as the learning rate - and spend the budget on draws, not on a dense grid of
settings that barely matter. Tuning gains on tabular data are often small; check them against the spread.

## Honest numbers after tuning

Hyperparameter search is training, so the rows that chose the setting cannot also score it. Either lock away a
test set before any tuning and touch it once, or use nested cross-validation: an outer loop that scores the
whole search, and an inner loop the search uses to choose. `best_score_` is useful for comparing candidates
but biased upwards for reporting; the noise demo shows a search "finding" 55% accuracy on coin-flip labels.
Use the same fold objects when comparing models, and treat any gain smaller than the fold-to-fold spread as
unproven.
