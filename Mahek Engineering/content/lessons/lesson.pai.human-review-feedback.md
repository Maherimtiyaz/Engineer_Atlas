---
id: lesson.pai.human-review-feedback
title: Human review and feedback loops
type: text
track: ai-engineering
topics: [Guardrails, AI evaluations]
est_min: 45
objectives:
  - Route a reply to a review queue when a guardrail flags it, when confidence is low, or for a random spot-check sample.
  - Record reviewer decisions (approved, edited, rejected) and user ratings in a database.
  - Turn edits, rejections and thumbs-down ratings into new eval cases, and use approvals to measure guardrail false alarms.
prerequisites: [lesson.pai.guardrail-checks, lesson.pai.release-gates]
real_world: >
  Guardrails and evals catch the failures you already know about. People find the rest: a support agent
  who corrects a draft, a user who presses thumbs-down. Production AI teams capture those moments in a
  queue and a table, and feed them back into the eval suite, so the same mistake is tested on every later
  release.
visual: |
  reply ──► route ──┬── no flag, sure, not sampled ──────────────► sent to user ──► thumbs up / down
                    ├── guardrail flag / low confidence ──► HOLD ─┐                       │
                    └── 5% sample ──► sent, and also queued ──────┤                       │
                                                                  ▼                       ▼
                                             reviewer: approved / edited / rejected    feedback table
                                                                  │                       │
                                                                  └──► new eval cases ◄───┘
visual_alt: >
  Each reply is routed. Replies with no flag, good confidence and not in the sample go straight to the user,
  who can rate them up or down. Replies with a guardrail flag or low confidence are held for review. A five
  percent sample is sent and also queued for a later check. A reviewer approves, edits or rejects queued
  replies. Edits, rejections and negative ratings all become new eval cases.
visual_caption: Review decisions and user ratings become tomorrow's eval cases.
references:
  - {resource: yt-campusx-llm-evaluation, role: primary, note: "The parts on human evaluation explain why people stay in the loop even with automatic graders."}
  - {resource: langchain-docs, role: secondary, note: "The LangSmith pages on feedback show how a hosted tool stores ratings and reviews against traces."}
walkthrough: |
  # review.py    python review.py    (standard library only)
  import hashlib
  import json
  import sqlite3

  db = sqlite3.connect("review.db")
  db.executescript("""
  CREATE TABLE IF NOT EXISTS reviews (
      request_id TEXT PRIMARY KEY, question TEXT, draft TEXT, reason TEXT,
      status TEXT NOT NULL DEFAULT 'pending',          -- pending | approved | edited | rejected
      final TEXT);
  CREATE TABLE IF NOT EXISTS feedback (request_id TEXT, question TEXT, rating INTEGER, comment TEXT);
  """)

  SAMPLE_PERCENT = 5                                  # spot-check a few normal answers too


  def sampled(request_id: str) -> bool:
      """Deterministic sampling: the same request is always in or out of the sample."""
      return int(hashlib.sha256(request_id.encode()).hexdigest(), 16) % 100 < SAMPLE_PERCENT


  def route(request_id: str, question: str, draft: str, needs_human: bool, confidence: float) -> str | None:
      """Send the draft now, or hold it for a person. Returns the text to send, or None if held."""
      reason = ("guardrail" if needs_human else "low confidence" if confidence < 0.6
                else "sample" if sampled(request_id) else None)
      if reason is None:
          return draft
      db.execute("INSERT INTO reviews (request_id, question, draft, reason) VALUES (?, ?, ?, ?)",
                 (request_id, question, draft, reason))
      db.commit()
      return None if reason != "sample" else draft    # sampled answers are sent and checked later


  def decide(request_id: str, status: str, final: str | None = None) -> None:
      db.execute("UPDATE reviews SET status = ?, final = ? WHERE request_id = ?", (status, final, request_id))
      db.commit()


  def new_eval_cases() -> list[dict]:
      """Every edit, rejection and thumbs-down becomes a case for the eval suite."""
      rows = db.execute("""
          SELECT r.request_id, r.question, r.final, 'reviewer ' || r.status FROM reviews r
          WHERE r.status IN ('edited', 'rejected')
          UNION ALL
          SELECT request_id, question, NULL, 'user: ' || comment FROM feedback WHERE rating < 0
          ORDER BY 1""").fetchall()
      return [{"id": rid, "input": q, "reference": final, "source": src} for rid, q, final, src in rows]


  if __name__ == "__main__":
      db.executescript("DELETE FROM reviews; DELETE FROM feedback;")    # start the demo empty
      traffic = [   # (request id, question, model draft, guardrail flag, confidence)
          ("req-01", "Where is ORD-100200?", "It ships Monday.", False, 0.92),
          ("req-02", "Can I return opened shoes?", "Sorry, I could not produce a safe answer.", True, 0.90),
          ("req-03", "Do you ship to Nepal?", "Yes, in 5-7 days.", False, 0.41),
          ("req-04", "Cancel ORD-100201", "Cancelled.", True, 0.88),
      ] + [(f"req-{i:02d}", "Where is my order?", "It ships Monday.", False, 0.95) for i in range(5, 101)]
      sent = [r for r in traffic if route(*r) is not None]
      print(f"sent now: {len(sent)}/{len(traffic)}")
      for row in db.execute("SELECT request_id, reason FROM reviews ORDER BY request_id"):
          print("queued:", row)

      decide("req-02", "edited", "Unworn shoes can be returned within 30 days, even if the box was opened.")
      decide("req-03", "rejected", "We do not ship to Nepal yet.")
      decide("req-04", "approved")                    # the guardrail flag was a false alarm
      db.execute("INSERT INTO feedback VALUES ('req-77', 'Where is my order?', -1, 'it already arrived')")
      db.commit()

      done = db.execute("SELECT reason, status, COUNT(*) FROM reviews WHERE status != 'pending' "
                        "GROUP BY reason, status ORDER BY reason, status").fetchall()
      print("decisions:", done)
      for case in new_eval_cases():
          print(json.dumps(case))

  # $ python review.py
  # sent now: 97/100
  # queued: ('req-02', 'guardrail')
  # queued: ('req-03', 'low confidence')
  # queued: ('req-04', 'guardrail')
  # queued: ('req-49', 'sample')
  # queued: ('req-51', 'sample')
  # queued: ('req-89', 'sample')
  # decisions: [('guardrail', 'approved', 1), ('guardrail', 'edited', 1), ('low confidence', 'rejected', 1)]
  # {"id": "req-02", "input": "Can I return opened shoes?", "reference": "Unworn shoes can be returned within 30 days, even if the box was opened.", "source": "reviewer edited"}
  # {"id": "req-03", "input": "Do you ship to Nepal?", "reference": "We do not ship to Nepal yet.", "source": "reviewer rejected"}
  # {"id": "req-77", "input": "Where is my order?", "reference": null, "source": "user: it already arrived"}
