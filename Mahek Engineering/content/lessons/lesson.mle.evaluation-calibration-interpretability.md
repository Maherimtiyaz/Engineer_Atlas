---
id: lesson.mle.evaluation-calibration-interpretability
title: "Model evaluation in depth: calibration, cost-based thresholds, imbalance and interpretability"
type: text
track: ai-ml
topics: [Model evaluation, Supervised learning]
est_min: 65
objectives:
  - Evaluate a classifier on imbalanced data with PR AUC and ROC AUC instead of accuracy, and say what each one measures.
  - Check calibration with a reliability table and the Brier score, and recalibrate a model on held-out rows.
  - Choose a decision threshold from the real costs of false negatives and false positives.
  - Explain a fitted model with permutation importance and partial dependence, and name how correlated features mislead both.
prerequisites: [lesson.mle.gradient-boosting-tuning, lesson.mle.linear-logistic-regression]
real_world: >
  A fraud, credit or medical model is used to make decisions, and decisions have prices: a missed fraud costs
  the chargeback, a needless review costs an analyst's time. Those decisions need probabilities that mean what
  they say, a threshold set from those prices rather than from 0.5, and an explanation a risk team or regulator
  can check. Most real classification problems are also imbalanced, where accuracy flatters any model.
visual: |
  scores ─► [ ranking good? ] ROC AUC / PR AUC
         ─► [ probabilities honest? ] reliability table, Brier  ─► recalibrate on VALIDATION rows
         ─► [ decision ] threshold t minimising  C_FP x FP + C_FN x FN
                          calibrated p: act when p > C_FP / (C_FP + C_FN)   e.g. 1 / (1 + 20) = 0.048

  reliability table (balanced logistic regression, test rows)
    predicted  0.03  0.10  0.19  0.32  0.61
    observed   0.01  0.01  0.01  0.01  0.14     <- far too confident
visual_alt: >
  A model's scores are checked three ways: whether they rank cases well (ROC AUC and PR AUC), whether the
  probabilities are honest (a reliability table and the Brier score, fixed by recalibrating on validation rows),
  and which threshold minimises the total cost of false positives and false negatives. With calibrated
  probabilities, act when the probability exceeds the false-positive cost divided by the sum of both costs.
  Below, a reliability table shows a class-weighted logistic regression predicting 0.61 for a group whose
  observed rate is only 0.14.
visual_caption: Ranking, probability quality and the decision rule are three separate questions; check each one.
references:
  - {resource: google-mlcc, role: primary, note: "The classification material on thresholds, the confusion matrix, ROC and AUC, and prediction bias."}
  - {resource: sklearn-getting-started, role: supplementary, note: "The user guide sections on model evaluation, probability calibration and inspection, linked from this page, document every function used here."}
  - {resource: yt-campusx-100-days-ml, role: supplementary, note: "The videos on classification metrics (Hindi) are a gentler review of precision, recall and ROC."}
