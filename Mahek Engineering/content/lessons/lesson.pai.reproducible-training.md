---
id: lesson.pai.reproducible-training
title: Reproducible training and versioned data and models
type: text
track: ai-ml
topics: [MLOps]
est_min: 50
objectives:
  - Fingerprint a dataset with a SHA-256 hash so any change to the data is detected.
  - Fix every source of randomness, so the same data, code and parameters give the same model and metrics.
  - Name each model version after what produced it, and save a manifest with data hash, parameters, metrics and library versions.
  - Explain why a model version that does not pin down its inputs is not a version at all.
prerequisites: [lesson.mle.trees-forests-kmeans]
real_world: >
  Months after a model ships, someone asks why it rejected a customer, or a retrain suddenly scores worse.
  Answering needs the exact data, code and settings that built the deployed model. Teams that cannot rebuild a
  model cannot debug it, compare it fairly or roll back to it with confidence. Regulated industries often
  have to show this record on request.
visual: |
  data.csv ──sha256──► 75a1d74a59df...  ┐
  PARAMS {n_estimators: 200, max_depth: 6, test_size: 0.25, seed: 42}  ├─► sha256 ─► version 5df99ade0683
  scikit-learn 1.9.1                    ┘
                                                  │
                                                  ▼
                        models/5df99ade0683/model.joblib
                        models/5df99ade0683/manifest.json
                          {data_sha256, rows, params, metrics, python, sklearn, trained_at}

  change one value in data.csv ──► new data hash ──► new version a262ecbf4809 (even with equal metrics)
visual_alt: >
  The SHA-256 hash of data.csv, the training parameters including the seed, and the scikit-learn version are
  hashed together into a version id, 5df99ade0683. The model and a manifest are saved in a folder named after
  that version; the manifest records the data hash, row count, parameters, metrics, Python and scikit-learn
  versions and the training time. Changing one value in the data gives a new data hash and so a new version,
  a262ecbf4809, even though the metrics are the same.
visual_caption: A model version is a fingerprint of everything that made the model.
references:
  - {resource: sklearn-getting-started, role: primary, note: "Read the getting-started guide for the fit, predict and evaluation API that the training script uses."}
  - {resource: fsdl-2022, role: secondary, note: "The course's lectures on ML infrastructure and deployment put data and model versioning in context."}
