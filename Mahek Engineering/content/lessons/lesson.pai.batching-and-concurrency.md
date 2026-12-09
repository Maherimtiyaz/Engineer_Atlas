---
id: lesson.pai.batching-and-concurrency
title: Batching, async and concurrency limits for model serving
type: text
track: ai-engineering
topics: [Model serving, Cost and latency]
est_min: 50
objectives:
  - Measure why one batched call to a model is far faster than many single-row calls.
  - Accept a batch endpoint with a size limit, so one request cannot ask for unlimited work.
  - Keep blocking inference off the event loop with `run_in_threadpool` in an `async def` endpoint.
  - Cap how many inferences run at once with an `asyncio.Semaphore`, and answer 503 with `Retry-After` when the service is full.
prerequisites: [lesson.pai.serve-model-fastapi, lesson.python.async.running-tasks-concurrently]
real_world: >
  A model server has a fixed amount of CPU, GPU and memory. When traffic spikes, a server with no limits
  accepts every request, runs them all at once, slows down for everyone and can run out of memory. Production
  model servers batch work to use the hardware well, cap how much runs at the same time, and turn extra
  requests away quickly so clients can retry, instead of letting every request time out.
visual: |
  6 requests arrive at once           slots = Semaphore(2), wait at most 0.5 s
  ─────────────────────────           ───────────────────────────────────────
  r1 ─► slot 1 ── model 0.3 s ──► 200
  r2 ─► slot 2 ── model 0.3 s ──► 200
  r3 ─► wait ───────► slot 1 (at 0.3 s) ── model 0.3 s ──► 200
  r4 ─► wait ───────► slot 2 (at 0.3 s) ── model 0.3 s ──► 200
  r5 ─► wait ─────────────── 0.5 s, no slot ──► 503 Retry-After: 1
  r6 ─► wait ─────────────── 0.5 s, no slot ──► 503 Retry-After: 1
visual_alt: >
  Six requests arrive together at a server with two slots and a half-second wait limit. Requests 1 and 2 get
  a slot at once and finish after 0.3 seconds. Requests 3 and 4 wait until those slots free up at 0.3 seconds,
  then run. Requests 5 and 6 still have no slot after 0.5 seconds and get 503 with a Retry-After header.
visual_caption: A concurrency limit keeps the model at a safe load and tells extra clients to come back soon.
references:
  - {resource: python-asyncio-docs, role: primary, note: "Read the synchronization primitives page for Semaphore, and the coroutines and tasks page for wait_for and timeouts."}
  - {resource: fastapi-tutorial, role: secondary, note: "Read the page on concurrency and async / await to see when FastAPI runs a path function in a thread."}
walkthrough: |
  # pip install fastapi uvicorn scikit-learn joblib httpx numpy
  # Uses model.joblib from train.py in the previous lesson.

  # batch_speed.py    one call for 1,000 rows versus 1,000 calls of one row
  import time

  import joblib
  import numpy as np

  model = joblib.load("model.joblib")["model"]
  rows = np.random.default_rng(0).uniform(0.5, 7.0, size=(1000, 4))

  t0 = time.perf_counter()
  one_by_one = [model.predict(r.reshape(1, -1))[0] for r in rows]
  t1 = time.perf_counter()
  batched = model.predict(rows)
  t2 = time.perf_counter()
  print(f"one at a time: {(t1 - t0) * 1000:.0f} ms   batched: {(t2 - t1) * 1000:.1f} ms")
  print("same answers:", list(batched) == one_by_one)

  # $ python batch_speed.py          (two runs on our machine; your numbers will differ)
  # one at a time: 135 ms   batched: 0.3 ms
  # same answers: True


  # serve_batch.py    run with: uvicorn serve_batch:app --port 8000
  import asyncio
  import time
  from contextlib import asynccontextmanager
  from typing import Annotated

  import joblib
  from fastapi import FastAPI, HTTPException
  from pydantic import BaseModel, Field
  from starlette.concurrency import run_in_threadpool

  MAX_IN_FLIGHT = 2                  # at most 2 batches run the model at the same time
  QUEUE_WAIT_S = 0.5                 # a request waits this long for a free slot, then gets 503
  state: dict = {}
  slots = asyncio.Semaphore(MAX_IN_FLIGHT)


  @asynccontextmanager
  async def lifespan(app: FastAPI):
      state.update(joblib.load("model.joblib"))      # a file our own train.py wrote
      yield
      state.clear()


  app = FastAPI(lifespan=lifespan)

  Row = Annotated[list[float], Field(min_length=4, max_length=4)]


  class Batch(BaseModel):
      rows: list[Row] = Field(min_length=1, max_length=256)   # cap the work one request can ask for


  def predict_rows(rows: list[list[float]]) -> list[str]:
      time.sleep(0.3)                # SIMULATED: pretend the model is large and takes 0.3 s per call
      return [state["classes"][i] for i in state["model"].predict(rows)]


  @app.post("/predict/batch")
  async def predict_batch(batch: Batch):
      try:
          await asyncio.wait_for(slots.acquire(), timeout=QUEUE_WAIT_S)
      except TimeoutError:
          raise HTTPException(503, "busy, try again shortly", headers={"Retry-After": "1"})
      try:
          labels = await run_in_threadpool(predict_rows, batch.rows)   # the event loop stays free
      finally:
          slots.release()
      return {"labels": labels}


  # load.py    send 6 requests at once while the server runs
  import asyncio
  import time

  import httpx

  ROW = [5.1, 3.5, 1.4, 0.2]


  async def one(client: httpx.AsyncClient, i: int) -> str:
      t0 = time.perf_counter()
      r = await client.post("/predict/batch", json={"rows": [ROW] * 100})
      return f"request {i}: {r.status_code} after {time.perf_counter() - t0:.2f}s"


  async def main() -> None:
      async with httpx.AsyncClient(base_url="http://127.0.0.1:8000") as client:
          for line in await asyncio.gather(*(one(client, i) for i in range(6))):
              print(line)
          too_big = await client.post("/predict/batch", json={"rows": [ROW] * 300})
          print("300 rows:", too_big.status_code)


  asyncio.run(main())

  # $ python load.py                 (one run on our machine, with the server running)
  # request 0: 200 after 0.71s
  # request 1: 200 after 0.34s
  # request 2: 200 after 0.34s
  # request 3: 503 after 0.53s
  # request 4: 503 after 0.53s
  # request 5: 200 after 0.64s
  # 300 rows: 422
  # Every run gave four 200s and two 503s; which requests got which changed from run to run.
