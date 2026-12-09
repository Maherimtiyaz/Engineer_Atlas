---
id: lesson.pai.prompt-versions-canary
title: "LLMOps: prompt versions, regression checks in CI and canary rollouts"
type: text
track: ai-engineering
topics: [LLMOps]
est_min: 55
objectives:
  - Keep every released prompt as an immutable, named version, and select versions through configuration.
  - Run a regression eval in CI that fails when a candidate prompt breaks a case the stable prompt passes.
  - Send a fixed share of users to a canary version with a stable hash of the user id.
  - Roll back by changing one configuration value, and log the prompt version with every call so results can be compared.
prerequisites: [lesson.ai.prompting.templates-and-testing, lesson.ai.evals.eval-sets-and-graders]
real_world: >
  In an LLM feature, the prompt is code: one changed sentence can fix one complaint and quietly break three
  other cases. Teams that ship prompt changes safely treat them like releases. Every version is kept, a
  regression suite runs before a change merges, the new version first reaches a small share of users, and
  going back is a configuration change that takes seconds, not an emergency deploy.
visual: |
  prompts.py   summarise@1   summarise@2   summarise@3        (never edited once released)
                   │                             │
  ROLLOUT      stable ◄──────────┐        canary, 10% of users
                                 │               │
  CI (pytest)  baseline.json: cases @1 passes ──► does @3 still pass all of them?  no ──► job fails
                                                                                   yes ─► may ship
  request ──► bucket = sha256("summarise:" + user_id) % 100
               bucket < 10 ──► summarise@3      else ──► summarise@1
  rollback ──► canary_percent = 0  ──► everyone back on summarise@1
visual_alt: >
  prompts.py holds three released versions of the summarise prompt that are never edited. The ROLLOUT
  configuration names summarise@1 as stable and summarise@3 as the canary for 10 percent of users. In CI, a
  pytest test loads baseline.json, the cases version 1 passes, and fails the job if version 3 breaks any of
  them. At request time, a hash of the feature name and user id gives a bucket from 0 to 99; buckets below 10
  get version 3 and the rest get version 1. Setting canary_percent to 0 rolls everyone back to version 1.
visual_caption: Version every prompt, gate it in CI, expose it to a few users, and keep the way back short.
references:
  - {resource: yt-campusx-llm-evaluation, role: primary, note: "A playlist on evaluating LLM applications: metrics, test sets and judges."}
  - {resource: pytest-docs, role: secondary, note: "The regression check is an ordinary pytest test; read the pages on assertions and fixtures."}
  - {resource: github-actions-docs, role: deep, note: "For running the check on pull requests that touch prompts, and storing a model API key as an encrypted secret."}
