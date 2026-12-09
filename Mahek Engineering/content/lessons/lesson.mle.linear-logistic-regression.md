---
id: lesson.mle.linear-logistic-regression
title: The scikit-learn workflow with linear and logistic regression
type: text
track: ai-ml
topics: [Supervised learning, Model evaluation]
est_min: 50
objectives:
  - Follow the scikit-learn workflow - split, fit on training rows, predict and score on test rows.
  - Train a linear regression and a logistic regression and compare each with a dummy baseline.
  - Read regression metrics (MAE, RMSE, R2) and classification metrics (accuracy, precision, recall, confusion matrix).
prerequisites: [lesson.mle.pandas-clean-group-join, lesson.mle.probability-sampling-splits]
real_world: >
  Most ML work in companies is tabular data and simple models: predicting a price, a delivery time, whether a
  customer will leave. A linear or logistic model is often the model that ships, and it is always the model
  to beat. Teams that skip the baseline end up celebrating a model that is no better than predicting the
  average.
visual: |
  X (features), y (labels)
        │ train_test_split(random_state=0)
        ├──────────────► X_train, y_train ──► model.fit()  ── learns weights
        │                                         │
        └──────────────► X_test,  y_test  ──► model.predict() ──► metric(y_test, pred)
                                                  ▲
               DummyRegressor / DummyClassifier ──┘ the score every real model must beat
visual_alt: >
  The data is split once into training and test rows. The model is fitted only on the training rows, then
  predicts the test rows, and a metric compares those predictions with the true test labels. A dummy model
  goes through the same steps to give the baseline score.
visual_caption: Fit on training rows, score on rows the model has never seen, and always against a baseline.
references:
  - {resource: sklearn-getting-started, role: primary, note: "The estimator API (fit, predict), pipelines and model evaluation in one short page."}
  - {resource: google-mlcc, role: supplementary, note: "The linear regression, logistic regression and classification modules explain the same ideas with interactive visuals."}
  - {resource: yt-campusx-100-days-ml, role: supplementary, note: "The linear and logistic regression videos (Hindi) go deeper into the maths."}
walkthrough: |
  # pip install scikit-learn
  from sklearn.datasets import load_diabetes, load_breast_cancer
  from sklearn.model_selection import train_test_split
  from sklearn.dummy import DummyRegressor, DummyClassifier
  from sklearn.linear_model import LinearRegression, LogisticRegression
  from sklearn.preprocessing import StandardScaler
  from sklearn.pipeline import make_pipeline
  from sklearn.metrics import (mean_absolute_error, root_mean_squared_error, r2_score,
                               accuracy_score, precision_score, recall_score, confusion_matrix)

  # Regression: predict disease progression one year later from 10 measurements
  X, y = load_diabetes(return_X_y=True)
  X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.25, random_state=0)
  for name, model in [("baseline", DummyRegressor()), ("linear", LinearRegression())]:
      pred = model.fit(X_tr, y_tr).predict(X_te)
      print(f"{name:8} MAE={mean_absolute_error(y_te, pred):5.1f}  "
            f"RMSE={root_mean_squared_error(y_te, pred):5.1f}  R2={r2_score(y_te, pred):5.2f}")

  # Classification: is a tumour malignant (0) or benign (1)?
  X, y = load_breast_cancer(return_X_y=True)
  X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.25, random_state=0, stratify=y)
  baseline = DummyClassifier(strategy="most_frequent").fit(X_tr, y_tr)
  print("baseline accuracy", round(accuracy_score(y_te, baseline.predict(X_te)), 3))
  clf = make_pipeline(StandardScaler(), LogisticRegression())
  clf.fit(X_tr, y_tr)
  pred = clf.predict(X_te)
  print("logistic accuracy", round(accuracy_score(y_te, pred), 3))
  # Class 0 (malignant) is the one we must not miss, so score it as the "positive" class
  print("malignant precision", round(precision_score(y_te, pred, pos_label=0), 3),
        "recall", round(recall_score(y_te, pred, pos_label=0), 3))
  print(confusion_matrix(y_te, pred))
  print("P(benign) for first 3 test rows:", clf.predict_proba(X_te[:3])[:, 1].round(3))

  # Output (scikit-learn 1.9; numbers can differ slightly between versions):
  # baseline MAE= 58.3  RMSE= 70.5  R2=-0.00
  # linear   MAE= 45.1  RMSE= 56.4  R2= 0.36
  # baseline accuracy 0.629
  # logistic accuracy 0.958
  # malignant precision 0.943 recall 0.943
  # [[50  3]
  #  [ 3 87]]
  # P(benign) for first 3 test rows: [0.996 0.    0.   ]
