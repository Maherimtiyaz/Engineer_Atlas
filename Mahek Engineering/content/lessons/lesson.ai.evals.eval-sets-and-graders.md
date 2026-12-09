---
id: lesson.ai.evals.eval-sets-and-graders
title: Eval sets, graders and regression runs
type: text
track: ai-engineering
topics: [AI evaluations]
est_min: 50
objectives:
  - Build a small eval set of realistic inputs with expected outcomes and tags.
  - Write programmatic graders (exact match after normalising, property checks) and know when they are enough.
  - Run two versions of an app on the same set, save a baseline and list the cases that regressed.
  - Explain the caveats of LLM-as-judge grading and how to check a judge against human labels.
prerequisites: [lesson.ai.prompting.templates-and-testing]
real_world: >
  Every change to an AI feature (a new prompt, a new model, a new retrieval step) fixes some cases and
  quietly breaks others. Teams that ship AI features reliably keep an eval set and run it on every change,
  the way backend teams run unit tests. Without one, "it looked better when I tried it" is the only evidence,
  and it is usually wrong.
visual: |
  eval set (fixed)          app version            grader                   report
  ────────────────          ───────────            ──────                   ──────
  c1 "charged twice"  ──►   classify_v1(text) ──►  normalise, exact match   v1: 6/7  (mixed 2/3)
  c2 "500 error"            classify_v2(text)      label in allowed set?    v2: 5/7  (mixed 1/3)
  ...  + expected label                                                      ── compare with baseline ──
  ...  + tags                                                                REGRESSION c4, c6
                                                                             fixed c7
visual_alt: >
  A fixed eval set of cases, each with an expected label and tags, is run through two app versions. A grader
  normalises each output and checks it is an allowed label equal to the expected one. The report shows v1
  passing 6 of 7 and v2 passing 5 of 7, and comparing v2 with the saved v1 baseline lists cases c4 and c6 as
  regressions and c7 as fixed.
visual_caption: The total alone says v2 is a little worse. The per-case comparison says exactly what broke.
references:
  - {resource: yt-campusx-llm-evaluation, role: primary, note: "A playlist on evaluating LLM applications, including metrics and judges."}
  - {resource: pytest-docs, role: secondary, note: "Once the eval runner works, a pytest test that fails when the pass rate drops below a threshold puts it into CI."}
walkthrough: |
  # run_eval.py    python run_eval.py
  import json
  from collections import defaultdict

  LABELS = {"billing", "bug", "account", "other"}

  # 1. The eval set: real-looking inputs, the expected label, and tags for slicing the results.
  CASES = [
      {"id": "c1", "text": "I was charged twice for my plan this month", "expected": "billing", "tags": ["easy"]},
      {"id": "c2", "text": "The export button gives a 500 error", "expected": "bug", "tags": ["easy"]},
      {"id": "c3", "text": "How do I change the email on my login?", "expected": "account", "tags": ["easy"]},
      {"id": "c4", "text": "Refund please, the app crashed and I lost a day of work", "expected": "billing",
       "tags": ["mixed"]},
      {"id": "c5", "text": "Do you have a dark mode?", "expected": "other", "tags": ["easy"]},
      {"id": "c6", "text": "My password reset link says it has expired", "expected": "account", "tags": ["mixed"]},
      {"id": "c7", "text": "The invoice page shows an error", "expected": "bug", "tags": ["mixed"]},
  ]


  # 2. The app under test. In your project this calls the model; two keyword versions stand in here.
  def classify_v1(text: str) -> str:
      t = text.lower()
      if any(w in t for w in ("charged", "refund", "invoice")):
          return "billing"
      if any(w in t for w in ("error", "crash", "broken")):
          return "bug"
      if any(w in t for w in ("password", "email", "login")):
          return "account"
      return "other"


  def classify_v2(text: str) -> str:           # "improved": checks for bugs first
      t = text.lower()
      if any(w in t for w in ("error", "crash", "broken", "expired")):
          return " Bug"                         # and returns messy output
      return classify_v1(text)


  # 3. The grader: exact match after normalising, and an invalid label always fails.
  def grade(output: str, expected: str) -> bool:
      label = output.strip().lower()
      return label in LABELS and label == expected


  def run(app) -> dict[str, bool]:
      return {c["id"]: grade(app(c["text"]), c["expected"]) for c in CASES}


  def report(name: str, results: dict[str, bool]) -> None:
      by_tag = defaultdict(list)
      for c in CASES:
          for tag in c["tags"]:
              by_tag[tag].append(results[c["id"]])
      tags = ", ".join(f"{t} {sum(v)}/{len(v)}" for t, v in sorted(by_tag.items()))
      print(f"{name}: {sum(results.values())}/{len(results)} passed ({tags})")


  if __name__ == "__main__":
      baseline = run(classify_v1)
      report("v1", baseline)
      with open("baseline.json", "w") as f:        # keep the scores the next change must beat
          json.dump(baseline, f)

      candidate = run(classify_v2)
      report("v2", candidate)
      with open("baseline.json") as f:
          old = json.load(f)
      for case_id, passed in candidate.items():   # 4. The regression check: what got worse?
          if old[case_id] and not passed:
              print("REGRESSION", case_id)
          elif passed and not old[case_id]:
              print("fixed", case_id)

  # $ python run_eval.py
  # v1: 6/7 passed (easy 4/4, mixed 2/3)
  # v2: 5/7 passed (easy 4/4, mixed 1/3)
  # REGRESSION c4
  # REGRESSION c6
  # fixed c7
