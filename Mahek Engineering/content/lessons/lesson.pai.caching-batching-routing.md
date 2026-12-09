---
id: lesson.pai.caching-batching-routing
title: Caching, batching and routing to smaller models
type: text
track: ai-engineering
topics: [Cost and latency]
est_min: 55
objectives:
  - Cache whole responses with an exact-match key and an expiry time, and know when that is safe.
  - Structure a prompt so the provider can cache its long, fixed prefix, and check the cache counters in `usage`.
  - Send work that can wait through a batch API, and route each request to the smallest model that handles it, escalating when unsure.
prerequisites: [lesson.pai.cost-latency-metrics, lesson.ai.llm-apis.errors-retries-streaming]
real_world: >
  Most of an AI feature's bill comes from sending the same long instructions again and again, from asking a
  large model questions a small one could answer, and from running work immediately that could have waited.
  Caching, batching and routing are the standard fixes, and each one is checked with the cost report and the
  eval suite from the earlier lessons.
visual: |
  question ──► response cache hit? ── yes ──► stored answer            $0
                     │ no
                     ▼
              small model  (fixed policy prefix cached by the provider: ~0.1x input price)
                     │ confidence < 0.7?
                     ├── no ──► answer, store in response cache
                     └── yes ─► large model ──► answer, store in response cache

  work that can wait (nightly summaries, re-labelling) ──► batch API: example 50% price, results later
visual_alt: >
  A question first checks the response cache; a hit returns the stored answer at no cost. On a miss the
  small model answers, with its long fixed policy prefix cached by the provider at about a tenth of the input
  price. If its confidence is below 0.7 the question is escalated to the large model. Either answer is stored
  in the response cache. Separately, work that can wait goes through a batch API at an example price of half,
  with results arriving later.
visual_caption: Do not call the model twice for the same thing, and do not call a large model for a small job.
references:
  - {resource: redis-learn, role: primary, note: "Redis keys with an expiry time are the usual shared store for a response cache across several app processes."}
  - {resource: yt-gauravsen-system-design, role: secondary, note: "The caching videos cover cache keys, expiry and invalidation in general systems."}
walkthrough: |
  # cheaper.py    pip install anthropic
  import hashlib
  import json
  import time

  import anthropic

  SMALL, LARGE = "claude-haiku-5-5", "claude-sonnet-5-5"
  # Example prices, USD per million tokens (input, output). Check the current price list.
  PRICES = {SMALL: (0.10, 0.50), LARGE: (2.00, 10.00)}
  CACHE_WRITE, CACHE_READ = 1.25, 0.10          # example multipliers on the input price; check them too
  POLICY = "You answer questions about the shop's delivery and refund policy.\n" + "Policy text ... " * 400


  def cost(model: str, usage) -> float:
      p_in, p_out = PRICES[model]
      tokens_in = (usage.input_tokens + CACHE_WRITE * (usage.cache_creation_input_tokens or 0)
                   + CACHE_READ * (usage.cache_read_input_tokens or 0))
      return (tokens_in * p_in + usage.output_tokens * p_out) / 1_000_000


  class ResponseCache:
      """Exact-match cache: the same model, prompt and settings give the stored answer."""

      def __init__(self, ttl_s: float, clock=time.monotonic):
          self.ttl_s, self.clock, self.store = ttl_s, clock, {}

      @staticmethod
      def key(**request) -> str:
          return hashlib.sha256(json.dumps(request, sort_keys=True).encode()).hexdigest()

      def get(self, key: str):
          hit = self.store.get(key)
          if hit and self.clock() - hit[0] < self.ttl_s:
              return hit[1]
          return None

      def put(self, key: str, value) -> None:
          self.store[key] = (self.clock(), value)


  def ask_model(client: anthropic.Anthropic, model: str, question: str):
      reply = client.messages.create(
          model=model, max_tokens=300,
          system=[{"type": "text", "text": POLICY,                       # long and identical every time
                   "cache_control": {"type": "ephemeral"}}],             # so the provider can cache it
          messages=[{"role": "user", "content": question}],              # the part that changes goes last
      )
      data = json.loads(reply.content[0].text)
      return data, cost(model, reply.usage), reply.usage


  def answer(client, cache: ResponseCache, question: str) -> tuple[str, str, float]:
      """Returns (answer, where it came from, cost in USD)."""
      key = ResponseCache.key(q=question.strip().lower(), policy=POLICY)
      if (hit := cache.get(key)) is not None:
          return hit, "response cache", 0.0
      data, usd, _ = ask_model(client, SMALL, question)                  # try the small model first
      route = SMALL
      if data["confidence"] < 0.7:                                       # not sure: escalate
          data, more, _ = ask_model(client, LARGE, question)
          usd, route = usd + more, f"{SMALL} -> {LARGE}"
      cache.put(key, data["answer"])
      return data["answer"], route, usd


  # try_cheaper.py    python try_cheaper.py   (offline: a fake transport plays the API and its cache counters)
  import json

  import anthropic
  import httpx2

  from cheaper import ResponseCache, answer

  seen_prefixes = set()


  def handler(request: httpx2.Request) -> httpx2.Response:
      body = json.loads(request.content)
      prefix = (body["model"], body["system"][0]["text"])
      cached = prefix in seen_prefixes                      # the provider caches per model and prefix
      seen_prefixes.add(prefix)
      question = body["messages"][0]["content"]
      unsure = "customs" in question and body["model"] == "claude-haiku-5-5"
      text = json.dumps({"answer": "Refunds take 5 working days." if "refund" in question else
                         "Orders abroad may pay customs fees.", "confidence": 0.4 if unsure else 0.9})
      usage = {"input_tokens": 20, "output_tokens": 15,
               "cache_creation_input_tokens": 0 if cached else 3200,
               "cache_read_input_tokens": 3200 if cached else 0}
      return httpx2.Response(200, json={
          "id": "msg_1", "type": "message", "role": "assistant", "model": body["model"],
          "stop_reason": "end_turn", "stop_sequence": None, "usage": usage,
          "content": [{"type": "text", "text": text}]})


  client = anthropic.Anthropic(api_key="test", max_retries=0,
                               http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(handler)))
  cache = ResponseCache(ttl_s=600)
  for q in ["How long do refunds take?", "Do I pay customs on orders abroad?",
            "How long do refunds take? ", "What about refund for a gift?"]:
      text, route, usd = answer(client, cache, q)
      print(f"{usd:.6f} USD  {route:36s} {q!r}")

  # $ python try_cheaper.py
  # 0.000409 USD  claude-haiku-5-5                     'How long do refunds take?'
  # 0.008231 USD  claude-haiku-5-5 -> claude-sonnet-5-5 'Do I pay customs on orders abroad?'
  # 0.000000 USD  response cache                       'How long do refunds take? '
  # 0.000041 USD  claude-haiku-5-5                     'What about refund for a gift?'
