---
id: lesson.ai.llm-apis.errors-retries-streaming
title: Errors, retries, timeouts and streaming
type: text
track: ai-engineering
topics: [Model APIs]
est_min: 55
objectives:
  - Tell apart errors worth retrying (429, 5xx, 529, timeouts, network) from errors you must fix (400, 401, 404).
  - Configure the SDK's built-in retries and timeouts, and catch its exceptions in the right order.
  - Stream a reply token by token and still get the final message with its stop reason and usage.
  - Test error handling offline by giving the client a fake HTTP transport.
prerequisites: [lesson.ai.llm-apis.messages-api-in-python]
real_world: >
  Model APIs are busy shared services: you will see rate limits (429), overloads (529) and slow replies in
  production. A backend that retries the right errors, gives up on the wrong ones, and streams long answers
  so users see progress stays usable when the provider is having a bad minute.
visual: |
  your code ──► client.messages.create ──► API
                     │  429 / 5xx / 529 / timeout / network
                     ├──► wait (backoff) and retry, up to max_retries
                     │  400 / 401 / 403 / 404
                     └──► raise at once: fix the request, retrying cannot help

  AnthropicError
   └ APIError
      ├ APIStatusError ── BadRequestError (400), AuthenticationError (401),
      │                   RateLimitError (429), InternalServerError (5xx), ...
      └ APIConnectionError ── APITimeoutError
visual_alt: >
  Your code calls client.messages.create, which calls the API. For 429, 5xx, 529, timeouts and network
  errors the SDK waits and retries up to max_retries. For 400, 401, 403 and 404 it raises at once, because
  the request itself must be fixed. Below, the exception tree: AnthropicError, then APIError, which splits
  into APIStatusError (with subclasses such as BadRequestError, AuthenticationError, RateLimitError and
  InternalServerError) and APIConnectionError (with subclass APITimeoutError).
visual_caption: Retry what time can fix; raise what only a code change can fix.
references:
  - {resource: python-tutorial, role: primary, note: "Read 'Errors and Exceptions', especially handling exceptions and exception classes."}
  - {resource: pytest-docs, role: secondary, note: "Read 'How to use fixtures' to share the fake client between tests."}
walkthrough: |
  # robust.py
  import anthropic

  MODEL = "claude-haiku-5-5"
  # Wait at most 30 s for each attempt; retry 429, 5xx, timeouts and network errors up to 3 times.
  client = anthropic.Anthropic(timeout=30.0, max_retries=3)


  def safe_ask(question: str, client: anthropic.Anthropic = client) -> str | None:
      """Return the answer, or None when the API is unavailable right now."""
      try:
          message = client.messages.create(
              model=MODEL, max_tokens=1024,
              messages=[{"role": "user", "content": question}],
          )
      except anthropic.BadRequestError as e:      # 400: our request is wrong; retrying cannot help
          raise RuntimeError(f"fix the request: {e.message}") from e
      except anthropic.RateLimitError:             # 429 even after the SDK's retries
          return None
      except anthropic.APIStatusError as e:        # any other HTTP error (500, 529 overloaded, ...)
          print("API error", e.status_code)
          return None
      except anthropic.APIConnectionError:         # no connection, or APITimeoutError (a subclass)
          return None
      return "".join(b.text for b in message.content if b.type == "text")


  def stream_answer(question: str, client: anthropic.Anthropic = client) -> str:
      """Print the answer as it arrives, then return the whole text."""
      with client.messages.stream(
          model=MODEL, max_tokens=1024,
          messages=[{"role": "user", "content": question}],
      ) as stream:
          for text in stream.text_stream:
              print(text, end="", flush=True)
          final = stream.get_final_message()       # the same Message object create() returns
      print(f"\n[{final.stop_reason}] output tokens: {final.usage.output_tokens}")
      return "".join(b.text for b in final.content if b.type == "text")


  # test_robust.py    run with: pytest -q   (no API key, no network)
  import anthropic
  import httpx2                                    # installed with anthropic
  import pytest

  from robust import safe_ask

  OK = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
        "content": [{"type": "text", "text": "Hello!"}], "stop_reason": "end_turn",
        "stop_sequence": None, "usage": {"input_tokens": 10, "output_tokens": 3}}


  def error(status: int, kind: str) -> httpx2.Response:
      return httpx2.Response(status, json={"type": "error", "error": {"type": kind, "message": kind}})


  def fake_client(handler, max_retries: int = 2) -> anthropic.Anthropic:
      transport = httpx2.MockTransport(handler)    # answers requests in-process
      return anthropic.Anthropic(api_key="test", max_retries=max_retries,
                                 http_client=anthropic.DefaultHttpxClient(transport=transport))


  def test_a_429_is_retried_until_it_succeeds():
      attempts = []

      def handler(request):
          attempts.append(request)
          return error(429, "rate_limit_error") if len(attempts) < 3 else httpx2.Response(200, json=OK)

      assert safe_ask("hi", client=fake_client(handler)) == "Hello!"
      assert len(attempts) == 3                    # first try + 2 retries


  def test_a_400_is_not_retried():
      attempts = []

      def handler(request):
          attempts.append(request)
          return error(400, "invalid_request_error")

      with pytest.raises(RuntimeError, match="fix the request"):
          safe_ask("hi", client=fake_client(handler))
      assert len(attempts) == 1


  def test_overloaded_returns_none_after_retries():
      attempts = []

      def handler(request):
          attempts.append(request)
          return error(529, "overloaded_error")

      assert safe_ask("hi", client=fake_client(handler, max_retries=1)) is None
      assert len(attempts) == 2

  # $ pytest -q
  # ...                                     [100%]
  # 3 passed in about 3s   (the retries wait a little between attempts)
