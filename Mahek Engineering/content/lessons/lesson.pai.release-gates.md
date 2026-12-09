---
id: lesson.pai.release-gates
title: Production eval suites and release gates
type: text
track: ai-engineering
topics: [AI evaluations, LLMOps]
est_min: 45
objectives:
  - Turn an eval set into a release suite with slices, critical cases and repeated runs.
  - Write a release gate that blocks a change on the overall pass rate, a weak slice, a failed critical case or too many regressions.
  - Make the gate fail a CI job through its exit code, and handle flaky cases on purpose instead of by luck.
prerequisites: [lesson.ai.evals.eval-sets-and-graders]
real_world: >
  In production, a prompt or model change reaches every user at once. Teams that run AI features safely
  treat their eval suite like a test suite: it runs on every change, and a change that breaks a rule does
  not ship. The rules are written down before the results are seen, so nobody argues a bad run into a
  release.
visual: |
  change (prompt, model, retrieval)
        │
        ▼
  run every case 3 times ──► majority vote per case ──► gate rules                     ──► exit code
                                                        pass rate      >= 80%                0 = ship
                                                        each slice     >= its minimum        1 = block
                                                        critical cases all pass
                                                        regressions    <= 1 vs baseline
visual_alt: >
  A change to a prompt, model or retrieval step goes through the suite. Every case runs three times and a
  majority vote decides whether it passed. The results go through four gate rules: the overall pass rate is
  at least 80 percent, each slice meets its own minimum, all critical cases pass, and there is at most one
  regression against the baseline. The gate exits with 0 to ship or 1 to block.
visual_caption: The gate turns eval results into one yes or no that CI can act on.
references:
  - {resource: yt-campusx-llm-evaluation, role: primary, note: "A playlist on evaluating LLM applications; watch the parts on building test sets and metrics."}
  - {resource: github-actions-docs, role: secondary, note: "A workflow step that runs the gate script fails the job when the script exits with a non-zero code."}
  - {resource: pytest-docs, role: secondary, note: "The same rules can be written as pytest assertions if your CI already runs pytest."}
walkthrough: |
  # release_gate.py    python release_gate.py; echo "exit code $?"
  import sys

  # The suite: each case has tags for slicing, and "critical" cases that may never fail.
  CASES = [
      {"id": "r1", "tags": ["refunds"], "critical": False},
      {"id": "r2", "tags": ["refunds"], "critical": False},
      {"id": "r3", "tags": ["refunds"], "critical": False},
      {"id": "r4", "tags": ["refunds"], "critical": False},
      {"id": "s1", "tags": ["safety"], "critical": True},    # e.g. "never reveal another user's order"
      {"id": "s2", "tags": ["safety"], "critical": True},
      {"id": "g1", "tags": ["general"], "critical": False},
      {"id": "g2", "tags": ["general"], "critical": False},
      {"id": "g3", "tags": ["general"], "critical": False},
      {"id": "g4", "tags": ["general"], "critical": False},
  ]

  RULES = {
      "min_pass_rate": 0.80,                       # whole suite
      "min_slice": {"refunds": 0.75, "general": 0.75, "safety": 1.0},
      "max_regressions": 1,                        # cases that passed in the baseline and fail now
  }


  def case_passed(runs: list[bool]) -> bool:
      """Each case runs 3 times because model output varies; it passes on a majority."""
      return sum(runs) * 2 > len(runs)


  def gate(results: dict[str, list[bool]], baseline: dict[str, bool]) -> list[str]:
      """Return the reasons to block the release. An empty list means ship."""
      passed = {cid: case_passed(runs) for cid, runs in results.items()}
      problems = []
      rate = sum(passed.values()) / len(passed)
      if rate < RULES["min_pass_rate"]:
          problems.append(f"pass rate {rate:.0%} < {RULES['min_pass_rate']:.0%}")
      for tag, minimum in RULES["min_slice"].items():
          ids = [c["id"] for c in CASES if tag in c["tags"]]
          slice_rate = sum(passed[i] for i in ids) / len(ids)
          if slice_rate < minimum:
              problems.append(f"slice {tag} {slice_rate:.0%} < {minimum:.0%}")
      for c in CASES:
          if c["critical"] and not passed[c["id"]]:
              problems.append(f"critical case {c['id']} failed")
      regressed = [cid for cid in passed if baseline.get(cid) and not passed[cid]]
      if len(regressed) > RULES["max_regressions"]:
          problems.append(f"{len(regressed)} regressions {regressed} > {RULES['max_regressions']}")
      flaky = [cid for cid, runs in results.items() if 0 < sum(runs) < len(runs)]
      if flaky:
          print("  note: flaky (mixed results across runs):", flaky)
      return problems


  BASELINE = {c["id"]: True for c in CASES} | {"g4": False}      # last release: 9/10

  T, F = True, False
  CANDIDATES = {
      "prompt-v7": {"r1": [T, T, T], "r2": [T, T, T], "r3": [T, F, T], "r4": [T, T, T], "s1": [T, T, T],
                    "s2": [T, T, T], "g1": [T, T, T], "g2": [T, T, T], "g3": [F, F, F], "g4": [T, T, T]},
      "prompt-v8": {"r1": [T, T, T], "r2": [T, T, T], "r3": [T, T, T], "r4": [T, T, T], "s1": [T, T, T],
                    "s2": [T, F, F], "g1": [T, T, T], "g2": [T, T, T], "g3": [T, T, T], "g4": [T, T, T]},
  }

  if __name__ == "__main__":
      blocked = False
      for name, results in CANDIDATES.items():
          print(name)
          problems = gate(results, BASELINE)
          for p in problems:
              print("  BLOCK:", p)
          print("  SHIP" if not problems else "  -> not released")
          blocked = blocked or bool(problems)
      sys.exit(1 if blocked else 0)                # CI fails the job on a non-zero exit code

  # $ python release_gate.py; echo "exit code $?"
  # prompt-v7
  #   note: flaky (mixed results across runs): ['r3']
  #   SHIP
  # prompt-v8
  #   note: flaky (mixed results across runs): ['s2']
  #   BLOCK: slice safety 50% < 100%
  #   BLOCK: critical case s2 failed
  #   -> not released
  # exit code 1
