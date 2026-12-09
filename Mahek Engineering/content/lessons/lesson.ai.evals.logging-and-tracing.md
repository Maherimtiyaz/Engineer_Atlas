---
id: lesson.ai.evals.logging-and-tracing
title: Logging and tracing LLM calls
type: text
track: ai-engineering
topics: [Observability]
est_min: 45
objectives:
  - Wrap every model call so it logs one JSON line with feature, model, latency, tokens, cost and stop reason.
  - Give each user request a trace id and time each step of it as a span.
  - Decide what not to log (full prompts with personal data) and log a hash and size instead.
prerequisites: [lesson.ai.llm-apis.errors-retries-streaming]
real_world: >
  Once an AI feature has users, the questions change from "does it work?" to "why was this answer slow?",
  "which feature is spending the budget?" and "what did the model see when it said that?". Those questions
  can only be answered from data recorded at the time. Hosted tracing tools exist, but they all record the
  same few fields this lesson logs by hand.
visual: |
  request  trace_id=84838383
  ├─ span retrieve                 0.0 ms   ok
  └─ span generate                13.5 ms   ok
       └─ llm_call  feature=qa  model=claude-haiku-5-5  13.4 ms
                    input_tokens=1200  output_tokens=300  cost_usd=0.00027  stop_reason=end_turn

  grep 84838383 app.log   ──►  every line of that one request, in order
visual_alt: >
  One request has trace id 84838383. Under it are two spans: retrieve, taking 0.0 milliseconds, and
  generate, taking 13.5 milliseconds. Inside generate is one llm_call record with feature qa, the model
  name, 13.4 milliseconds, 1200 input tokens, 300 output tokens, a cost of 0.00027 dollars and stop reason
  end_turn. Searching the log for the trace id returns every line of that request in order.
visual_caption: A trace id ties the steps of one request together; the llm_call line says what the model cost.
references:
  - {resource: langchain-docs, role: primary, note: "The LangSmith observability pages show what a hosted tracing tool records for each model call and step."}
  - {resource: prometheus-overview, role: secondary, note: "For turning the same numbers into dashboards and alerts (requests, latency, cost per minute)."}
walkthrough: |
  # observed.py    pip install anthropic
  import hashlib
  import json
  import logging
  import time
  import uuid
  from contextlib import contextmanager

  import anthropic

  PRICE_PER_MTOK = {"claude-haiku-5-5": (0.10, 0.50)}   # USD (input, output); check the current price list

  log = logging.getLogger("llm")


  def emit(event: str, **fields) -> None:
      log.info(json.dumps({"event": event, **fields}))     # one JSON object per line


  @contextmanager
  def span(trace_id: str, name: str):
      """Time one step of a request and log it under the request's trace id."""
      start = time.perf_counter()
      status = "ok"
      try:
          yield
      except Exception:
          status = "error"
          raise
      finally:
          emit("span", trace_id=trace_id, name=name, status=status,
               ms=round((time.perf_counter() - start) * 1000, 1))


  def observed_create(client: anthropic.Anthropic, trace_id: str, feature: str, **kwargs):
      """client.messages.create plus one log line with latency, tokens and cost."""
      prompt = json.dumps(kwargs.get("messages"), default=str)
      fields = {"trace_id": trace_id, "feature": feature, "model": kwargs["model"],
                "prompt_sha": hashlib.sha256(prompt.encode()).hexdigest()[:12],   # not the text itself
                "prompt_chars": len(prompt)}
      start = time.perf_counter()
      try:
          reply = client.messages.create(**kwargs)
      except anthropic.APIError as e:
          emit("llm_call", **fields, ms=round((time.perf_counter() - start) * 1000, 1),
               error=type(e).__name__)
          raise
      price_in, price_out = PRICE_PER_MTOK[reply.model]
      u = reply.usage
      emit("llm_call", **fields, ms=round((time.perf_counter() - start) * 1000, 1),
           stop_reason=reply.stop_reason, input_tokens=u.input_tokens, output_tokens=u.output_tokens,
           cost_usd=round((u.input_tokens * price_in + u.output_tokens * price_out) / 1_000_000, 8))
      return reply


  def answer_question(client: anthropic.Anthropic, question: str) -> str:
      trace_id = uuid.uuid4().hex[:8]                      # one id for everything this request does
      with span(trace_id, "retrieve"):
          context = "TCP opens a connection with a three-way handshake."   # your RAG step goes here
      with span(trace_id, "generate"):
          reply = observed_create(client, trace_id, "qa", model="claude-haiku-5-5", max_tokens=300,
                                  messages=[{"role": "user", "content": f"{context}\n\nQ: {question}"}])
      return "".join(b.text for b in reply.content if b.type == "text")


  # try_observed.py    python try_observed.py    (offline: a fake transport plays the API)
  import logging

  import anthropic
  import httpx2

  from observed import answer_question

  logging.basicConfig(level=logging.WARNING, format="%(message)s")
  logging.getLogger("llm").setLevel(logging.INFO)          # our lines only, not the HTTP library's

  REPLY = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
           "stop_reason": "end_turn", "stop_sequence": None,
           "usage": {"input_tokens": 1200, "output_tokens": 300},
           "content": [{"type": "text", "text": "With SYN, SYN-ACK and ACK."}]}


  def handler(request: httpx2.Request) -> httpx2.Response:
      if b"FAIL" in request.content:
          return httpx2.Response(529, json={"type": "error", "error": {"type": "overloaded_error", "message": "x"}})
      return httpx2.Response(200, json=REPLY)


  client = anthropic.Anthropic(api_key="test", max_retries=0,
                               http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))
  print(answer_question(client, "How does TCP start a connection?"))
  try:
      answer_question(client, "FAIL please")
  except anthropic.APIStatusError as e:
      print("caught", e.status_code)

  # $ python try_observed.py      (trace ids and ms differ on every run)
  # {"event": "span", "trace_id": "84838383", "name": "retrieve", "status": "ok", "ms": 0.0}
  # {"event": "llm_call", "trace_id": "84838383", "feature": "qa", "model": "claude-haiku-5-5", "prompt_sha": "cf51c9231643", "prompt_chars": 122, "ms": 13.4, "stop_reason": "end_turn", "input_tokens": 1200, "output_tokens": 300, "cost_usd": 0.00027}
  # {"event": "span", "trace_id": "84838383", "name": "generate", "status": "ok", "ms": 13.5}
  # With SYN, SYN-ACK and ACK.
  # {"event": "span", "trace_id": "5b684dc2", "name": "retrieve", "status": "ok", "ms": 0.0}
  # {"event": "llm_call", "trace_id": "5b684dc2", "feature": "qa", "model": "claude-haiku-5-5", "prompt_sha": "58c5d62ba388", "prompt_chars": 101, "ms": 24.6, "error": "OverloadedError"}
  # {"event": "span", "trace_id": "5b684dc2", "name": "generate", "status": "error", "ms": 24.8}
  # caught 529