guided_exercise: >
  Put both files in one folder, `pip install anthropic pytest`, and run `pytest -q`: 3 tests pass, with no API
  key and no network. Then change the default of `max_retries` in `fake_client` from 2 to 0 and run again:
  `test_a_429_is_retried_until_it_succeeds` fails, because the first 429 now ends the call (`safe_ask` returns
  None), while the other two tests still pass. Put the default back.
independent_exercise: >
  Add a test showing that a timeout is retried and then reported as None: make the handler
  `raise httpx2.ReadTimeout("timed out", request=request)`, use `max_retries=1`, and assert that `safe_ask`
  returns None after exactly 2 attempts. Then, with a real key, run `stream_answer("Explain HTTP status
  codes")` and watch the text arrive in pieces.
quiz:
  - id: q.llmapi.9
    stem: Which failure should your code fix instead of retrying?
    options: ["429 rate limit", "529 overloaded", "400 bad request, for example a missing required field", "A read timeout"]
    answer: 2
    explanation: A 400 means the request itself is wrong. Sending the same request again gives the same 400.
  - id: q.llmapi.10
    stem: "`except anthropic.APIStatusError` is written above `except anthropic.RateLimitError`. What happens on a 429?"
    options: ["The APIStatusError branch runs, because RateLimitError is a subclass and Python uses the first matching except", "The RateLimitError branch runs", "Both branches run", "Neither runs and the program crashes"]
    answer: 0
    explanation: Catch the specific subclasses first and the general parent last.
  - id: q.llmapi.11
    stem: What does `anthropic.Anthropic(timeout=30.0, max_retries=3)` do?
    options: ["Gives up on the whole call after exactly 30 seconds in total", "Retries every error 3 times, including 400s", "Limits the reply to 30 tokens", "Waits up to 30 seconds per attempt and retries retryable failures up to 3 more times"]
    answer: 3
    explanation: The timeout applies to each attempt, and only retryable errors (timeouts, network, 408, 409, 429, 5xx) are retried.
  - id: q.llmapi.12
    stem: Why stream a long answer with `client.messages.stream(...)`?
    options: ["Streaming makes the model use fewer tokens", "The user sees text as it is generated instead of waiting for the whole reply, and `get_final_message()` still gives the full message", "Streaming cannot fail", "Streaming removes the need for max_tokens"]
    answer: 1
    explanation: The total work and cost are the same; the first words just arrive much sooner.
assignment: >
  Add a FastAPI endpoint `POST /ask` that calls `safe_ask` and returns 503 Service Unavailable with a clear
  message when it returns None. Test both the success and the 503 path with a fake transport, and log the
  status code of every API error.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Which errors to retry

Errors fall into two groups. **Retryable**: 429 rate limit, 500 and other 5xx server errors, 529
overloaded, timeouts and network failures; waiting and trying again often works. **Not retryable**: 400 bad
request, 401 bad key, 403 no permission, 404 unknown model; the same request will fail the same way, so fix
the code or the configuration. The SDK already retries the first group with a growing wait between
attempts (`max_retries`, default 2), so you rarely need your own retry loop.

## Timeouts and exceptions

`timeout=30.0` limits each attempt; the default is long (10 minutes), so set your own for user-facing
requests. Use `client.with_options(timeout=..., max_retries=...)` to change them for one call. Every HTTP
error is an `APIStatusError` with a `status_code`, and has a subclass for common codes such as
`BadRequestError` and `RateLimitError`. Network problems raise `APIConnectionError`, and timeouts raise its
subclass `APITimeoutError`. Catch subclasses before their parents.

## Streaming

`client.messages.stream(...)` used in a `with` block yields text as the model writes it through
`stream.text_stream`. When the loop ends, `stream.get_final_message()` returns the complete message with
`stop_reason` and `usage`, exactly as `create()` would. Streaming costs the same, but users see the
first words almost at once, and long replies do not sit on a silent connection.
