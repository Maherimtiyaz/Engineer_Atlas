# Build-first roadmap: Reddit Pain Radar

Compiled from the daily plans. Add your own notes under each day.

## 2026-11-30

```
# Build-first W1D1 — evals for Reddit Pain Radar
Date: 2026-11-30

## My pipeline in one line per step
fetch ->
regex pre-filter ->
LLM (theme, urgency, wtp) ->
score ->
cluster ->
report ->

## Answers
- Semaphore:
- Quote-hash cache:
- No regex match means:

## Evals in plain words
- An eval = a labelled dataset + a scoring rule, run every time you change something.
- Precision: of what I flagged as pain, how much really was pain?
- Recall: of all the real pain, how much did I catch?
- A pre-filter's recall caps the whole pipeline's recall.

## Today
- Labelling guide written: ___   Posts sampled: ___   Labelled: ___ / 100
- Hardest posts to label, and why:

## DSA
LeetCode 242 Valid Anagram: count letters (dict or array of 26) -> O(n). Solved? ___

## Questions
-
```