walkthrough: |
  import numpy as np
  from sklearn.datasets import make_classification
  from sklearn.model_selection import train_test_split
  from sklearn.pipeline import make_pipeline
  from sklearn.preprocessing import StandardScaler
  from sklearn.linear_model import LogisticRegression
  from sklearn.ensemble import HistGradientBoostingClassifier
  from sklearn.calibration import CalibratedClassifierCV, calibration_curve
  from sklearn.frozen import FrozenEstimator
  from sklearn.metrics import roc_auc_score, average_precision_score, brier_score_loss, confusion_matrix
  from sklearn.inspection import permutation_importance, partial_dependence

  # 3% positives (think: fraud). Columns 0-4 informative, 5-6 are linear mixes of them, 7-11 noise.
  X, y = make_classification(n_samples=20000, n_features=12, n_informative=5, n_redundant=2,
                             weights=[0.97], flip_y=0.01, shuffle=False, random_state=0)
  X_tr, X_rest, y_tr, y_rest = train_test_split(X, y, test_size=0.4, stratify=y, random_state=0)
  X_val, X_te, y_val, y_te = train_test_split(X_rest, y_rest, test_size=0.5, stratify=y_rest, random_state=0)
  print(f"positive rate {y.mean():.3f}; always-'no' accuracy on test {1 - y_te.mean():.3f}")

  models = {
      "logreg balanced": make_pipeline(StandardScaler(), LogisticRegression(class_weight="balanced")),
      "hgb": HistGradientBoostingClassifier(random_state=0),
  }
  for name, m in models.items():
      p = m.fit(X_tr, y_tr).predict_proba(X_te)[:, 1]
      print(f"{name:16} ROC AUC {roc_auc_score(y_te, p):.3f}  PR AUC {average_precision_score(y_te, p):.3f}  "
            f"Brier {brier_score_loss(y_te, p):.4f}  mean p {p.mean():.3f}")

  # Calibration: class_weight='balanced' ranks well but its probabilities are far too high
  lr = models["logreg balanced"]
  frac_pos, mean_pred = calibration_curve(y_te, lr.predict_proba(X_te)[:, 1], n_bins=5, strategy="quantile")
  print("logreg bins  predicted:", mean_pred.round(3), " observed:", frac_pos.round(3))
  cal = CalibratedClassifierCV(FrozenEstimator(lr), method="sigmoid").fit(X_val, y_val)   # fit on VALIDATION rows
  p_cal = cal.predict_proba(X_te)[:, 1]
  print(f"calibrated  Brier {brier_score_loss(y_te, p_cal):.4f}  mean p {p_cal.mean():.3f}  "
        f"ROC AUC {roc_auc_score(y_te, p_cal):.3f}")

  # Threshold from costs: a missed fraud (FN) costs 20, a needless review (FP) costs 1
  C_FN, C_FP = 20, 1
  def cost(y_true, p, t):
      tn, fp, fn, tp = confusion_matrix(y_true, p >= t).ravel()
      return C_FP * fp + C_FN * fn
  hgb = models["hgb"]
  p_val, p_te = hgb.predict_proba(X_val)[:, 1], hgb.predict_proba(X_te)[:, 1]
  grid = np.linspace(0.01, 0.99, 99)
  t_best = grid[np.argmin([cost(y_val, p_val, t) for t in grid])]                 # chosen on validation
  t_theory = C_FP / (C_FP + C_FN)                                                  # if p is calibrated
  for label, t in [("0.5 default", 0.5), (f"cost-tuned {t_best:.2f}", t_best), (f"theory {t_theory:.3f}", t_theory)]:
      print(f"threshold {label:18} test cost {cost(y_te, p_te, t)}")

  # Interpretability on held-out rows: permutation importance and partial dependence
  imp = permutation_importance(hgb, X_te, y_te, scoring="average_precision", n_repeats=10, random_state=0)
  order = imp.importances_mean.argsort()[::-1]
  print("permutation importance (drop in PR AUC):",
        ", ".join(f"x{i}={imp.importances_mean[i]:.3f}" for i in order[:7]))
  pd_res = partial_dependence(hgb, X_te, features=[order[0]], grid_resolution=5, kind="average",
                              method="brute", response_method="predict_proba")
  print(f"partial dependence of x{order[0]}: grid", pd_res["grid_values"][0].round(2),
        "avg p", pd_res["average"][0].round(3))

  # Output (one run; scikit-learn 1.9.1; numbers can differ slightly between versions):
  # positive rate 0.035; always-'no' accuracy on test 0.965
  # logreg balanced  ROC AUC 0.890  PR AUC 0.678  Brier 0.0940  mean p 0.251
  # hgb              ROC AUC 0.904  PR AUC 0.780  Brier 0.0122  mean p 0.026
  # logreg bins  predicted: [0.034 0.102 0.188 0.322 0.61 ]  observed: [0.005 0.006 0.012 0.009 0.144]
  # calibrated  Brier 0.0173  mean p 0.036  ROC AUC 0.890
  # threshold 0.5 default        test cost 1102
  # threshold cost-tuned 0.02    test cost 730
  # threshold theory 0.048       test cost 731
  # permutation importance (drop in PR AUC): x1=0.681, x2=0.293, x3=0.189, x0=0.170, x4=0.079, x5=0.013, x6=0.007
  # partial dependence of x1: grid [-1.   -0.03  0.93  1.9   2.87] avg p [0.378 0.066 0.006 0.004 0.003]
guided_exercise: >
  Run the script (a few seconds). Read it in four parts. Imbalance - predicting "no" for everyone already
  scores 0.965 accuracy, so accuracy is useless here; PR AUC separates the two models more clearly (0.678
  against 0.780) than ROC AUC does (0.890 against 0.904). Calibration - `class_weight="balanced"` reweights
  the classes, so its mean predicted probability is 0.251 against a true rate of 0.035; sigmoid recalibration on
  the validation rows brought the Brier score from 0.0940 to 0.0173 and left ROC AUC at 0.890, because
  calibration changes the numbers, not their order. Costs - the 0.5 default cost 1102 on the test rows, and both
  the threshold tuned on validation (0.02) and the theoretical one (0.048) cost about 730. Interpretability - x1
  dominates, and its partial dependence shows the average predicted probability falling from 0.378 to 0.003 as
  x1 rises. Now try these and compare with our results: `method="isotonic"` (Brier 0.0171); calibrating the HGB
  model too (0.0122 to 0.0118, it was already close); and `C_FN = 5`, which moved the tuned threshold to 0.04 and
  the test cost from 277 at 0.5 to 223. Finally append a near-copy of x1 as a 13th column
  (`X[:, 1] + np.random.default_rng(0).normal(0, 0.05, len(X))`), re-split with the same seeds, refit and recompute permutation importance: ours dropped x1 from
  0.681 to 0.042 and gave the copy 0.597, because the model can read the same signal from either column.