guided_exercise: >
  Run the script and check the baseline first: a model that always predicts "benign" already gets 0.629
  accuracy, so 0.958 is the number to compare with that, not with zero. In the confusion matrix, rows are
  the true class and columns the prediction; find the 3 malignant tumours predicted as benign. Now replace
  `clf.predict(X_te)` with your own threshold - `pred = (clf.predict_proba(X_te)[:, 1] >= 0.9).astype(int)` -
  so the model only says "benign" when it is very sure. In our run malignant recall rose from 0.943 to 0.981
  (1 missed instead of 3) while malignant precision fell from 0.943 to 0.839 (10 benign tumours flagged).
  Finally remove `StandardScaler()` from the pipeline and run again: you should see a ConvergenceWarning,
  because the optimiser struggles when features have very different scales.
independent_exercise: >
  Using the diabetes data, print `model.coef_` for the fitted LinearRegression next to the feature names from
  `load_diabetes().feature_names`. Which three features have the largest absolute weights? Then fit the same
  model on only those three features and compare test MAE and R2 with the full model. Write two sentences on
  whether the smaller model is good enough and why the baseline matters for that judgement.
quiz:
  - id: q.mleclass.1
    stem: A regression model has R2 = 0.00 on the test set. What does that mean?
    options: ["It predicts perfectly", "It is no better than always predicting the mean of the labels", "It predicts the wrong sign every time", "The metric could not be computed"]
    answer: 1
    explanation: R2 compares the model's squared error with that of predicting the mean. 0 means no improvement on that baseline; it can go below 0.
  - id: q.mleclass.2
    stem: 95% of transactions are not fraud. A classifier has 95% accuracy. What should you check first?
    options: ["Nothing, 95% is good", "Whether it beats a model that always predicts 'not fraud', and its recall on fraud", "Its training time", "Whether it uses logistic regression"]
    answer: 1
    explanation: Always predicting the majority class already scores 95%. Recall on the rare class tells you how many frauds it actually finds.
  - id: q.mleclass.3
    stem: Why does `fit` get only `X_train, y_train`?
    options: ["fit cannot handle large arrays", "So the test score measures performance on rows the model has never seen", "Test rows have no labels", "It makes training faster"]
    answer: 1
    explanation: A model scored on rows it learned from looks better than it really is. The test rows stand in for future data.
  - id: q.mleclass.4
    stem: You raise the threshold for predicting "benign" from 0.5 to 0.9. What usually happens to recall on the malignant class?
    options: ["It goes up, and precision on malignant usually goes down", "It goes down", "It stays the same; thresholds only change accuracy", "Both precision and recall always go up"]
    answer: 0
    explanation: More rows are labelled malignant, so fewer are missed (higher recall) but more of the flags are wrong (lower precision).
assignment: >
  Pick one built-in scikit-learn dataset not used here (for example `load_wine` or `fetch_california_housing`).
  Write a script that splits it, fits a dummy baseline and a linear or logistic model, and prints a short
  report of the right metrics for the task. Add a comment saying which metric you would show a manager and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The workflow

Every scikit-learn model is an estimator with the same methods: `fit(X, y)` learns from data, `predict(X)`
returns predictions, and classifiers also have `predict_proba(X)`. `X` is a 2D array of features (one row per
example), `y` the labels. Split once with `train_test_split`, fix `random_state` so runs repeat, and use
`stratify=y` for classification so both parts keep the same class balance. Fit a `DummyRegressor` or
`DummyClassifier` first: it ignores the features, and its score is the floor every real model must clear.

## Linear and logistic regression

`LinearRegression` predicts a number as a weighted sum of the features plus a constant, choosing weights that
minimise squared error. `LogisticRegression` passes the same kind of weighted sum through a sigmoid to get a
probability between 0 and 1, then predicts the class with probability at least 0.5. Logistic regression is
fitted by an iterative optimiser, so scale features first with `StandardScaler`, inside a pipeline so the
scaler learns only from training rows.

## Reading the metrics

For regression, MAE is the average absolute error in the label's own units, RMSE punishes large errors more,
and R2 compares the model with predicting the mean (1 is perfect, 0 is no better). For classification,
accuracy is the share of correct predictions, which can mislead when one class is rare. Precision asks "of the
rows I flagged, how many were right?" and recall asks "of the rows I should have flagged, how many did I find?".
The confusion matrix shows all four counts, and moving the threshold trades precision against recall.
