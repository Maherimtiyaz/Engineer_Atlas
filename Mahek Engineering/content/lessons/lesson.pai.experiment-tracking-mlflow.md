---
id: lesson.pai.experiment-tracking-mlflow
title: Experiment tracking and a model registry with MLflow
type: text
track: ai-ml
topics: [MLOps]
est_min: 50
objectives:
  - Log each training run's parameters, metrics, data hash and model to a local MLflow tracking store.
  - Query runs as a table and pick the best one by a metric you chose in advance.
  - Register the chosen model as a numbered version and load it back by name and version.
  - Point an alias such as `champion` at a version, so serving follows the alias and rollback is one call.
prerequisites: [lesson.pai.reproducible-training]
real_world: >
  Tuning a model means dozens of runs with different settings. Without a record, the best run's settings live
  in someone's terminal history, and nobody can say which run the production model came from. Experiment
  trackers keep every run's inputs and results in one place, and a model registry gives deployed models
  names, numbered versions and labels that deployment tools can follow.
visual: |
  track.py ──► 3 runs (C = 0.01, 1.0, 100.0)
                 each run logs: params, metrics, tag data_sha256, model files
                       │
                       ▼
               mlflow.db (+ mlruns/ for files)
                       │ search_runs(order_by=["metrics.f1 DESC"])
                       ▼
               best run: logreg-C-1.0, f1 0.9889
                       │ register_model
                       ▼
     registry: cancer-classifier  v1 ◄── alias "champion"   serving loads
                                  v2                          models:/cancer-classifier@champion
visual_alt: >
  track.py makes three runs with C set to 0.01, 1.0 and 100.0. Each run logs its parameters, metrics, a
  data_sha256 tag and the model files into mlflow.db and the mlruns folder. search_runs ordered by F1 finds
  the best run, logreg-C-1.0 with F1 0.9889, and register_model turns it into version 1 of the registered
  model cancer-classifier. A later version 2 exists too. The alias champion points at version 1, and serving
  loads models:/cancer-classifier@champion.
visual_caption: Runs record what you tried; the registry records what you ship.
references:
  - {resource: fsdl-2022, role: primary, note: "The course's lectures on ML infrastructure and tooling explain why experiment tracking and model registries exist."}
  - {resource: sklearn-getting-started, role: secondary, note: "Reference for the Pipeline and model-fitting API used in the runs."}
walkthrough: |
  # pip install mlflow scikit-learn pandas    (MLflow is a large install; use a separate virtual environment)
  # Uses make_data.py from the previous lesson.

  # track.py    pip install mlflow scikit-learn pandas ; python make_data.py ; python track.py
  import hashlib

  import mlflow
  import pandas as pd
  from sklearn.linear_model import LogisticRegression
  from sklearn.metrics import accuracy_score, f1_score
  from sklearn.model_selection import train_test_split
  from sklearn.pipeline import make_pipeline
  from sklearn.preprocessing import StandardScaler

  mlflow.set_tracking_uri("sqlite:///mlflow.db")      # one local file holds every run
  mlflow.set_experiment("cancer-classifier")

  data_hash = hashlib.sha256(open("data.csv", "rb").read()).hexdigest()
  df = pd.read_csv("data.csv")
  X, y = df.drop(columns="target"), df["target"]
  X_tr, X_val, y_tr, y_val = train_test_split(X, y, test_size=0.25, random_state=42, stratify=y)

  model_uri = {}                                       # run id -> where its model was saved
  for C in [0.01, 1.0, 100.0]:                         # C: how weakly the weights are held back
      params = {"model": "logistic_regression", "C": C, "seed": 42}
      with mlflow.start_run(run_name=f"logreg-C-{C}") as run:
          mlflow.log_params(params)
          mlflow.set_tag("data_sha256", data_hash)
          model = make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000)).fit(X_tr, y_tr)
          pred = model.predict(X_val)
          mlflow.log_metrics({"accuracy": accuracy_score(y_val, pred), "f1": f1_score(y_val, pred)})
          info = mlflow.sklearn.log_model(model, name="model")
          model_uri[run.info.run_id] = info.model_uri

  runs = mlflow.search_runs(order_by=["metrics.f1 DESC"])   # every run in the experiment, as a DataFrame
  runs = runs[runs.run_id.isin(model_uri)]                   # only the runs this script just made
  print(runs[["tags.mlflow.runName", "params.C", "metrics.f1"]].round(4).to_string(index=False))

  best = runs.iloc[0]
  registered = mlflow.register_model(model_uri[best.run_id], "cancer-classifier")
  print("registered version", registered.version, "from", best["tags.mlflow.runName"])

  loaded = mlflow.sklearn.load_model(f"models:/cancer-classifier/{registered.version}")
  print("loaded model predicts", loaded.predict(X_val.head(5)).tolist())

  # $ python make_data.py && python track.py    (one run on our machine, MLflow 3.18.1)
  # ... INFO lines while MLflow creates mlflow.db and the experiment ...
  # tags.mlflow.runName params.C  metrics.f1
  #        logreg-C-1.0      1.0      0.9889
  #      logreg-C-100.0    100.0      0.9551
  #       logreg-C-0.01     0.01      0.9519
  # Successfully registered model 'cancer-classifier'.
  # Created version '1' of model 'cancer-classifier'.
  # registered version 1 from logreg-C-1.0
  # loaded model predicts [1, 0, 1, 1, 0]
  #
  # Running track.py again adds three new runs and registers version 2.
  # Browse everything with: mlflow ui --backend-store-uri sqlite:///mlflow.db --port 5000
