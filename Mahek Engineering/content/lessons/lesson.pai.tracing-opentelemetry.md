---
id: lesson.pai.tracing-opentelemetry
title: End-to-end tracing for AI requests with OpenTelemetry
type: text
track: ai-engineering
topics: [Observability, Cost and latency, AI evaluations]
est_min: 60
objectives:
  - Instrument an AI request with the OpenTelemetry SDK so every step, including each retry of a model call, is a span in one trace.
  - Put model name, token counts and cost on model-call spans, and roll cost up per request from the spans.
  - Carry the trace across a network call with the W3C traceparent header, and link a later eval result back to the request it graded.
  - Test instrumentation with an in-memory exporter, and choose sampling and attributes knowing what each choice hides or leaks.
prerequisites: [lesson.ai.evals.logging-and-tracing, lesson.pai.cost-latency-metrics, lesson.pai.human-review-feedback]
real_world: >
  A slow or wrong answer from an AI feature usually crosses several services: an API, a retrieval service, a
  model gateway, a provider, and later an eval job or a human reviewer. Hand-rolled trace ids in log lines
  work inside one process but break at every boundary. OpenTelemetry is the vendor-neutral standard that
  most tracing backends accept, so the same instrumentation can feed Jaeger, Grafana Tempo, Honeycomb,
  Datadog or an LLM-specific tool, and an engineer can go from one expensive or badly graded answer to every
  step that produced it.
visual: |
  trace 70cec068 ─────────────────────────────────────────────────────────────
  POST /ask (SERVER)                        app.user_tier=free
  ├─ guardrail.input
  ├─ retrieve                               app.docs_returned=1
  ├─ chat small-model (CLIENT)  ERROR 503   app.attempt=1
  └─ chat small-model (CLIENT)  OK          tokens 1200/80  app.cost_usd=0.00016
          │ traceparent: 00-70cec068…-<this span's id>-03  ──►  model gateway (its spans join this trace)
  trace 495c72d3 (hours later, eval job) ──────────────────────────────────────
  eval.grade  app.eval.score=1.0   Link ──► trace 70cec068 / POST /ask
visual_alt: >
  One trace holds the request span POST /ask with four children: the input guardrail, retrieval, a failed
  model call with status 503, and a successful retry that carries token counts and cost. The successful
  call sends a traceparent header so the model gateway's own spans join the same trace. A separate trace,
  created hours later by an eval job, has an eval.grade span with a score and a link pointing back to the
  request span.
visual_caption: Parent and child spans show one request; links connect work done later to the request it is about.
references:
  - {resource: langchain-docs, role: primary, note: "The LangSmith observability pages show traces of LLM apps with cost and feedback scores attached, the same idea in a hosted tool."}
  - {resource: prometheus-overview, role: secondary, note: "Metrics answer how many and how slow across all requests; read it to see how they complement traces of single requests."}
