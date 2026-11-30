# Hands-on roadmap: Study Buddy

Compiled from the daily plans. Add your own notes under each day.

## 2026-11-30

```
# Hands-on W1D1 — my first LLM program
Date: 2026-11-30

## How an LLM API call works
- I send: model, max_tokens, system prompt, and the list of messages.
- I get back: content blocks (text), stop_reason, usage (tokens in / out).
- The model is stateless: it remembers nothing. My history list IS the memory,
  and I send all of it on every turn.

## Tokens and cost
- A token is a piece of a word. I pay per token in and per token out.
- Input tokens grow every turn because the whole history is resent.
- My 5-turn chat: turn 1 ___ tokens in, turn 5 ___ tokens in. Total cost $___

## Streaming
- Same answer, delivered piece by piece as it is generated.

## stop_reason
- end_turn = finished normally.  max_tokens = cut off by my limit.

## DSA
LeetCode 242 Valid Anagram: count letters (dict or array of 26) -> O(n). Solved? ___

## Questions
-
```
