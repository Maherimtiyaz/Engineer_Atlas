---
id: lesson.pai.serve-model-fastapi
title: Serve a trained model behind FastAPI
type: text
track: ai-engineering
topics: [Model serving]
est_min: 50
objectives:
  - Load a saved model once at startup with a FastAPI lifespan, not once per request.
  - Validate prediction input with a Pydantic model that has ranges and refuses unknown fields.
  - Return the prediction with the model version, and report readiness only when the model is loaded.
  - Test the service with TestClient so the lifespan runs exactly as it does in production.
prerequisites: [lesson.backend.fastapi.dependencies-and-testing]
real_world: >
  Most trained models reach users through an HTTP service: the training code saves a file, and a small API
  loads it and answers prediction requests. Loading a model can take seconds and a lot of memory, so doing it
  per request makes a service slow and fragile. Bad input is the other everyday failure: a model happily
  returns an answer for a negative petal length or a misspelt field, and nobody notices until the numbers are
  wrong.
visual: |
  startup (once)                        every request
  ──────────────                        ─────────────────────────────────────────────
  lifespan:                             POST /predict {"sepal_length": 5.1, ...}
    joblib.load("model.joblib")                │
    state = {model, classes, version}          ▼
          │                             Pydantic Flower: ranges, no unknown fields
          ▼                                    │ invalid ──► 422 with the reason
  GET /ready ── 200 once loaded                ▼ valid
             └─ 503 before that         state["model"].predict_proba(row)
                                               │
                                               ▼
                                        {"label": "setosa", "probability": 0.982,
                                         "model_version": "iris-2026-12-01"}
visual_alt: >
  On the left, startup runs once: the lifespan loads model.joblib into a shared state holding the model, the
  class names and a version. GET /ready returns 200 once the model is loaded and 503 before that. On the
  right, every POST /predict request is first checked by the Pydantic Flower model; invalid input returns 422
  with the reason, valid input goes to the loaded model, and the response holds the label, its probability
  and the model version.
visual_caption: Load once, validate every request, and say which model answered.
references:
  - {resource: fastapi-tutorial, role: primary, note: "Read the request body and field validation pages, then the Advanced User Guide page on lifespan events."}
  - {resource: yt-campusx-fastapi-ml, role: secondary, note: "A playlist that builds FastAPI services around machine learning models, step by step."}
walkthrough: |
  # pip install fastapi scikit-learn joblib pytest httpx2

  # train.py    run once: python train.py
  import joblib
  from sklearn.datasets import load_iris
  from sklearn.linear_model import LogisticRegression

  iris = load_iris()
  model = LogisticRegression(max_iter=1000).fit(iris.data, iris.target)
  joblib.dump({"model": model, "classes": list(iris.target_names), "version": "iris-2026-12-01"},
              "model.joblib")
  print("saved model.joblib")


  # app.py    run with: uvicorn app:app
  import time
  from contextlib import asynccontextmanager

  import joblib
  from fastapi import FastAPI, HTTPException
  from pydantic import BaseModel, ConfigDict, Field

  state: dict = {}                                   # filled once at startup, read by every request


  @asynccontextmanager
  async def lifespan(app: FastAPI):
      t0 = time.perf_counter()
      # joblib files are pickles, which can run code when loaded: only load files your own training made.
      bundle = joblib.load("model.joblib")           # slow work happens once, before the first request
      state.update(bundle)
      print(f"loaded {bundle['version']} in {time.perf_counter() - t0:.3f}s")
      yield                                          # the app serves requests here
      state.clear()                                  # shutdown: release the model


  app = FastAPI(lifespan=lifespan)


  class Flower(BaseModel):
      model_config = ConfigDict(extra="forbid")      # unknown fields are a 422, not silently ignored
      sepal_length: float = Field(gt=0, le=20)       # cm; outside this range is a typo, not a flower
      sepal_width: float = Field(gt=0, le=20)
      petal_length: float = Field(gt=0, le=20)
      petal_width: float = Field(gt=0, le=20)


  class Prediction(BaseModel):
      label: str
      probability: float
      model_version: str


  @app.post("/predict", response_model=Prediction)
  def predict(flower: Flower) -> Prediction:         # plain def: FastAPI runs it in a worker thread
      if "model" not in state:
          raise HTTPException(503, "model not loaded")
      row = [[flower.sepal_length, flower.sepal_width, flower.petal_length, flower.petal_width]]
      probs = state["model"].predict_proba(row)[0]
      best = int(probs.argmax())
      return Prediction(label=state["classes"][best], probability=round(float(probs[best]), 3),
                        model_version=state["version"])


  @app.get("/health")
  def health():                                      # liveness: the process answers
      return {"status": "ok"}


  @app.get("/ready")
  def ready():                                       # readiness: the model is loaded and can serve
      if "model" not in state:
          raise HTTPException(503, "model not loaded")
      return {"status": "ready", "model_version": state["version"]}


  # test_app.py    run with: pytest -q -s
  from fastapi.testclient import TestClient

  from app import app

  GOOD = {"sepal_length": 5.1, "sepal_width": 3.5, "petal_length": 1.4, "petal_width": 0.2}


  def test_predict_and_validation():
      with TestClient(app) as client:                # `with` runs the lifespan: the model loads once
          r = client.post("/predict", json=GOOD)
          print(r.status_code, r.json())
          bad = client.post("/predict", json={**GOOD, "petal_width": -1})
          print(bad.status_code, bad.json()["detail"][0]["msg"])
          extra = client.post("/predict", json={**GOOD, "colour": "blue"})
          print(extra.status_code, extra.json()["detail"][0]["type"])
          print(client.get("/ready").json())
          assert r.status_code == 200 and bad.status_code == 422 and extra.status_code == 422

  # $ python train.py && pytest -q -s
  # saved model.joblib
  # loaded iris-2026-12-01 in 1.032s     (our machine; most of it is importing scikit-learn)
  # 200 {'label': 'setosa', 'probability': 0.982, 'model_version': 'iris-2026-12-01'}
  # 422 Input should be greater than 0
  # 422 extra_forbidden
  # {'status': 'ready', 'model_version': 'iris-2026-12-01'}
  # 1 passed