walkthrough: |
  # pip install opentelemetry-sdk httpx    (opentelemetry-sdk 1.46 and httpx 0.29 here)
  # Runs offline: httpx.MockTransport plays the model gateway. The token counts are made up.

  # traced.py    pip install opentelemetry-sdk httpx    (offline: a fake model gateway answers)
  import httpx
  from opentelemetry import propagate, trace
  from opentelemetry.sdk.resources import Resource
  from opentelemetry.sdk.trace import TracerProvider
  from opentelemetry.sdk.trace.export import SimpleSpanProcessor
  from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
  from opentelemetry.trace import Link, Status, StatusCode

  PRICE_PER_MTOK = {"small-model": (0.10, 0.50)}           # example USD prices (input, output)

  exporter = InMemorySpanExporter()                         # tests read spans back from here
  provider = TracerProvider(resource=Resource.create({"service.name": "qa-api"}))
  provider.add_span_processor(SimpleSpanProcessor(exporter))   # production: BatchSpanProcessor + OTLP
  trace.set_tracer_provider(provider)
  tracer = trace.get_tracer("qa-api")

  # --- a fake model gateway: fails once with 503, then answers, and reports the trace it was part of
  calls = {"n": 0}


  def gateway(request: httpx.Request) -> httpx.Response:
      calls["n"] += 1
      if calls["n"] == 1:
          return httpx.Response(503, json={"error": "overloaded"})
      seen = request.headers["traceparent"]                # the caller's trace crossed the network
      return httpx.Response(200, json={"text": "TCP uses a three-way handshake.", "traceparent_seen": seen,
                                       "usage": {"input_tokens": 1200, "output_tokens": 80}})


  client = httpx.Client(transport=httpx.MockTransport(gateway), base_url="https://gateway.test")


  def call_model(prompt: str, model: str = "small-model", attempts: int = 2) -> dict:
      for attempt in range(1, attempts + 1):
          with tracer.start_as_current_span("chat " + model, kind=trace.SpanKind.CLIENT) as span:
              span.set_attribute("gen_ai.operation.name", "chat")
              span.set_attribute("gen_ai.request.model", model)
              span.set_attribute("app.attempt", attempt)
              span.set_attribute("app.prompt_chars", len(prompt))   # size, never the text itself
              headers = {}
              propagate.inject(headers)                    # adds the W3C traceparent header
              resp = client.post("/v1/chat", json={"model": model, "prompt": prompt}, headers=headers)
              span.set_attribute("http.response.status_code", resp.status_code)
              if resp.status_code >= 500:
                  span.set_status(Status(StatusCode.ERROR, f"HTTP {resp.status_code}"))
                  if attempt < attempts:
                      continue                             # the next attempt gets its own span
                  raise RuntimeError(f"gave up after {attempts} attempt(s)")
              body = resp.json()
              tin, tout = body["usage"]["input_tokens"], body["usage"]["output_tokens"]
              p_in, p_out = PRICE_PER_MTOK[model]
              span.set_attribute("gen_ai.usage.input_tokens", tin)
              span.set_attribute("gen_ai.usage.output_tokens", tout)
              span.set_attribute("app.cost_usd", (tin * p_in + tout * p_out) / 1_000_000)
              return body
      raise AssertionError("unreachable")


  def handle_ask(question: str, user_tier: str) -> tuple[dict, trace.SpanContext]:
      with tracer.start_as_current_span("POST /ask", kind=trace.SpanKind.SERVER) as root:
          root.set_attribute("app.user_tier", user_tier)    # a low-cardinality label, not a user id
          with tracer.start_as_current_span("guardrail.input"):
              if not question.strip():
                  raise ValueError("empty question")
          with tracer.start_as_current_span("retrieve") as span:
              docs = ["TCP opens a connection with a three-way handshake."]
              span.set_attribute("app.docs_returned", len(docs))
          body = call_model(f"{docs[0]}\n\nQ: {question}")
          root.add_event("answer.sent", {"answer_chars": len(body["text"])})
          return body, root.get_span_context()


  def grade_later(answer: str, request_ctx: trace.SpanContext) -> None:
      """An offline eval job, hours later, in its own trace: a Link ties the score to the request."""
      with tracer.start_as_current_span("eval.grade", links=[Link(request_ctx)]) as span:
          score = 1.0 if "three-way handshake" in answer else 0.0
          span.set_attribute("app.eval.name", "mentions_handshake")
          span.set_attribute("app.eval.score", score)


  if __name__ == "__main__":
      body, ctx = handle_ask("How does TCP start a connection?", user_tier="free")
      grade_later(body["text"], ctx)
      spans = exporter.get_finished_spans()
      by_id = {s.context.span_id: s for s in spans}
      for s in sorted(spans, key=lambda s: s.start_time):
          depth, p = 0, s.parent
          while p is not None:
              depth, p = depth + 1, by_id[p.span_id].parent
          ms = (s.end_time - s.start_time) / 1e6
          shown = ("gen_ai.usage.input_tokens", "gen_ai.usage.output_tokens", "app.cost_usd", "app.eval.score")
          extra = {k: v for k, v in s.attributes.items() if k in shown}
          print(f"{format(s.context.trace_id, '032x')[:8]}  {'  ' * depth}{s.name:<20} "
                f"{s.status.status_code.name:<5} {ms:6.2f} ms  {extra}")

      request_trace = ctx.trace_id                         # roll cost up per request from the spans
      cost = sum(s.attributes.get("app.cost_usd", 0.0) for s in spans if s.context.trace_id == request_trace)
      grade = next(s for s in spans if s.name == "eval.grade")
      print(f"request cost ${cost:.6f}  model attempts {calls['n']}")
      print("eval span links to request trace:", grade.links[0].context.trace_id == request_trace,
            " score", grade.attributes["app.eval.score"])
      print("gateway saw traceparent:", body["traceparent_seen"])

  # $ python traced.py
  # 70cec068  POST /ask            UNSET   1.21 ms  {}
  # 70cec068    guardrail.input      UNSET   0.02 ms  {}
  # 70cec068    retrieve             UNSET   0.01 ms  {}
  # 70cec068    chat small-model     ERROR   0.63 ms  {}
  # 70cec068    chat small-model     UNSET   0.28 ms  {'gen_ai.usage.input_tokens': 1200, 'gen_ai.usage.output_tokens': 80, 'app.cost_usd': 0.00016}
  # 495c72d3  eval.grade           UNSET   0.01 ms  {'app.eval.score': 1.0}
  # request cost $0.000160  model attempts 2
  # eval span links to request trace: True  score 1.0
  # gateway saw traceparent: 00-70cec0681f913b94292f7c99c6a3cb86-3c300a46945d9d3f-03
  # Trace ids, span ids and milliseconds change on every run; the structure, cost and score do not.