walkthrough: |
  # pip install pytest
  # The model here is a STAND-IN so everything runs offline. In real CI, pass a function that calls your
  # model; the versioning, baseline and canary code does not change.

  # prompts.py    every released prompt version stays here unchanged; a change is a new version
  import hashlib
  from string import Template

  PROMPTS = {
      "summarise@1": "Summarise the text in one sentence.\n\nText:\n$text",
      "summarise@2": "Summarise the text in at most 12 words.\n\nText:\n$text",
      "summarise@3": "Summarise the text in at most 12 words. Keep every number.\n\nText:\n$text",
  }

  # Which version users get. Changing this is a config change, not a code change.
  ROLLOUT = {"summarise": {"stable": "summarise@1", "canary": "summarise@3", "canary_percent": 10}}


  def bucket(feature: str, user_id: str) -> int:
      """A number 0-99 that is always the same for this user and feature."""
      return int(hashlib.sha256(f"{feature}:{user_id}".encode()).hexdigest(), 16) % 100


  def pick_version(feature: str, user_id: str) -> str:
      cfg = ROLLOUT[feature]
      if cfg["canary"] and bucket(feature, user_id) < cfg["canary_percent"]:
          return cfg["canary"]
      return cfg["stable"]


  def render(version: str, **values: str) -> str:
      return Template(PROMPTS[version]).substitute(**values)   # a missing value raises KeyError


  # evals.py    a small regression eval: fixed cases, property checks, one pass rate per prompt version
  import re

  from prompts import render

  CASES = [
      {"id": "fees", "text": "Fees rise by 4% in April. Students on the old plan keep their price until 2027."},
      {"id": "outage", "text": "The site was down on Monday because a certificate expired and nobody noticed for 35 minutes. It is fixed."},
      {"id": "launch", "text": "The new search page that launches next week is faster, easier to use and works much better on small phone screens."},
      {"id": "hiring", "text": "We hired 3 engineers. They start on 2 June and join the platform team."},
  ]


  def checks(case: dict, summary: str) -> list[str]:
      """Return the names of the checks this summary fails."""
      failed = []
      if not summary.strip():
          failed.append("empty")
      if len(summary.split()) > 20:
          failed.append("too_long")
      first_sentence_numbers = re.findall(r"\d+", case["text"].split(". ")[0])
      if any(n not in summary for n in first_sentence_numbers):
          failed.append("lost_number")
      return failed


  def run_eval(version: str, generate) -> dict[str, list[str]]:
      """Map each case id to its failed checks; an empty list means the case passed."""
      return {c["id"]: checks(c, generate(render(version, text=c["text"]))) for c in CASES}


  def fake_model(prompt: str) -> str:
      """STAND-IN for a real model so this runs offline: it returns the first sentence of the text,
      cut to 12 words if the prompt asks for that, keeping numbers only if the prompt asks."""
      text = prompt.split("Text:\n", 1)[1]
      words = text.split(". ")[0].rstrip(".").split()
      if "at most 12 words" in prompt and len(words) > 12:
          keep_numbers = "Keep every number" in prompt
          numbers = [w for w in words[12:] if keep_numbers and any(ch.isdigit() for ch in w)]
          words = words[: 12 - len(numbers)] + numbers
      return " ".join(words)


  # test_prompt_regression.py    runs in CI with the other tests: pytest -q
  import json
  from pathlib import Path

  from evals import fake_model, run_eval
  from prompts import ROLLOUT

  BASELINE = json.loads(Path("baseline.json").read_text())   # case ids the stable version passes


  def test_canary_does_not_break_cases_the_stable_version_passes():
      candidate = ROLLOUT["summarise"]["canary"]
      results = run_eval(candidate, fake_model)             # in real CI: the real model, with a key secret
      passed = {cid for cid, failed in results.items() if not failed}
      broken = set(BASELINE["passed"]) - passed
      print(candidate, {cid: f or "ok" for cid, f in results.items()})
      assert not broken, f"{candidate} regresses on {sorted(broken)}"


  # demo.py    python demo.py
  import json
  from pathlib import Path

  import prompts
  from evals import fake_model, run_eval

  for version in prompts.PROMPTS:
      results = run_eval(version, fake_model)
      passed = [cid for cid, failed in results.items() if not failed]
      print(f"{version}: {len(passed)}/{len(results)} passed", {k: v for k, v in results.items() if v})

  stable = prompts.ROLLOUT["summarise"]["stable"]
  stable_passed = [cid for cid, f in run_eval(stable, fake_model).items() if not f]
  Path("baseline.json").write_text(json.dumps({"version": stable, "passed": stable_passed}))

  canary = prompts.ROLLOUT["summarise"]["canary"]
  users = [f"user-{i}" for i in range(10_000)]
  share = sum(prompts.pick_version("summarise", u) == canary for u in users) / len(users)
  print(f"{canary} share: {share:.1%}; user-7 always gets", {prompts.pick_version("summarise", "user-7") for _ in range(5)})

  prompts.ROLLOUT["summarise"]["canary_percent"] = 0      # rollback: one config value
  print("after rollback:", {prompts.pick_version("summarise", u) for u in users})


  # $ python demo.py                 (writes baseline.json for the stable version)
  # summarise@1: 3/4 passed {'launch': ['too_long']}
  # summarise@2: 3/4 passed {'outage': ['lost_number']}
  # summarise@3: 4/4 passed {}
  # summarise@3 share: 10.4%; user-7 always gets {'summarise@1'}
  # after rollback: {'summarise@1'}
  # $ pytest -q -s
  # summarise@3 {'fees': 'ok', 'outage': 'ok', 'launch': 'ok', 'hiring': 'ok'}
  # .
  # 1 passed