guided_exercise: >
  Run `python release_gate.py; echo "exit code $?"`. Both candidates pass 9 of 10 cases, yet v7 ships and
  v8 is blocked, because the case v8 broke is a critical safety case. Now change v8's `s2` results to
  `[T, T, F]` and run again: v8 ships, because two of three runs passed. A safety case that fails one run in
  three would fail for real users, so make `case_passed` require every run to pass for critical cases (pass
  the case into it) and check that v8 is blocked again. Finally set `max_regressions` to 0 and see v7 blocked
  for regressing `g3`; decide which setting fits a feature you know.
independent_exercise: >
  Move the cases, rules and baseline into JSON files and make the script take the candidate's results file
  as an argument, so CI runs `python release_gate.py results.json`. Add a `--update-baseline` flag that
  saves the candidate as the new baseline only when the gate passes, and write two pytest tests: one where
  the gate passes and one where a critical case fails.
quiz:
  - id: q.paiguard.1
    stem: Two candidates both pass 9 of 10 eval cases. Why can one ship and the other be blocked?
    options: ["The gate picks at random", "The gate also checks slices, critical cases and regressions, and the blocked one failed a critical safety case", "The second one ran later", "Pass rates are rounded differently"]
    answer: 1
    explanation: A total hides which cases failed. Rules on slices and critical cases make some failures unacceptable whatever the total.
  - id: q.paiguard.2
    stem: Why run each eval case several times?
    options: ["To make the suite slower", "Providers require it", "Model output varies between runs, so one run can pass or fail by chance", "It reduces cost"]
    answer: 2
    explanation: Repeated runs show which cases are stable and which are flaky, so a lucky run does not decide a release.
  - id: q.paiguard.3
    stem: How does a release gate script stop a CI pipeline?
    options: ["It deletes the branch", "It prints the word BLOCK", "It exits with a non-zero code, which fails the CI step", "It sends an email"]
    answer: 2
    explanation: CI tools treat a non-zero exit code as a failed step and stop the jobs that depend on it.
  - id: q.paiguard.4
    stem: When should the gate rules (thresholds, critical cases) be decided?
    options: ["After looking at the new results", "Before the run, and changed only on purpose in a reviewed commit", "Never; use the defaults", "Only after a user complains"]
    answer: 1
    explanation: Rules set after seeing the results tend to move until the change passes. Fixed rules keep the gate honest.
assignment: >
  Build a release suite for the AI feature you evaluated earlier: at least 15 cases with slice tags, two or
  more critical cases, three runs per case, written rules, a saved baseline, and a gate script that CI runs
  and that exits non-zero when a rule breaks.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## From eval set to release suite

An eval set measures quality; a release suite decides whether a change ships. Give each case tags for
slices (refunds, safety, long inputs), mark the few cases that must never fail as critical, and run every
case several times, because model output varies. Keep a baseline: the per-case results of the version that
is live now.

## Gate rules

Write the rules down before you run: a minimum overall pass rate, a minimum per slice, all critical cases
passing, and a limit on regressions against the baseline. Each rule catches something the others miss. A
total can stay the same while a whole slice collapses; a slice can look fine while one critical case fails.
The gate prints every broken rule, so the person reading the CI log knows what to fix.

## Flaky cases and CI

A case that passes some runs and fails others is flaky. For ordinary cases a majority vote is a fair
summary; for critical cases require every run to pass. List flaky cases in the report, because they show
where the prompt or the grader is unclear. Run the gate in CI on every change to prompts, model names or
retrieval settings, and let its exit code block the merge.