guided_exercise: >
  Run traced.py and read the tree. The request trace has five spans, the failed attempt is marked ERROR
  with its own timing, and the cost ($0.00016 = 1,200 x $0.10 + 80 x $0.50 per million tokens) sits on the
  successful call only. The traceparent the gateway received carries the same 32-character trace id, then
  the id of the client span that made the call, then the trace flags. UNSET is the normal status for a span
  that did not fail; OK appears only when your code explicitly marks a span as a success. Now, in a Python shell, import
  traced and call `traced.handle_ask("   ", "free")`: the ValueError marks both guardrail.input and POST
  /ask as ERROR and adds an "exception" event to each. Call `traced.call_model("hi", attempts=1)`: one
  span, ERROR with "HTTP 503", and a RuntimeError. Finally give the TracerProvider
  `sampler=ParentBased(TraceIdRatioBased(0.25))` (from opentelemetry.sdk.trace.sampling) and run handle_ask
  400 times, clearing the exporter each time: two of our runs kept 106 and 83 of 400 requests (about a
  quarter; it varies because trace ids are random), and every kept request had all 5 of its spans, never part of a trace.
independent_exercise: >
  Write pytest tests against the in-memory exporter that check: every model-call span has
  gen_ai.request.model and, when it succeeded, both token counts and app.cost_usd; no span attribute
  contains the question text; a failed attempt is a separate ERROR span under the same parent; and the
  eval.grade span links to the request span. Then write `trace_report(spans)` that prints, per trace, the
  number of model attempts, total cost, total latency of the root span and the linked eval score, and flags
  traces that cost more than a threshold or scored below 0.5.
quiz:
  - id: q.paiadv.9
    stem: An eval job grades answers in a nightly batch, hours after the requests ended. How should its spans relate to the original request?
    options: ["Make the eval span a child of the request span, even though the request has ended", "Start a new trace for the eval and add a Link to the request span's context, and put the score on the eval span", "Do not trace evals; write the score to a log line only", "Copy the request's trace id into the eval span's name"]
    answer: 1
    explanation: Parent-child means "part of this operation". A later, separate operation that is about the request gets its own trace and a Link, so tools can jump between them.
  - id: q.paiadv.10
    stem: You sample 25% of requests with `ParentBased(TraceIdRatioBased(0.25))`. Which problem does this choice create?
    options: ["Traces will contain only some of their spans", "Spans from the model gateway will join the wrong trace", "Rare expensive or failing requests are dropped 75% of the time, so totals and error searches built from traces are incomplete", "Sampling makes each span slower to record"]
    answer: 2
    explanation: Head sampling decides at the start, before anyone knows the request will fail or cost a lot. Keep exact totals in metrics, and use tail sampling in a collector if you must keep every error.
  - id: q.paiadv.11
    stem: Which attribute is a bad idea on a model-call span?
    options: ["The full user prompt text", "gen_ai.request.model", "gen_ai.usage.output_tokens", "app.attempt"]
    answer: 0
    explanation: Prompts can contain personal data and secrets, and traces are widely readable and kept for weeks. Record sizes or hashes, and keep the text in a guarded store if you need it.
  - id: q.paiadv.12
    stem: What does `propagate.inject(headers)` add to the outgoing request, and why?
    options: ["An API key, so the gateway can bill the right team", "A traceparent header with the trace id and the current span id, so the gateway's spans join the same trace as children of the call", "The full list of spans so far, so the gateway can export them", "A random request id that is unrelated to the trace"]
    answer: 1
    explanation: Context propagation carries only ids and flags across the network. Each service exports its own spans, and the backend joins them by trace id.
assignment: >
  Instrument the AI feature you built in this path with OpenTelemetry: one SERVER span per request, a child
  span per step and per model attempt with model, tokens and cost, the traceparent header on outbound calls,
  and a linked span for every eval or human review result. Export with the console exporter locally and
  write down which exporter, sampler and retention you would use in production, and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Spans, traces and context

A span is one timed operation with a name, attributes, events and a status; a trace is the tree of spans
for one request, joined by a shared trace id. `start_as_current_span` makes the new span the current one,
so spans started inside it become its children without passing ids around, and an exception raised inside
it marks the span as an error and records an event. Give every retry its own span: the time and cost spent
on failed attempts is exactly what per-call logs tend to hide. Here the SimpleSpanProcessor and in-memory
exporter make spans easy to read back in tests; in production use the BatchSpanProcessor, which exports in
the background, and an OTLP exporter sending to a collector.

## Cost and quality on the trace

Put model name, input and output tokens and computed cost on each model-call span, using the GenAI
semantic convention names where they exist (they are still marked as in development, so check them when
you upgrade) and an `app.` prefix for your own. Then one query answers "which requests cost the most, and
what did they do?". Eval scores and human review decisions usually arrive later from another process: give
them their own trace with a Link to the request span, so a low score leads straight to the retrieval
results and model calls behind it.

## What tracing costs and hides

Every span costs a little CPU, memory and storage, so busy services sample. Head sampling is cheap but
drops errors and expensive requests along with everything else; tail sampling in a collector keeps them
but must buffer whole traces. Use metrics, not sampled traces, for totals such as spend per day. Keep
attribute values low in cardinality where backends index them, never put prompts, answers or user ids in
plain text into spans, and remember that every service on the path must propagate the context, or the
trace breaks into pieces there.