guided_exercise: >
  Run `python make_data.py` and `python track.py`, then start
  `mlflow ui --backend-store-uri sqlite:///mlflow.db --port 5000` and open http://127.0.0.1:5000. Find the
  experiment, select the three runs and compare their F1 values and parameters; open one run and find the
  `data_sha256` tag and the model files. Stop the UI and run `python track.py` again: the script now reports
  version 2, the UI shows six runs, and the registry page lists two versions. Note that the scikit-learn
  model is a pipeline with a scaler and logistic regression; in MLflow 3.18.1, logging a random forest the
  same way stopped with an error about untrusted types, because MLflow now checks what a saved model file may
  contain before it trusts it.
independent_exercise: >
  With `MlflowClient().set_registered_model_alias("cancer-classifier", "champion", 2)`, point the alias at
  version 2 and load the model with `mlflow.sklearn.load_model("models:/cancer-classifier@champion")`. Then
  roll back by pointing the alias at version 1, and check with `get_model_version_by_alias` that the alias
  moved. Finally add a fourth value of C, log it, and register a new version only when its F1 beats the
  current champion's.
quiz:
  - id: q.paiops.5
    stem: What is the difference between an MLflow run and a registered model version?
    options: ["They are the same thing", "A run records one training attempt (inputs, metrics, files); a registered version is a model you chose to name and number for use", "Runs are for deep learning only", "Versions store metrics and runs store models"]
    answer: 1
    explanation: Most runs are experiments that go nowhere. Registering marks the few that might ship.
  - id: q.paiops.6
    stem: Why log the data hash as a tag on every run?
    options: ["MLflow needs it to start", "So runs trained on different data are never compared as if only the parameters changed", "To make the database smaller", "It encrypts the data"]
    answer: 1
    explanation: A better score on different data is not a better model on the same problem. The tag lets you filter and compare fairly.
  - id: q.paiops.7
    stem: The serving code loads `models:/cancer-classifier@champion`. Version 3 misbehaves in production. What is the quickest rollback?
    options: ["Retrain the model from scratch", "Point the `champion` alias back at the previous good version and restart or reload the service", "Delete the MLflow database", "Change the code to load a file by path"]
    answer: 1
    explanation: Serving follows the alias, so moving it changes what loads next, without a code change.
  - id: q.paiops.8
    stem: The script picks the best run by `metrics.f1` on the validation split. What must stay true for that choice to be trustworthy?
    options: ["Every run used the same data and the same split, and the metric was chosen before looking at results", "The runs ran on the same day", "C is the only parameter", "The UI was open during training"]
    answer: 0
    explanation: Comparing runs only means something when everything except the thing being tested is the same.
assignment: >
  Track one of your own training scripts with MLflow: log parameters, metrics, the data hash and the model for
  at least five runs, register the best, give it the `champion` alias, and change your FastAPI service from the
  serving lessons to load the model through the alias and return the registered version with every prediction.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Track every run

An experiment tracker stores, for each training run, the parameters, the metrics, tags such as the data
hash, and files such as the model. With MLflow, `set_tracking_uri("sqlite:///mlflow.db")` keeps everything
in one local database file (and model files in `mlruns/`), and `mlflow ui` shows it in a browser. A plain
JSON-lines file with one line per run is a fine start for a small project; a tracker adds search, comparison
and a registry. Teams point the same code at a shared tracking server.

## Choose, register, load

`mlflow.search_runs` returns runs as a pandas DataFrame you can sort and filter. Decide the selection metric
before you look at the results, and compare only runs on the same data and split. `register_model` turns
the chosen run's model into version 1, 2, 3 and so on of a named model, and `models:/name/version` loads
exactly that version anywhere.

## Aliases for deployment and rollback

An alias such as `champion` is a movable label on one version. Serving code loads
`models:/name@champion`, so promoting a new model or rolling back to an old one is a single alias change,
recorded in the registry. Model files can contain code, so load only models from your own registry, and keep
the data hash and library versions with every version, as in the previous lesson.