guided_exercise: >
  Put the three files in one folder, install the packages, run `python train.py` and then `pytest -q -s`.
  Check that "loaded ..." is printed once, before the first response. Now remove `with` from the test (write
  `client = TestClient(app)` and dedent the body): the lifespan no longer runs, so `/predict` returns 503
  "model not loaded" and the test fails. That is exactly what a container that has not finished starting
  would answer, and why load balancers wait for `/ready`. Put the `with` back. Finally remove
  `extra="forbid"` and send `{"colour": "blue"}` again: it is now accepted and silently ignored.
independent_exercise: >
  Add `POST /explain` that returns the probability of every class as a dictionary, such as
  `{"setosa": 0.98, "versicolor": 0.02, "virginica": 0.0}`, reusing the same `Flower` input. Then make the
  model path come from an environment variable `MODEL_PATH` (default `model.joblib`) and write a test showing
  that a missing file makes startup fail loudly instead of serving 503 forever.
quiz:
  - id: q.paiserve.1
    stem: Why load the model in the lifespan instead of inside the `/predict` function?
    options: ["The lifespan makes predictions more accurate", "Loading is slow and uses memory, so doing it once at startup keeps every request fast and shares one copy", "FastAPI cannot read files inside an endpoint", "It makes the model smaller"]
    answer: 1
    explanation: Per-request loading repeats seconds of work and can run out of memory under load. Load once, then reuse.
  - id: q.paiserve.2
    stem: "A client sends `{\"sepal_length\": 5.1, ..., \"petal_widht\": 0.2}` with a misspelt field. With `extra=\"forbid\"`, what happens?"
    options: ["The model guesses the missing value", "422: the unknown field is refused and the missing `petal_width` is reported", "200 with a prediction", "500 Internal Server Error"]
    answer: 1
    explanation: Refusing unknown fields turns silent typos into clear errors the client can fix.
  - id: q.paiserve.3
    stem: What is the difference between `/health` and `/ready` in this service?
    options: ["They are the same", "`/health` says the process answers; `/ready` says the model is loaded and requests can be served", "`/ready` restarts the model", "`/health` checks the model accuracy"]
    answer: 1
    explanation: A platform restarts a container that fails liveness, and only sends traffic to one that passes readiness.
  - id: q.paiserve.4
    stem: Why return `model_version` in every prediction?
    options: ["Clients need it to call the model", "So any answer can be traced to the exact model that produced it when a bug or complaint comes in", "It makes the response valid JSON", "FastAPI requires it"]
    answer: 1
    explanation: Once several model versions have been deployed, an answer without a version cannot be investigated.
assignment: >
  Train a model on a small tabular dataset of your choice, save it with a version string, and serve it with
  `/predict`, `/health` and `/ready`. Give the input model realistic ranges for every field, and write tests
  for one valid request, one out-of-range value, one unknown field and the readiness response.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Load once, at startup

A FastAPI `lifespan` is an async context manager: the code before `yield` runs once when the server starts,
and the code after it runs once when the server stops. Put the model load there and keep the result in a
shared place (a module-level dict, or `app.state`). Every request then reuses the same loaded model. Ship the
model file with a version string so the service can report which model it is running. A joblib or pickle
file can run code when it is loaded, so load only model files your own pipeline produced, never one a user
uploaded.

## Validate input before the model sees it

A model does not know that a petal cannot be negative; it will return a confident answer for nonsense. A
Pydantic model with `Field(gt=0, le=20)` ranges and `extra="forbid"` refuses bad input with a 422 that names
the field and the problem. Keep the ranges wide enough for real data and narrow enough to catch typos and
unit mistakes, such as millimetres sent where centimetres are expected.

## Liveness, readiness and tests

`/health` answers as soon as the process runs; `/ready` answers 200 only once the model is loaded, so a
platform sends traffic to a new container only when it can serve. Inference with scikit-learn is ordinary
blocking code, so write the endpoint as a plain `def`: FastAPI runs it in a worker thread and the event loop
stays free. In tests, `with TestClient(app) as client:` runs the lifespan, so the tests load the model the
same way production does.