guided_exercise: >
  Run `python try_cheaper.py` (no key needed). Check the first cost by hand with the example prices: (20 +
  1.25 x 3200) x 0.10 + 15 x 0.50 = 409.5 per million, about $0.00041. The fourth question reads the same
  3,200 policy tokens from the provider cache: (20 + 0.10 x 3200) x 0.10 + 7.5 = 41.5 per million, ten times
  cheaper. The fake transport only imitates the cache counters; a real API reports them in `usage`. Now
  break the cache: change the system text to `POLICY + f"\nNow: {time.time_ns()}"`. In our run the fourth
  question went back to $0.000409, because the prefix is different on every call. Finally notice that the
  escalated question paid a cache write on the large model: caches are kept per model.
independent_exercise: >
  Add batching: write `build_batch(questions)` that returns a list of `{"custom_id": ..., "params": {...}}`
  requests for the provider's batch endpoint, and `read_results(results)` that matches answers back by
  `custom_id`, never by position. Test both with a fake list of results in shuffled order. Then run the eval
  suite of your feature on the small model alone and on the small-then-large route, and write down the
  pass rate and cost per 1,000 requests of each.
quiz:
  - id: q.paicost.5
    stem: When is an exact-match response cache safe to use?
    options: ["Always", "When the same input should get the same answer for a while, such as FAQ answers, and the key includes the model, prompt and settings", "Only for personal questions", "Only when temperature is high"]
    answer: 1
    explanation: Caching returns an old answer. That is right for repeated general questions and wrong for answers that depend on the user or on fresh data.
  - id: q.paicost.6
    stem: Why put the long fixed instructions first and the user's question last when using prompt caching?
    options: ["Models read the end first", "Provider caching matches the start of the prompt; anything that changes must come after the cached prefix", "It shortens the reply", "The API requires the question last"]
    answer: 1
    explanation: The cache works on a prefix. A change early in the prompt, such as a timestamp, makes everything after it a miss.
  - id: q.paicost.7
    stem: Which job suits a batch API with a lower price and results that arrive later?
    options: ["A live chat reply", "Re-labelling 50,000 old support tickets overnight", "Autocomplete while typing", "A login check"]
    answer: 1
    explanation: Batches trade waiting time for price. Use them for work no user is waiting for.
  - id: q.paicost.8
    stem: How do you know routing easy questions to a smaller model did not hurt quality?
    options: ["Smaller models are always fine", "Run the eval suite on the routed setup and compare pass rate and cost per resolved request with the old setup", "Ask the small model", "Check that the bill went down"]
    answer: 1
    explanation: Every cost change is also a quality change until the eval suite says otherwise.
assignment: >
  Add a response cache with expiry and provider prompt caching to your AI feature, route easy requests to a
  smaller model with escalation, and show before-and-after numbers from your cost report and your eval
  suite. State which prices you used and when you checked them.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Response caching and prompt caching

A response cache stores whole answers in your own system: same key, same answer, no model call. Build the
key from everything that affects the answer (model, instructions, normalised question, settings) and give
entries an expiry time. Never share cached answers between users when the answer depends on who asks.
Prompt caching is different: the provider stores the processed start of your prompt, so a long fixed
system prompt or document is charged at a reduced rate when it is reused soon after. It only works when the
prefix is byte-for-byte the same and above a minimum length that depends on the model, so keep fixed text
first and changing text last, and check `usage.cache_read_input_tokens`.

## Batching

When nobody is waiting for the result, such as nightly summaries or re-labelling old data, send the work
through the provider's batch endpoint. Batches are usually cheaper per token (half price is a common
example; check the current price list) and results arrive later, sometimes hours later. Give each request an
id and match results by that id, because they can come back in any order. Inside your own code, grouping
small items into fewer calls also saves the fixed instructions you would otherwise repeat per call.

## Smaller models and routing

Many requests are easy. Send them to a small, cheap, fast model, and escalate to a larger one only when the
small one is unsure, fails validation, or the task is known to be hard. Escalation costs the small call as
well, so routing only pays off when most requests stay small; your cost report tells you whether they do.
Run the eval suite on the routed setup before you ship it. All prices and multipliers in this lesson are
examples to check against the provider's current price list.