guided_exercise: >
  Run `python review.py`. Three replies were held (two guardrail flags and one low-confidence answer) and
  three were sampled for a spot check while still being sent, so 97 of 100 went out at once. Look at the
  table with `python -c "import sqlite3; print(sqlite3.connect('review.db').execute('SELECT request_id,
  reason, status FROM reviews').fetchall())"`: the sampled rows are still pending. Note that req-04 was
  flagged by a guardrail and approved unchanged, a false alarm. Change `SAMPLE_PERCENT` to 10 and run again:
  six requests are sampled instead of three, and the same 97 are sent at once, because sampled replies are
  sent anyway.
independent_exercise: >
  Add `review_stats()` that returns, per reason, how many reviews were approved unchanged. For the guardrail
  reason that is the false alarm rate; for the sample reason it estimates how often normal replies are fine.
  Then write `export_cases(path)` that appends the new eval cases to a JSON Lines file without adding a
  request id twice, and test it by running the export two times.
quiz:
  - id: q.paiguard.9
    stem: Why queue a small random sample of replies that passed every check?
    options: ["To slow the system down", "To estimate how good normal replies really are and find failures no guardrail knows about", "Because all replies must be reviewed", "To train the model"]
    answer: 1
    explanation: Flags only find the problems you predicted. A random sample measures the rest of the traffic.
  - id: q.paiguard.10
    stem: A reviewer edits a draft before it is sent. What is the most useful thing to do with the edit afterwards?
    options: ["Delete it once sent", "Add the question and the corrected answer to the eval suite as a new case", "Email it to the model provider", "Nothing; the user got a good answer"]
    answer: 1
    explanation: The edit marks a real failure with a known good answer. As an eval case it guards every later release against the same mistake.
  - id: q.paiguard.11
    stem: Many replies flagged by a guardrail are approved unchanged by reviewers. What does that tell you?
    options: ["The reviewers are careless", "The guardrail has many false alarms and should be tuned, using those approved cases as tests that must pass", "The model is perfect", "The sample rate is too low"]
    answer: 1
    explanation: Approved-unchanged flags are false positives. They cost reviewer time and delay users.
  - id: q.paiguard.12
    stem: Why choose the sample with a hash of the request id instead of `random.random()`?
    options: ["Hashes are faster", "The same request is always in or out, so reruns and retries give the same decision", "It samples more requests", "Random numbers are not allowed in production"]
    answer: 1
    explanation: Deterministic sampling makes behaviour repeatable, which makes it easier to test and to debug.
assignment: >
  Add a review queue and a feedback table to your AI feature, with routing on guardrail flags, low
  confidence and a small sample. Review at least ten queued replies yourself, export the edits and
  thumbs-down ratings as eval cases, and add them to your release suite.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When a person should look

Hold a reply for review when a guardrail flags it or the app is unsure, for example when a classifier's
confidence is low or retrieval found nothing. Also queue a small random sample of normal replies, sent as
usual and checked later, to measure what the automatic checks miss. Decide per feature whether held
replies wait for a person or go out with a safe fallback while the review happens.

## Recording decisions and feedback

Store each review with the question, the draft, why it was queued, the decision and the final text. Store
user ratings with the request id and any comment. Redact personal data before it reaches these tables, as
in any log. Counting decisions per reason tells you how well each check works: many flagged replies that
are approved unchanged mean a noisy guardrail.

## Closing the loop

Edits, rejections and thumbs-down ratings are failures that real users met. Export them as eval cases, with
the reviewer's text as the reference answer when there is one, and add them to the release suite. The next
change to the prompt or model is then tested against them, and the suite grows from real traffic instead of
guesses.
