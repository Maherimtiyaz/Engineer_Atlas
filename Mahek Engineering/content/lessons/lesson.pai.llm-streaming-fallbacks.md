---
id: lesson.pai.llm-streaming-fallbacks
title: "Serving an LLM feature: streaming, timeouts and fallbacks"
type: text
track: ai-engineering
topics: [Model serving, Model APIs]
est_min: 55
objectives:
  - Stream a model's answer to the browser as server-sent events with FastAPI's `StreamingResponse`.
  - Give the first piece of an answer a deadline, and the whole answer a hard time limit.
  - Fall back to another model on 429, 5xx, timeouts and network errors, but not on errors in your own request.
  - Choose the model before the status code is sent, and report a failure after that inside the stream.
  - Test every path offline with `httpx2.MockTransport` acting as a fake model gateway.
prerequisites: [lesson.ai.llm-apis.errors-retries-streaming, lesson.pai.batching-and-concurrency]
real_world: >
  Language models are slow compared with ordinary APIs, and providers have bad minutes: rate limits,
  overloads and slow first tokens. Users of a chat or summary feature notice a blank screen after a couple of
  seconds. Production LLM features stream text as it arrives, give each model a short deadline to start, and
  switch to a second model when the first one cannot answer, so most users never see the provider's bad
  minute.
visual: |
  POST /summarise
       │
       ▼
  start(): try MODELS in order, each must send its first piece within 2 s
       │  large-model ── 529 / 429 / 5xx / timeout / network error ──► try the next model
       │  small-model ── first piece "Tea " in time ──► chosen
       │  every model failed ──► 503 (no stream starts)
       ▼
  200, X-Model: small-model, text/event-stream      <- status is now fixed
       │  event: message  data: "Tea "
       │  event: message  data: "is "
       │  event: message  data: "a drink."
       ▼
  event: done            or, if the model stalls past 20 s in total:  event: error
visual_alt: >
  A POST to /summarise calls start, which tries each model in order and requires its first piece within two
  seconds. A 529, 429, other 5xx, timeout or network error moves on to the next model; when every model fails
  the endpoint returns 503 and no stream starts. Once a model sends its first piece in time, the response
  starts with status 200, an X-Model header and the event-stream content type, and each piece is sent as a
  message event. The stream ends with a done event, or with an error event if the model stalls past the
  twenty-second total limit.
visual_caption: Decide the model and the status code first; after that, failures travel inside the stream.
references:
  - {resource: python-asyncio-docs, role: primary, note: "Read the coroutines and tasks page, in particular the part on timeouts (asyncio.timeout and wait_for)."}
  - {resource: fastapi-tutorial, role: secondary, note: "The Advanced User Guide page on custom responses covers StreamingResponse."}