walkthrough: |
  # pip install scikit-learn pandas joblib

  # make_data.py    writes data.csv once (569 rows, 30 features, a 0/1 target)
  from sklearn.datasets import load_breast_cancer

  load_breast_cancer(as_frame=True).frame.to_csv("data.csv", index=False)


  # train.py    python train.py   -> models/<version>/model.joblib + manifest.json
  import hashlib
  import json
  import platform
  import random
  from datetime import datetime, timezone
  from pathlib import Path

  import joblib
  import numpy as np
  import pandas as pd
  import sklearn
  from sklearn.ensemble import RandomForestClassifier
  from sklearn.metrics import accuracy_score, f1_score
  from sklearn.model_selection import train_test_split

  DATA = Path("data.csv")
  PARAMS = {"n_estimators": 200, "max_depth": 6, "test_size": 0.25, "seed": 42}


  def sha256_of(path: Path) -> str:
      return hashlib.sha256(path.read_bytes()).hexdigest()


  def main() -> None:
      random.seed(PARAMS["seed"])
      np.random.seed(PARAMS["seed"])                   # for any library that uses the global generator
      data_hash = sha256_of(DATA)
      df = pd.read_csv(DATA)
      X, y = df.drop(columns="target"), df["target"]
      X_tr, X_te, y_tr, y_te = train_test_split(
          X, y, test_size=PARAMS["test_size"], random_state=PARAMS["seed"], stratify=y)
      model = RandomForestClassifier(n_estimators=PARAMS["n_estimators"], max_depth=PARAMS["max_depth"],
                                     random_state=PARAMS["seed"]).fit(X_tr, y_tr)
      pred = model.predict(X_te)
      metrics = {"accuracy": round(accuracy_score(y_te, pred), 4), "f1": round(f1_score(y_te, pred), 4)}

      # The version is a hash of everything that decides the model: data, parameters and library version.
      recipe = json.dumps({"data": data_hash, "params": PARAMS, "sklearn": sklearn.__version__}, sort_keys=True)
      version = hashlib.sha256(recipe.encode()).hexdigest()[:12]
      out = Path("models") / version
      out.mkdir(parents=True, exist_ok=True)
      joblib.dump(model, out / "model.joblib")
      manifest = {"version": version, "data_sha256": data_hash, "rows": len(df), "params": PARAMS,
                  "metrics": metrics, "python": platform.python_version(), "sklearn": sklearn.__version__,
                  "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
      (out / "manifest.json").write_text(json.dumps(manifest, indent=2))
      print(version, data_hash[:12], metrics)


  if __name__ == "__main__":
      main()

  # $ python make_data.py
  # $ python train.py                (prints: version, start of the data hash, metrics)
  # 5df99ade0683 75a1d74a59df {'accuracy': 0.958, 'f1': 0.967}
  # $ python train.py                (same data, code and parameters: same version, same metrics)
  # 5df99ade0683 75a1d74a59df {'accuracy': 0.958, 'f1': 0.967}
  #
  # After changing one value in data.csv (mean radius of the first row set to 30.0):
  # a262ecbf4809 32adcb286237 {'accuracy': 0.958, 'f1': 0.967}
  #
  # These values are from our machine with scikit-learn 1.9.1; another version may give other numbers,
  # which is exactly why the manifest records the library version.
guided_exercise: >
  Run `python make_data.py` and `python train.py` twice and confirm the version and metrics repeat. Open
  `models/<version>/manifest.json` and read every field. Change one value in the data with
  `python -c "import pandas as pd; df = pd.read_csv('data.csv'); df.loc[0, 'mean radius'] = 30.0; df.to_csv('data.csv', index=False)"`
  and train again: the data hash and the version change even though, on our machine, the metrics did not.
  Run `python make_data.py` to restore the original data. Now break reproducibility on purpose: delete the
  `np.random.seed(...)` line and both `random_state=PARAMS["seed"]` arguments, and train five times. On our
  machine the accuracy moved between 0.951 and 0.965, while the version stayed 5df99ade0683 every time, so
  each run silently overwrote the "same" model with a different one. Put the seeds back.
independent_exercise: >
  Write `compare.py` that reads every `models/*/manifest.json` and prints one line per version with its
  training time, data hash (first 12 characters), parameters and metrics, newest first. Then write
  `load_model(version)` that loads a model only after checking that the manifest's `sklearn` value matches the
  installed scikit-learn, and raises a clear error when it does not.
quiz:
  - id: q.paiops.1
    stem: Why hash the data file instead of recording only its file name?
    options: ["Hashes are shorter to type", "The same file name can hold different data; the hash changes whenever any byte changes", "File names are not allowed in JSON", "Hashing compresses the data"]
    answer: 1
    explanation: "`data.csv` today and `data.csv` next month are different datasets. The hash tells them apart."
  - id: q.paiops.2
    stem: Two runs of the same training script give accuracies 0.951 and 0.965. What is the most likely cause?
    options: ["The CPU is faulty", "A source of randomness, such as the train/test split or the model's own random choices, is not seeded", "Accuracy is always random", "pandas reads CSV files differently each time"]
    answer: 1
    explanation: Fix the seed for the split, the model and any global generator; then rerun and compare.
  - id: q.paiops.3
    stem: Why does the version id include the scikit-learn version as well as the data hash and parameters?
    options: ["It does not matter", "A different library version can train a different model from the same data and parameters, and may not load the old model file", "So the id is longer", "scikit-learn requires it"]
    answer: 1
    explanation: The library is part of the recipe. The manifest records Python and scikit-learn for the same reason.
  - id: q.paiops.4
    stem: Changing one data value gave a new version with exactly the same metrics. Was a new version right?
    options: ["No, equal metrics mean equal models", "Yes: the model was trained on different data, so it is a different model, even if this test set cannot tell them apart", "No, versions should only change when code changes", "Only if accuracy went up"]
    answer: 1
    explanation: Metrics summarise one test set. The version must identify the inputs, not the score.
assignment: >
  Add data hashing, fixed seeds and a manifest to a training script of your own. Train it twice to show the
  same version and metrics, change the data and show a new version, and keep the three manifests in a
  `models/` folder with a short README that explains how to rebuild each one.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Data, code and parameters decide the model

A trained model is the output of a recipe: the data, the code, the parameters, the library versions and the
random choices made along the way. Change any one and you may get a different model. Record all of them.
Hash the data file with SHA-256: if a single byte changes, the hash changes. Large teams use tools such as
DVC or a data lake with snapshots for the same job; the idea is identical.

## Make randomness repeatable

Train/test splits, random forests, neural network weights and data shuffling all use random numbers. Pass a
fixed `random_state` to every scikit-learn object that accepts one, and seed the global generators
(`random.seed`, `np.random.seed`, and `torch.manual_seed` for PyTorch). Then the same inputs give the same
model, and a change in a metric means something real changed. Some GPU operations are not deterministic even
with seeds; record that when it applies.

## Versions that mean something

Name each model version after a hash of its recipe, and save a manifest next to it with the data hash,
parameters, metrics, library versions and time. The serving lessons return this version with every
prediction, so any answer can be traced back to the exact data and settings that made the model. A version
string that does not pin down its inputs is just a label.