guided_exercise: >
  Run `python batch_speed.py` twice and note both times: on our machine the loop took 117 to 135 ms and the
  batched call well under 1 ms, with identical answers. Then start `uvicorn serve_batch:app --port 8000` in
  one terminal and run `python load.py` in another, a few times. Count the 200s and 503s. Change
  `MAX_IN_FLIGHT` to 6, restart the server and run the load again: every request now succeeds, but in a real
  server with a large model all six would share the CPU or GPU at once. Change it back to 2 and set
  `QUEUE_WAIT_S = 0.1`: now only two of the six succeed, because nobody else can wait the 0.3 s it takes a
  slot to free up.
independent_exercise: >
  Add a counter of rejected requests and a `GET /stats` endpoint that returns `{"in_flight": ...,
  "rejected": ...}` (the semaphore does not expose its count, so keep your own integer and change it only
  inside the endpoint, which runs on the single event loop). Then write a client that retries a 503 once
  after waiting the number of seconds in `Retry-After`, and show that all six requests eventually succeed.
quiz:
  - id: q.paiserve.5
    stem: Why is `model.predict(rows)` on 1,000 rows much faster than 1,000 calls of `model.predict(row)`?
    options: ["The batched call skips some rows", "Each call has fixed overhead (input checks, Python calls), and the batch pays it once while the maths runs as one vectorised operation", "Batched calls use a smaller model", "The loop runs on a different CPU"]
    answer: 1
    explanation: Per-call overhead dominates tiny inputs. Batching amortises it, which is why model servers group requests.
  - id: q.paiserve.6
    stem: An `async def` endpoint calls a slow, blocking `model.predict` directly. What goes wrong?
    options: ["Nothing; async makes it fast", "The event loop is blocked for the whole call, so no other request on that worker is handled until it ends", "The prediction is wrong", "FastAPI moves it to a thread automatically"]
    answer: 1
    explanation: Blocking code inside `async def` freezes the loop. Use a plain `def` endpoint, or `await run_in_threadpool(...)`.
  - id: q.paiserve.7
    stem: What should a full model server return to a request it cannot start within its wait limit?
    options: ["200 with an empty answer", "503 Service Unavailable with a Retry-After header, quickly", "Keep the request waiting until a slot is free, however long it takes", "400 Bad Request"]
    answer: 1
    explanation: Failing fast with 503 and Retry-After lets clients back off and retry, instead of every request timing out together.
  - id: q.paiserve.8
    stem: Why does the batch input have `max_length=256`?
    options: ["Pydantic needs a maximum", "So one request cannot ask for unlimited work and memory and starve everyone else", "Models only accept 256 rows", "To make the JSON smaller"]
    answer: 1
    explanation: Limits on input size are part of protecting a shared service, just like the concurrency limit.
assignment: >
  Add a batch endpoint with a size limit and a concurrency limit to your model service from the previous
  lesson. Measure it with a load script at 1, 4 and 16 concurrent clients, and write down for each the number
  of 200s, the number of 503s and the slowest successful response.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Batch the work

Every call to a model has fixed overhead: checking the input, converting it to arrays, crossing from Python
into compiled code. With one row per call, that overhead is almost all of the time; with a batch it is paid
once. GPUs make the difference even larger. Offer a batch endpoint for clients that have many rows, and put a
maximum size on it so a single request cannot take over the server.

## Keep the event loop free

FastAPI runs `async def` endpoints on one event loop. Blocking code inside them, such as a long
`model.predict`, stops every other request on that worker. Either write the endpoint as a plain `def`, which
FastAPI runs in a thread pool, or keep `async def` and call `await run_in_threadpool(fn, ...)` for the
blocking part. The second form lets the endpoint also await async things, such as the semaphore below.

## Limit concurrency and shed load

`asyncio.Semaphore(n)` lets at most n holders in at once. Waiting for it with `asyncio.wait_for(...,
timeout=...)` gives each request a short queue, and a request that still has no slot gets 503 with a
`Retry-After` header. Choose n from measurement: enough to keep the hardware busy, few enough that each
inference stays fast and memory stays bounded. In the walkthrough the 0.3 s model time is simulated with
`time.sleep` so the effect is visible; a real model is slower or faster, and you should measure yours.