walkthrough: |
  # pip install fastapi httpx2 pytest
  # A stand-in model gateway is used: one JSON line {"text": ...} per piece. Real providers stream
  # server-sent events with their own event types, which their SDKs parse for you; the structure of
  # this code (deadline, fallback, stream) stays the same.

  # llm_feature.py
  import asyncio
  import json
  import time
  from collections.abc import AsyncIterator
  from contextlib import asynccontextmanager

  import httpx2
  from fastapi import FastAPI, HTTPException
  from fastapi.responses import StreamingResponse
  from pydantic import BaseModel, Field

  MODELS = ["large-model", "small-model"]   # tried in this order
  FIRST_PIECE_TIMEOUT_S = 2.0               # no first words within 2 s: try the next model
  TOTAL_TIMEOUT_S = 20.0                    # hard limit for the whole answer


  class ModelUnavailable(Exception):
      """A failure that another model might not have: 429, 5xx, timeout, network."""


  async def pieces(http: httpx2.AsyncClient, model: str, prompt: str) -> AsyncIterator[str]:
      """Stream text from the model gateway, which sends one JSON line per piece."""
      try:
          async with http.stream("POST", "/v1/generate", json={"model": model, "prompt": prompt}) as resp:
              if resp.status_code == 429 or resp.status_code >= 500:
                  raise ModelUnavailable(f"{model}: HTTP {resp.status_code}")
              resp.raise_for_status()           # other 4xx: our request is wrong; do not fall back
              async for line in resp.aiter_lines():
                  if line:
                      yield json.loads(line)["text"]
      except httpx2.TransportError as e:
          raise ModelUnavailable(f"{model}: {type(e).__name__}") from e


  async def start(http: httpx2.AsyncClient, prompt: str) -> tuple[str, str, AsyncIterator[str]]:
      """Try each model in order until one sends its first piece in time."""
      for model in MODELS:
          stream = pieces(http, model, prompt)
          try:
              async with asyncio.timeout(FIRST_PIECE_TIMEOUT_S):
                  first = await anext(stream)
              return model, first, stream
          except (ModelUnavailable, TimeoutError) as e:
              await stream.aclose()
              print(f"fallback: {model} failed: {e!r}")
      raise ModelUnavailable("every model failed")


  def sse(data: str, event: str = "message") -> str:
      return f"event: {event}\ndata: {json.dumps(data)}\n\n"   # one server-sent event


  class Ask(BaseModel):
      text: str = Field(min_length=1, max_length=4000)


  def create_app(http: httpx2.AsyncClient) -> FastAPI:
      @asynccontextmanager
      async def lifespan(app: FastAPI):
          yield
          await http.aclose()                   # one shared client, closed at shutdown

      app = FastAPI(lifespan=lifespan)

      @app.post("/summarise")
      async def summarise(ask: Ask):
          try:                                  # choose the model BEFORE the 200 status is sent
              model, first, rest = await start(http, f"Summarise:\n{ask.text}")
          except ModelUnavailable:
              raise HTTPException(503, "the assistant is unavailable, try again shortly")

          async def events():
              deadline = time.monotonic() + TOTAL_TIMEOUT_S
              yield sse(first)
              try:
                  while True:
                      async with asyncio.timeout(max(0.0, deadline - time.monotonic())):
                          piece = await anext(rest)
                      yield sse(piece)
              except StopAsyncIteration:
                  yield sse("", event="done")
              except (ModelUnavailable, TimeoutError):  # too late to change the status code
                  yield sse("the answer was cut off", event="error")
              finally:
                  await rest.aclose()

          return StreamingResponse(events(), media_type="text/event-stream",
                                   headers={"X-Model": model})

      return app


  # Production: app = create_app(httpx2.AsyncClient(base_url=GATEWAY_URL, timeout=30.0))


  # test_llm_feature.py    run with: pytest -q -s   (no API key, no network)
  import asyncio
  import json

  import httpx2
  from fastapi.testclient import TestClient

  import llm_feature
  from llm_feature import create_app


  def lines(*texts: str) -> bytes:
      return b"".join(json.dumps({"text": t}).encode() + b"\n" for t in texts)


  def client_for(behaviour: dict) -> TestClient:
      async def gateway(request: httpx2.Request) -> httpx2.Response:   # a fake model gateway
          model = json.loads(request.content)["model"]
          return await behaviour[model]()
      http = httpx2.AsyncClient(base_url="http://gateway", transport=httpx2.MockTransport(gateway))
      return TestClient(create_app(http))


  async def works():
      return httpx2.Response(200, content=lines("Tea ", "is ", "a drink."))


  async def overloaded():
      return httpx2.Response(529)


  async def silent():
      await asyncio.sleep(5)                    # longer than FIRST_PIECE_TIMEOUT_S
      return await works()


  def test_primary_answers():
      r = client_for({"large-model": works, "small-model": works}).post("/summarise", json={"text": "tea"})
      print(r.status_code, r.headers["x-model"], repr(r.text[:44]))
      assert r.headers["x-model"] == "large-model" and r.text.count("event: message") == 3


  def test_falls_back_on_overload_and_on_silence():
      for broken in (overloaded, silent):
          r = client_for({"large-model": broken, "small-model": works}).post("/summarise", json={"text": "tea"})
          print(broken.__name__, "->", r.status_code, r.headers["x-model"])
          assert r.status_code == 200 and r.headers["x-model"] == "small-model"


  def test_503_when_every_model_fails():
      r = client_for({"large-model": overloaded, "small-model": overloaded}).post("/summarise", json={"text": "tea"})
      print(r.status_code, r.json())
      assert r.status_code == 503


  def test_cut_off_mid_answer_is_reported_in_the_stream(monkeypatch):
      monkeypatch.setattr(llm_feature, "TOTAL_TIMEOUT_S", 0.5)

      async def stalls():
          async def body():
              yield lines("Tea ")
              await asyncio.sleep(5)            # the model stops sending
              yield lines("never arrives")
          return httpx2.Response(200, content=body())

      r = client_for({"large-model": stalls, "small-model": works}).post("/summarise", json={"text": "tea"})
      print(r.status_code, r.text.splitlines()[-2:])
      assert r.status_code == 200 and "event: error" in r.text

  # $ pytest -q -s                   (no API key, no network)
  # 200 large-model 'event: message\ndata: "Tea "\n\nevent: message\n'
  # .fallback: large-model failed: ModelUnavailable('large-model: HTTP 529')
  # overloaded -> 200 small-model
  # fallback: large-model failed: TimeoutError()
  # silent -> 200 small-model
  # .fallback: large-model failed: ModelUnavailable('large-model: HTTP 529')
  # fallback: small-model failed: ModelUnavailable('small-model: HTTP 529')
  # 503 {'detail': 'the assistant is unavailable, try again shortly'}
  # .200 ['data: "the answer was cut off"', '']
  # .
  # 4 passed in 2.80s                (the silent model costs the 2 s first-piece deadline)
