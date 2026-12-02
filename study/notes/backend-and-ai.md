# Backend + AI Engineering (two-track roadmap)

Compiled from the daily plans. Add your own notes under each day.

## 2026-12-01 (Week 1 Day 1)

```
# Week 1 Day 1 — backend and AI basics
Date: 2026-12-01

## Backend: what HTTP is
- Client sends: METHOD + PATH + headers + (body).   e.g. GET /hello
- Server sends: STATUS + headers + body.           e.g. 200 OK, JSON
- Routing = choosing code by method + path.
- Status codes I used: 200 ___  201 ___  400 ___  404 ___
- What FastAPI did for me that raw_server.py did by hand:

## AI: what an LLM API call is
- I send: model, max_tokens, messages (and a system prompt).
- I get: content (text), stop_reason, usage (tokens in/out).
- The model is stateless: my history list is its memory.

## DSA
LeetCode 242 Valid Anagram: count letters -> O(n). Solved? ___

## Questions
-
```

## 2026-12-02 (Week 1 Day 2)

```
# Week 1 Day 2 — CRUD + validation; request parameters
Date: 2026-12-02

## Backend
- CRUD = Create (POST), Read (GET), Update (PUT replaces / PATCH changes
  some fields), Delete (DELETE -> 204 No Content).
- Path parameter picks one resource: /notes/3
  Query parameter filters or pages a list: /notes?q=sql&limit=5&offset=0
- Validation lives in the Pydantic model / Query(): the request is
  rejected with 422 before my function runs.
- 400 = malformed request; 404 = no such resource; 422 = valid JSON that
  breaks the rules.
- PATCH: model_dump(exclude_unset=True) = only the fields the client sent.

## AI
- model: which Claude; max_tokens: hard cap on the reply length.
- stop_reason: end_turn (finished) | max_tokens (cut off) |
  stop_sequence (hit one of my stop strings).
- system prompt: instructions that apply to the whole conversation.
- Streaming: same answer, delivered in pieces as it is generated.
- Cost per turn = in_tokens × price_in + out_tokens × price_out (per 1M).
- input_tokens per turn in my 6-turn chat: __ __ __ __ __ __

## DSA
LeetCode 1 Two Sum: dict value -> index, one pass, O(n). Solved? ___

## Questions
-
```