independent_exercise: >
  Replace the hand-written threshold grid with `TunedThresholdClassifierCV` (in `sklearn.model_selection`),
  wrapping a fresh HistGradientBoostingClassifier, with a scorer built by `make_scorer` that returns the negative
  cost. Fit it on the training rows only and report `best_threshold_` and its test cost (ours chose 0.02 and cost
  730). Then explain in three sentences why the threshold must be chosen on rows the model was not trained on,
  and why a threshold tuned for one cost ratio must be re-tuned when the business changes the ratio.
quiz:
  - id: q.mleadv.5
    stem: A logistic regression trained with `class_weight="balanced"` on data with 3.5% positives has ROC AUC 0.89, but its mean predicted probability is 0.25. What is true?
    options: ["The ranking is bad, so retrain without class weights", "The ROC AUC must be wrong", "It ranks cases well but its probabilities are inflated; recalibrate on held-out rows before using them as probabilities", "Nothing; mean probability should be 0.5 for balanced weights"]
    answer: 2
    explanation: Class weights change the effective base rate the model learns. Ranking survives, but probabilities do not; sigmoid or isotonic calibration on validation rows fixes them without changing the order.
  - id: q.mleadv.6
    stem: A missed fraud costs 20 and a needless review costs 1. The model's probabilities are well calibrated. Above which probability should you flag a transaction?
    options: ["About 0.048 (1 / 21)", "0.5", "0.95", "0.20"]
    answer: 0
    explanation: Flag when the expected cost of not flagging, p x 20, exceeds the cost of flagging, (1 - p) x 1. That gives p > 1/21. Without calibration, tune the threshold on validation rows instead.
  - id: q.mleadv.7
    stem: Permutation importance for `income` is close to zero, yet the model clearly uses income. The table also has `monthly_income`. What is the most likely explanation?
    options: ["Permutation importance only works for linear models", "The test set is too large", "Income is irrelevant and should be dropped", "When one of two correlated columns is shuffled, the model still reads the signal from the other, so each looks unimportant on its own"]
    answer: 3
    explanation: Correlated features share or hide importance. Permute them together as a group, or drop one, before concluding that a feature does not matter.
  - id: q.mleadv.8
    stem: With 3% positives, why is PR AUC (average precision) often more informative than ROC AUC?
    options: ["PR AUC is always higher", "PR AUC focuses on how precise the model is among the cases it flags, which is what suffers when negatives vastly outnumber positives", "ROC AUC cannot be computed on imbalanced data", "PR AUC does not need probabilities"]
    answer: 1
    explanation: ROC's false-positive rate divides by the huge number of negatives, so many false alarms barely move it. Precision counts them directly.
assignment: >
  Write a one-page model card for the HGB fraud model in this lesson: the data and its positive rate, ROC AUC,
  PR AUC and Brier on the test rows, the reliability table, the chosen threshold and the cost assumptions
  behind it, the top permutation importances with a warning about correlated features, and one partial
  dependence finding. Every number must come from your own run.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Imbalance and the right metric

When positives are rare, accuracy rewards predicting the majority class. Look at ranking metrics instead: ROC
AUC is the chance a random positive scores above a random negative, and PR AUC (average precision) summarises
precision across recall levels, so it reacts to false alarms among the flagged cases. Keep the split stratified
so every part has positives. Resampling or `class_weight` can help a model pay attention to the rare class, but
it distorts the predicted probabilities, which is why calibration comes next.

## Calibration and thresholds

A model is calibrated when, of the cases it gives 0.2, about 20% are positive. Check with
`calibration_curve` (a reliability table) and the Brier score, the mean squared error of the probabilities.
Fix it with `CalibratedClassifierCV` on rows the model was not trained on: sigmoid needs few rows; isotonic is
more flexible but can overfit small sets. Then turn probabilities into actions with costs, not 0.5. With
calibrated probabilities the cost-optimal rule is p > C_FP / (C_FP + C_FN); otherwise search the threshold on
validation rows and confirm the cost once on the test rows.

## Interpretability with care

Permutation importance shuffles one column on held-out rows and measures how much the score drops; it is
model-agnostic and uses your real metric. Partial dependence averages the prediction while one feature is set to
each grid value, showing its average effect. Both assume features can vary independently: correlated columns
share importance, and partial dependence then evaluates combinations that never occur. Compute them on test
rows, report the spread over repeats, and treat them as a description of the model, not of cause and effect.