guided_exercise: >
  Save the two files, install the packages and run `pytest -q -s`: four tests pass with no key and no network,
  in about 3 seconds, most of it the silent model's 2-second deadline. Read the printed lines and match each
  to a branch in `start()` or `events()`. Then set `FIRST_PIECE_TIMEOUT_S = 10.0` and run again:
  `test_falls_back_on_overload_and_on_silence` now fails, because the silent large model answers after 5 s,
  which is inside the new deadline, so the user would stare at a blank screen for 5 s instead of getting the
  small model's answer. Put the value back to 2.0.
independent_exercise: >
  Add a test showing that a 400 from the gateway does not fall back: the small model must never be called
  (count the requests per model in the fake gateway) and the endpoint must return 500. Create that test's
  client with `TestClient(app, raise_server_exceptions=False)` so you get the 500 response instead of the
  exception. Then add a third model
  to `MODELS` and a test where the first two fail in different ways (one 429, one silent) and the third
  answers.
quiz:
  - id: q.paiserve.9
    stem: Why does the endpoint wait for the first piece before returning the `StreamingResponse`?
    options: ["StreamingResponse cannot start without data", "Once streaming starts the 200 status is already sent, so the fallback and the 503 decision must happen before it", "To make the answer shorter", "Browsers reject empty streams"]
    answer: 1
    explanation: Headers and status go first. After that, a failure can only be reported inside the stream, as the error event does.
  - id: q.paiserve.10
    stem: The gateway answers the large model's request with 400 because the prompt is too long. What should happen?
    options: ["Fall back to the small model", "Do not fall back; it is our request that is wrong, so fix it (here it becomes a 500 and shows up in error logs)", "Retry the large model 10 times", "Return 200 with an empty answer"]
    answer: 1
    explanation: Fallbacks are for failures another model might not have. A bad request fails everywhere and hides a bug.
  - id: q.paiserve.11
    stem: Why have both a first-piece deadline (2 s) and a total limit (20 s)?
    options: ["They do the same thing", "The first deadline decides quickly whether to switch models; the total limit stops a stream that started but stalls from hanging forever", "The total limit only applies to the fallback model", "Two timeouts make the model faster"]
    answer: 1
    explanation: Users judge the wait until text appears; servers also need every request to end in bounded time.
  - id: q.paiserve.12
    stem: How are the fallback paths tested without a network or an API key?
    options: ["They cannot be tested", "An `httpx2.MockTransport` handler plays the model gateway, returning 529s, slow answers or streamed lines on demand", "By calling the real API with a wrong key", "By mocking `asyncio.sleep`"]
    answer: 1
    explanation: The transport sits under the HTTP client, so the code under test runs unchanged while the test controls every response.
assignment: >
  Put a streaming `/summarise` endpoint in front of a fake gateway with two models. Log which model answered
  and why each fallback happened, return the model in a header, and write tests for: the primary answering,
  fallback on 429, fallback on a slow first piece, 503 when every model fails, and a stream cut off by the
  total limit.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Stream the answer

A model writes its answer a piece at a time. `StreamingResponse` sends each piece to the client as soon as
it arrives, here as server-sent events (`event:` and `data:` lines followed by a blank line), which browsers
can read with `EventSource` or `fetch`. The total work is the same, but the user sees words within a second
or two instead of waiting for the whole answer.

## Deadlines and fallbacks

Give each model a short deadline for its first piece (`asyncio.timeout`) and fall back to the next model in
a list when it fails in a way another model might not: 429, 5xx, a timeout or a network error. Do not fall
back on a 400, a 401 or a 404; those are mistakes in your request or configuration and would fail on every
model. Keep a hard total limit as well, so a stream that stalls halfway still ends. Use the SDK's own retries
from the earlier lesson for brief blips, and the fallback for longer outages.

## Status first, then the stream

HTTP sends the status code before the body. So choose the model, and return 503 if none can answer, before
the first byte of the stream. After that, report problems inside the stream with an `error` event, and end
normal answers with a `done` event so the client knows the text is complete. Return the chosen model in a
header and log every fallback, so you can see how often your primary model fails.
