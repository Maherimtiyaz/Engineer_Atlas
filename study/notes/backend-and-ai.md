# Backend + AI Engineering (two-track roadmap)

Compiled from the daily plans. Add your own notes under each day.

## 2026-12-02 (Day 1)

1. What does POST /notes return, and why 201 and not 200?
2. The 3 things Claude sends back (text, stop_reason, usage), in my words:
3. What confused me today?

## 2026-12-03 (Day 2)

1. Why is a missing note a 404 and not a 500?
2. Where does the chat's "memory" actually live?
3. What confused me today?

## 2026-12-04 (Day 3)

1. Why is a bad request a 422, and who checks it before your function runs?
2. Why do input tokens grow each turn, and what does that mean for cost?
3. What confused me today?

## 2026-12-05 (Day 4)

1. Why keep storage in its own file? What changes when the dict becomes a database?
2. What does each `stop_reason` mean, and which one tells you the answer was cut off?
3. What confused me today?

## 2026-12-06 (Day 5)

1. Why do the routes no longer need `HTTPException`, and when is 409 the right code?
2. Why save the chat after every turn instead of only when you quit?
3. What confused me today?

## 2026-12-07 (Day 6)

1. Why does each test start with an empty store? What would go wrong without the fixture?
2. What makes a prompt "clear", and where does a role go?
3. What confused me today?

## 2026-12-08 (Day 7, review)

1. Which backend part did you forget most, and why do you think it didn't stick?
2. Explain the request you send to Claude (model, max_tokens, system, messages) without looking.
3. What confused me this week?

## 2026-12-09 (Week 2 Day 1)

1. Why do the duplicate-title and limit rules belong in the service, not in storage or the routes?
2. Why do tags help Claude tell instructions from data, and why aren't they a complete defence?
3. What broke today, and how did I find the cause?

## 2026-12-10 (Week 2 Day 1, continued)

Same three questions as 2026-12-09 (same tasks).