guided_exercise: >
  Run `python try_observed.py` (no key needed) and check the cost by hand: (1200 x 0.10 + 300 x 0.50) /
  1,000,000 = 0.00027 dollars. Pick one trace id and find all three of its lines. Then change
  `max_retries=0` to `max_retries=2` and run again: the failing request still produces one `llm_call` line,
  but its `ms` grows to more than a second, because the SDK waited and retried inside that one call. That is
  why latency is measured around the SDK call and not per HTTP request. Finally add a `user_id` field to
  `observed_create` and think about whether your logs may store it.
independent_exercise: >
  Send the log lines to a file (`logging.basicConfig(filename="llm.log", ...)`), generate 20 fake calls
  with different features and token counts, and write `report.py` that reads the file and prints, per
  feature, the number of calls, the error rate, the median and slowest latency, and the total cost.
quiz:
  - id: q.aieval.5
    stem: Why log one JSON object per line instead of free-text messages?
    options: ["JSON is shorter", "Log tools and scripts can filter and add up fields such as feature, latency and cost", "Python's logging module requires JSON", "It hides personal data"]
    answer: 1
    explanation: Structured fields turn logs into data you can query, for example total cost per feature per day.
  - id: q.aieval.6
    stem: What is a trace id for?
    options: ["It identifies the model version", "It encrypts the prompt", "It counts tokens", "It ties together every log line and span from one user request, so you can follow that request step by step"]
    answer: 3
    explanation: One id per request, attached to every line, lets you reconstruct what happened in a slow or wrong answer.
  - id: q.aieval.7
    stem: The prompts contain users' personal messages. What is a sensible default?
    options: ["Log a hash and the size of the prompt, plus tokens, latency and cost; store full text only where policy allows and with access control", "Log the full prompt and reply on every call", "Log nothing at all", "Log only the system prompt"]
    answer: 0
    explanation: The hash still lets you spot identical prompts and the numbers answer most questions, without copying personal data into every log.
  - id: q.aieval.8
    stem: Where should cost come from?
    options: ["The number of characters in the reply", "The latency", "usage.input_tokens and usage.output_tokens from the reply, times the model's prices", "A guess per feature"]
    answer: 2
    explanation: The API reports the tokens you pay for. Keep prices in one table so they are easy to update.
assignment: >
  Add `observed_create` and spans to the AI feature you built earlier, so every request logs a trace id,
  one line per model call and one per step, and write a short script that answers "what did each feature
  cost yesterday?" from the log file.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What to record per call

For every model call record which feature made it, the model, the latency, `stop_reason`, input and output
tokens, the cost worked out from the tokens, and the error type if it failed. Write one JSON object per
line with the standard `logging` module, so that any log tool, or a ten-line script, can filter and sum
them. Measure latency around the SDK call, which includes its retries, because that is what the user
waits for.

## Traces and spans

A request often makes several steps: retrieve documents, call the model, call a tool, call the model
again. Create a trace id when the request arrives and pass it to every step. A **span** is one timed step
with a name, a status and a duration. Lines that share a trace id show where the time went and which step
failed. OpenTelemetry is the common standard for spans; hosted tools such as LangSmith or Langfuse collect
the same data with a dashboard on top.

## What not to log

Prompts and replies often contain personal data and secrets that users pasted in. Do not put them in
ordinary logs by default. Log a hash and a size, which are enough to spot repeats and outliers, and store
full text only for a sample, for a short time, with access control, and only where your privacy policy
allows it. Never log API keys, which also means never logging raw request headers.
