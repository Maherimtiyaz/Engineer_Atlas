---
id: lesson.mle.pipelines-cv-leakage
title: Pipelines, feature engineering, cross-validation and data leakage
type: text
track: ai-ml
topics: [Feature engineering, Model evaluation, Supervised learning]
est_min: 50
objectives:
  - Build a Pipeline with a ColumnTransformer that imputes, scales and one-hot encodes mixed columns.
  - Engineer a useful numeric feature from a raw column, such as an age from a date.
  - Estimate performance with k-fold cross-validation and report the mean and the spread.
  - Recognise data leakage and prevent it by keeping every learned step inside the pipeline.
prerequisites: [lesson.mle.linear-logistic-regression]
real_world: >
  Real tables have text categories, dates and missing values, and models only accept numbers. The code that
  turns raw columns into numbers is where most production ML bugs live - a scaler fitted on all the data, a
  category the training data never had, a column that secretly contains the answer. A pipeline makes the
  same preparation run in training, in cross-validation and in production.
visual: |
  raw DataFrame ──► ColumnTransformer ────────────────────────────► LinearRegression
                     ├ numbers:  SimpleImputer ─► StandardScaler
                     └ city:     OneHotEncoder

  5-fold cross-validation (the whole pipeline is refitted every fold)
    fold 1: [TEST][train][train][train][train]
    fold 2: [train][TEST][train][train][train]
    ...
    fold 5: [train][train][train][train][TEST]   ─► 5 scores ─► mean +/- spread
visual_alt: >
  A raw table flows into a ColumnTransformer: numeric columns are imputed then scaled, the city column is
  one-hot encoded, and the result feeds a linear regression. Below, five-fold cross-validation uses each fifth
  of the rows once as the test part and refits the whole pipeline on the other four fifths, giving five scores.
visual_caption: Preparation lives inside the pipeline, so every fold learns it from that fold's training rows only.
references:
  - {resource: sklearn-getting-started, role: primary, note: "The sections on pipelines and model evaluation show the same pattern."}
  - {resource: google-mlcc, role: supplementary, note: "The data and feature modules cover numerical and categorical features and splitting data."}
  - {resource: yt-campusx-100-days-ml, role: supplementary, note: "The feature engineering and column transformer videos (Hindi) work through more examples."}
walkthrough: |
  import numpy as np
  import pandas as pd
  from sklearn.base import clone
  from sklearn.compose import ColumnTransformer
  from sklearn.impute import SimpleImputer
  from sklearn.preprocessing import OneHotEncoder, StandardScaler
  from sklearn.pipeline import Pipeline, make_pipeline
  from sklearn.linear_model import LinearRegression, LogisticRegression
  from sklearn.feature_selection import SelectKBest, f_classif
  from sklearn.model_selection import cross_val_score, KFold

  # A small synthetic flat-rent table: numbers, a category and some missing values
  rng = np.random.default_rng(0)
  n = 400
  df = pd.DataFrame({
      "area_m2": rng.uniform(30, 150, n),
      "rooms": rng.integers(1, 5, n),
      "city": rng.choice(["Pune", "Delhi", "Mumbai"], n),
  })
  df["built"] = pd.to_datetime("2000-01-01") + pd.to_timedelta(rng.integers(0, 8000, n), unit="D")
  city_bonus = df["city"].map({"Pune": 0, "Delhi": 8000, "Mumbai": 15000})
  df["rent"] = 300 * df["area_m2"] + 2000 * df["rooms"] + city_bonus + rng.normal(0, 3000, n)
  df.loc[rng.choice(n, 20, replace=False), "area_m2"] = np.nan        # missing values

  # Feature engineering: derive a number the model can use from a date column
  df["age_years"] = (pd.Timestamp("2026-01-01") - df["built"]).dt.days / 365.25
  X, y = df[["area_m2", "rooms", "age_years", "city"]], df["rent"]

  prep = ColumnTransformer([
      ("num", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), ["area_m2", "rooms", "age_years"]),
      ("cat", OneHotEncoder(handle_unknown="ignore"), ["city"]),
  ])
  model = Pipeline([("prep", prep), ("reg", LinearRegression())])

  cv = KFold(n_splits=5, shuffle=True, random_state=0)
  scores = cross_val_score(model, X, y, cv=cv, scoring="neg_mean_absolute_error")
  print("MAE per fold:", (-scores).round(0))
  print(f"mean MAE {-scores.mean():.0f} +/- {scores.std():.0f}")
  no_city = clone(model).set_params(prep__cat="drop")              # same pipeline without the city column
  without_city = cross_val_score(no_city, X, y, cv=cv, scoring="neg_mean_absolute_error")
  print(f"without city: mean MAE {-without_city.mean():.0f}")

  # Data leakage: pick features using ALL rows, then cross-validate. The labels are pure noise.
  X_noise = rng.normal(size=(100, 5000))
  y_noise = rng.integers(0, 2, 100)
  X_leaky = SelectKBest(f_classif, k=20).fit_transform(X_noise, y_noise)   # saw every label
  leaky = cross_val_score(LogisticRegression(), X_leaky, y_noise, cv=5).mean()
  honest = cross_val_score(make_pipeline(SelectKBest(f_classif, k=20), LogisticRegression()),
                           X_noise, y_noise, cv=5).mean()
  print(f"leaky CV accuracy {leaky:.2f}   honest CV accuracy {honest:.2f}")

  # Output (scikit-learn 1.9, pandas 3.1; numbers can differ slightly between versions):
  # MAE per fold: [2788. 2771. 2462. 3004. 2662.]
  # mean MAE 2737 +/- 177
  # without city: mean MAE 6049
  # leaky CV accuracy 0.91   honest CV accuracy 0.51