guided_exercise: >
  Save the four files, run `python demo.py` and then `pytest -q -s`. Look at the first two lines of the demo
  output: versions 1 and 2 both pass 3 of 4 cases, but not the same cases, so a pass rate alone would call
  version 2 "no worse". Now set the canary in `ROLLOUT` to `"summarise@2"` and run `pytest -q` again: the test
  fails with `summarise@2 regresses on ['outage']`, because version 2 cut the summary to 12 words and lost the
  "35". That failing test is what stops the change in CI. Set the canary back to `"summarise@3"`. (If you
  edit and rerun within the same second, delete `__pycache__` so Python does not reuse the old compiled file.)
independent_exercise: >
  Write `log_call(user_id, version, latency_ms, thumbs_down)` that appends one JSON line per request, then
  simulate 2,000 requests where the canary gets a thumbs-down 9% of the time and the stable version 5% (state
  clearly in the code that these rates are made up). Write `should_rollback(lines)` that compares the two
  versions' thumbs-down rates and returns True when the canary is worse by more than 2 percentage points with
  at least 100 canary requests, and set `canary_percent` to 0 when it does.
quiz:
  - id: q.paiops.9
    stem: Why add `summarise@3` instead of editing the text of `summarise@1` in place?
    options: ["Python dictionaries cannot be edited", "Logs, evals and the rollout all refer to versions; editing in place makes old results and rollback point at text that no longer exists", "New versions are cheaper for the model", "Editing in place is a syntax error"]
    answer: 1
    explanation: An immutable version means "summarise@1" always means the same words, so comparisons and rollback stay honest.
  - id: q.paiops.10
    stem: Versions 1 and 2 both pass 3 of 4 eval cases. Why does the CI check still block version 2?
    options: ["It does not; equal pass rates always ship", "It fails a case version 1 passes (outage), so users who were fine before would get a worse answer", "Version 2 is longer", "CI blocks every new version"]
    answer: 1
    explanation: Compare case by case against a baseline, not only totals; equal totals can hide a swap of failures.
  - id: q.paiops.11
    stem: Why choose the canary by hashing the user id instead of `random.random() < 0.10` on every request?
    options: ["Hashing is more secure", "Each user stays on one version for the whole canary, so their experience is consistent and their results can be compared per version", "random.random is too slow", "There is no difference"]
    answer: 1
    explanation: Random per request would flip a user between versions mid-conversation and mix the two in their feedback.
  - id: q.paiops.12
    stem: The canary version starts producing complaints. What is the fastest safe rollback in this design?
    options: ["Revert the commit and redeploy the service", "Set `canary_percent` to 0 in the rollout configuration", "Delete summarise@3 from prompts.py", "Ask users to refresh"]
    answer: 1
    explanation: Rollout is configuration, so rollback is one value. Keep the version in prompts.py so the logs still make sense.
assignment: >
  Move the prompts of one of your LLM features into a versioned registry, add a baseline file and a pytest
  regression check that runs in your CI workflow, and add a rollout configuration with a canary share. Log the
  prompt version with every model call, and write down your rollback rule before you start a canary.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Prompts are versioned code

Keep prompts in one module or folder with names like `summarise@3`, and never change a released version:
make a new one. Pick which version runs through configuration (`ROLLOUT`), not by editing the call sites.
Log the version with every model call, next to the model name, so any answer, complaint or metric can be
traced to the exact words that produced it. Model versions deserve the same treatment as prompt versions.

## A regression check in CI

Save which eval cases the stable version passes in a baseline file. A pytest test runs the candidate on the
same cases and fails if any baseline case now fails. Run it on every pull request that touches prompts. With
a real model it costs tokens and varies a little between runs, so keep the suite small and focused, run it
only when prompts or model settings change, and store the API key as a CI secret. The next stage builds this
into a fuller release gate with slices and critical cases.

## Canary and rollback

A canary sends a small, fixed share of users to the new version. A hash of the feature name and user id
gives each user a stable bucket from 0 to 99, so they stay on one version. Compare the versions on what you
log, such as error rates, guardrail failures and thumbs-down rates, and decide the rollback rule before the
canary starts. Rolling back is setting `canary_percent` to 0; promoting is making the canary the new stable.