guided_exercise: >
  Run `python run_eval.py` and open `baseline.json` to see the saved per-case results. Read the three
  changed cases and explain each one: c7 is fixed because v2 checks for an error before billing words; c4 and
  c6 broke for the same reason. Then remove the normalising from the grader (use `label = output`) and run
  again: v2 drops to 3/7 and c2 joins the regressions, even though v2 chose the right category, because
  it returns `" Bug"`. Decide whether that is a real failure for your app (would the calling code break?) and
  put the normalising back if it is not.
independent_exercise: >
  Replace the keyword classifiers with a real model call (system prompt plus the ticket, reply with one
  label), add eight more cases from tickets you write yourself, including two that are genuinely ambiguous,
  and run the eval three times. Record which cases flip between runs: those are where the prompt or the
  label definitions need to be clearer. If you have no API key, write the model version and test it with
  `httpx2.MockTransport` returning fixed labels.
quiz:
  - id: q.aieval.1
    stem: Why is a fixed eval set better than trying a few prompts by hand after each change?
    options: ["It makes the model faster", "Providers require it", "Every version is measured on the same cases, so you can see exactly which cases got better or worse", "It removes the need for a grader"]
    answer: 2
    explanation: Hand tests change every time and favour the cases you remember. A fixed set makes results comparable.
  - id: q.aieval.2
    stem: v2 scores 5/7 and v1 scored 6/7. What does the regression comparison add?
    options: ["It shows v2 fixed one case and broke two, so you know what to investigate", "Nothing; the totals say everything", "It averages the two scores", "It reruns v1"]
    answer: 0
    explanation: Totals hide trade-offs. Per-case differences against a saved baseline show what changed.
  - id: q.aieval.3
    stem: Which output is best graded by a program rather than by an LLM judge?
    options: ["The friendliness of a support reply", "Whether a summary captures the main argument", "How natural a translation sounds", "A one-word category that must be one of four labels"]
    answer: 3
    explanation: Use code when the answer can be checked exactly. Judges are for qualities that need reading and judgement.
  - id: q.aieval.4
    stem: What should you do before trusting an LLM-as-judge grader?
    options: ["Nothing; models grade consistently", "Compare its verdicts with careful human labels on a sample and fix the rubric where they disagree", "Use the same prompt as the app", "Ask it to give scores from 1 to 100 for more precision"]
    answer: 1
    explanation: A judge is another model output. Measure how often it agrees with people before you rely on it.
assignment: >
  For the structured-output or RAG feature you built earlier, write an eval set of at least 15 cases with
  tags, a programmatic grader, a runner that saves a baseline and prints regressions, and run it on two
  versions of your prompt.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The eval set

An eval is three things: inputs, a way to run the app on each input, and a way to grade each output. Start
with 15 to 50 inputs that look like real traffic: real user questions if you have them, the cases people
complained about, and a few hard or ambiguous ones you write yourself. Give each case an id, the expected
outcome and tags (easy, mixed, long input), so results can be broken down. Keep the set fixed while you
compare versions, and add new cases as you find new failures.

## Graders

Prefer the cheapest grader that really measures what matters. Exact match works for labels, numbers and
ids; normalise first (strip, lowercase) if the calling code would. Property checks work for free text:
valid JSON, length limits, a required id present, no forbidden phrase. An **LLM-as-judge** grades what code
cannot, such as tone or faithfulness to sources, but it has known weaknesses: it can favour longer answers
or the first option shown, its scores drift between runs and models, and vague rubrics give noisy grades.
Give it a short rubric with a pass/fail answer per criterion, and check it against human labels on a sample
before trusting it.

## Regression runs

Save each run's per-case results. When you change something, run the same set, compare per case and read
every case that went from pass to fail. Model output varies from run to run, so a one-case difference on a
small set can be noise: rerun, or grow the set, before you decide. Run the eval before every prompt or
model change, and wire a pass-rate threshold into CI once the set is stable.