guided_exercise: >
  Run the script. The city column more than halves the error, which shows why encoding categories matters.
  Now fit the full pipeline with `model.fit(X, y)` and predict one new row whose city is "Chennai", a value
  never seen in training. With `handle_unknown="ignore"` it still returns a prediction (all three city
  columns are 0); change it to the default `OneHotEncoder()` and see the error instead. Then remove the
  `SimpleImputer` step so the numbers go straight into `StandardScaler`: fitting fails with "Input X contains
  NaN". Last, change `k=20` to `k=100` in the leakage demo. In our run the leaky score rose to 0.99 while the
  honest score stayed near 0.5 - more selected noise features give the leak more to work with.
independent_exercise: >
  Add two engineered features to the rent table inside the pipeline instead of in pandas: area per room
  (use a `FunctionTransformer` on the area and rooms columns) and a flag for buildings older than 15 years.
  Compare the 5-fold mean MAE before and after, with the same `cv` object. Then write down one feature you
  could add that would leak the answer (for example, something computed from `rent`) and show that it gives
  an impossibly low MAE.
quiz:
  - id: q.mleclass.5
    stem: You call `StandardScaler().fit_transform(X)` on the whole dataset, then run cross-validation on the result. What is wrong?
    options: ["Nothing, scaling has no parameters", "The scaler learned means and spreads from rows that later act as test rows, so the scores are optimistic", "StandardScaler cannot be used with cross-validation", "The scaler must be fitted on the test set instead"]
    answer: 1
    explanation: Every learned step must see only training rows. Put the scaler in a pipeline and cross-validate the pipeline.
  - id: q.mleclass.6
    stem: Why report the spread of cross-validation scores as well as the mean?
    options: ["The spread is required by scikit-learn", "It shows how much the score depends on which rows land in the test fold, so you can tell if a difference between models is real", "It makes the mean more accurate", "It measures training time"]
    answer: 1
    explanation: If two models differ by less than the fold-to-fold spread, the difference may just be noise from the split.
  - id: q.mleclass.7
    stem: Why encode a `city` column with one-hot encoding instead of mapping Pune=0, Delhi=1, Mumbai=2?
    options: ["One-hot is faster", "Integer codes invent an order and distances between cities that a linear model would treat as real", "Linear models cannot read integers", "One-hot removes missing values"]
    answer: 1
    explanation: With codes 0, 1, 2 the model would have to treat Mumbai as "twice Delhi". One column per city lets each have its own weight.
  - id: q.mleclass.8
    stem: A churn model scores 0.99 in cross-validation. One feature is "days since the account was closed". What is the likely cause?
    options: ["The model is excellent", "Target leakage: the feature is only known after the outcome, so it will not exist at prediction time", "Too few folds", "The data needs scaling"]
    answer: 1
    explanation: A feature that is only filled in after churn happened gives the answer away. Use only data available at the moment you predict.
assignment: >
  Take a CSV you cleaned in the data stage (or the rent table above) and build one pipeline that goes from the
  raw DataFrame to a prediction. Report the 5-fold mean and spread, save the fitted pipeline with `joblib.dump`,
  load it in a second script and predict two hand-written rows, including one with a missing value.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Pipelines and the ColumnTransformer

A `Pipeline` chains steps: every step but the last transforms the data, and the last one is the model.
`ColumnTransformer` sends different columns to different steps - impute and scale numbers, one-hot encode
categories - and joins the results. Calling `fit` on the pipeline fits every step on the same training rows,
and `predict` applies the learned steps to new rows. One object now holds all the preparation, so training
code and serving code cannot drift apart.

## Feature engineering and cross-validation

Feature engineering means giving the model inputs it can use: an age instead of a raw date, a ratio,
a flag, a one-hot column per category. Judge each change with cross-validation rather than one split.
`KFold(n_splits=5, shuffle=True, random_state=0)` divides the rows into five folds; each fold is the test set
once while the pipeline is refitted on the other four. Report the mean and the standard deviation, and compare
models with the same `cv` object so they see the same folds.

## Data leakage

Leakage is any way information from the test rows, or from the future, reaches training. Two common kinds:
fitting a preprocessing step (scaler, imputer, feature selector) on all rows before splitting, and features that
are only known after the outcome. The noise demo shows how strong the first can be: with random labels the
honest score is a coin flip, but selecting features on all rows first gives a score above 0.9. The fix is the
same every time - put every learned step inside the pipeline, and ask of each feature "would I have this
value at prediction time?".
