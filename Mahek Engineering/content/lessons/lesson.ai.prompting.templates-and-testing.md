---
id: lesson.ai.prompting.templates-and-testing
title: Prompt templates and testing prompts
type: text
track: ai-engineering
topics: [Prompt engineering]
est_min: 50
objectives:
  - Keep prompts in one module as named, versioned templates filled in by a function.
  - Use `string.Template.substitute` so a missing value fails loudly instead of reaching the model.
  - Unit-test prompt rendering and evaluation code with pytest and a fake model, at no cost.
  - Score a prompt on a small fixed set of cases with checks on properties, not exact wording.
prerequisites: [lesson.ai.prompting.clear-instructions-and-examples]
real_world: >
  Prompts change often: a new rule here, a better example there. Without tests, each change is a guess, and
  a typo can quietly send "$max_words" to the model for weeks. Teams keep prompts in versioned templates,
  test the code around them on every commit, and run a small evaluation set against the real model
  whenever a prompt changes.
visual: |
  prompts.py                      tests (every commit, free)        eval (when a prompt changes)
  ┌──────────────────────┐        ┌──────────────────────────┐      ┌───────────────────────────┐
  │ SUMMARY_VERSION = v2 │──────► │ rendering fills ticket   │      │ CASES: 3+ fixed tickets   │
  │ SUMMARY = Template() │        │ no "$" left behind       │      │ summarise() = real model  │
  │ summary_prompt(...)  │        │ missing value -> KeyError│      │ check(): length, mentions │
  └──────────────────────┘        │ evaluator with fake model│      │ score per version: 0.67…  │
                                  └──────────────────────────┘      └───────────────────────────┘
visual_alt: >
  prompts.py holds a version name, a Template and a function that fills it. Unit tests, run on every commit
  at no cost, check that the ticket is filled in, that no dollar placeholder remains, that a missing value
  raises KeyError, and that the evaluator works with a fake model. The evaluation, run when a prompt changes,
  sends fixed cases to the real model, checks length and required mentions, and records a score per prompt
  version.
visual_caption: Test the code around the prompt every time; measure the prompt itself whenever it changes.
references:
  - {resource: pytest-docs, role: primary, note: "Read 'How to use fixtures' and 'How to parametrize fixtures and test functions'."}
  - {resource: python-tutorial, role: secondary, note: "Read the 'Templating' part of 'Brief Tour of the Standard Library - Part II' for string.Template."}
  - {resource: yt-campusx-llm-evaluation, role: deep, note: "Optional: a longer look at evaluating LLM applications."}
walkthrough: |
  # prompts.py: every prompt the app sends lives here, with a version
  from string import Template

  SUMMARY_VERSION = "summary-v2"
  SUMMARY = Template("""Summarise the support ticket below for an on-call engineer.
  - Use at most $max_words words.
  - Start with the feature that is broken.
  - If the ticket describes no problem, reply exactly: NO_PROBLEM

  <ticket>
  $ticket
  </ticket>""")


  def summary_prompt(ticket: str, max_words: int = 40) -> str:
      # substitute() raises KeyError if a placeholder is missing, so a typo fails loudly
      return SUMMARY.substitute(ticket=ticket.strip(), max_words=max_words)


  # evaluate.py: score a summariser on a small, fixed set of cases
  CASES = [
      {"ticket": "Checkout button does nothing on Android since the update.", "must_mention": "checkout"},
      {"ticket": "Password reset email never arrives for gmail users.", "must_mention": "password"},
      {"ticket": "Just wanted to say thanks, the new app is great!", "expect_exact": "NO_PROBLEM"},
  ]


  def check(case: dict, summary: str, max_words: int = 40) -> list[str]:
      problems = []
      if len(summary.split()) > max_words:
          problems.append("too long")
      if "expect_exact" in case and summary.strip() != case["expect_exact"]:
          problems.append(f"expected {case['expect_exact']}")
      if "must_mention" in case and case["must_mention"] not in summary.lower():
          problems.append(f"does not mention {case['must_mention']}")
      return problems


  def evaluate(summarise, cases: list[dict] = CASES) -> float:
      passed = 0
      for case in cases:
          problems = check(case, summarise(case["ticket"]))
          if problems:
              print("FAIL", case["ticket"][:40], problems)
          else:
              passed += 1
      return passed / len(cases)


  # test_prompts.py    run with: pytest -q   (fast and free: no model call)
  import pytest

  from evaluate import evaluate
  from prompts import SUMMARY, summary_prompt


  def test_ticket_and_limit_are_filled_in():
      prompt = summary_prompt("  App crashes on login.  ", max_words=25)
      assert "<ticket>\nApp crashes on login.\n</ticket>" in prompt
      assert "at most 25 words" in prompt
      assert "$" not in prompt                     # no placeholder left behind


  def test_dollar_signs_in_the_ticket_are_safe():
      assert "refund of $5" in summary_prompt("I want a refund of $5.")


  def test_a_missing_value_fails_loudly():
      with pytest.raises(KeyError):
          SUMMARY.substitute(ticket="x")           # max_words forgotten


  def test_the_evaluator_catches_a_bad_summariser():
      def lazy(ticket: str) -> str:                # a fake model that always says the same thing
          return "NO_PROBLEM"
      assert evaluate(lazy) == pytest.approx(1 / 3)

  # $ pytest -q
  # ....                                    [100%]
  # 4 passed
guided_exercise: >
  Save the three files in one folder and run `pytest -q`: 4 tests pass. Then, in
  `test_a_missing_value_fails_loudly`, change `substitute` to `safe_substitute` and run again: the test fails
  with "DID NOT RAISE", because `safe_substitute` silently leaves `$max_words` in the text. Put it back.
  Finally write `run_eval.py`: a `summarise(ticket)` function that sends `summary_prompt(ticket)` as the user
  message to `claude-haiku-5-5` and returns the text, then
  `print(SUMMARY_VERSION, "score:", evaluate(summarise))`. Run it with your API key.
independent_exercise: >
  Add three harder cases to `CASES` (a ticket in capital letters, a very long ticket, a ticket with two
  problems) and a matching check for each. Change one rule in the prompt, bump `SUMMARY_VERSION` to
  `summary-v3`, run the evaluation for both versions and keep a short table of version and score in a
  `PROMPTS.md` file next to the code.
quiz:
  - id: q.prompt.5
    stem: Why use `Template.substitute` rather than `safe_substitute` for prompts?
    options: ["substitute is faster", "safe_substitute cannot handle numbers", "substitute raises KeyError when a value is missing, so a broken prompt never reaches the model", "substitute escapes HTML"]
    answer: 2
    explanation: safe_substitute leaves the placeholder in place without complaint, and the model then sees text like "$max_words".
  - id: q.prompt.6
    stem: The same prompt gives slightly different wording each run. What makes a good automated check for a summary?
    options: ["Check properties: word count, required mentions, an exact value only where the prompt demands one", "Compare it with one saved summary, character for character", "Ask a person to read every output on every commit", "Do not check model output at all"]
    answer: 0
    explanation: Property checks pass for every acceptable wording and fail for real problems.
  - id: q.prompt.7
    stem: What do the pytest tests in the walkthrough check, and what do they leave to the evaluation run?
    options: ["They check that the real model gives good summaries", "They check nothing useful because no model is called", "They replace the need for an evaluation set", "They check the code around the prompt (rendering, evaluator) with no model call; prompt quality is measured by running the evaluation against the real model"]
    answer: 3
    explanation: Unit tests are free and run on every commit. The evaluation costs a little and runs when a prompt changes.
  - id: q.prompt.8
    stem: Why give each prompt a version name such as `summary-v2`?
    options: ["The API requires it", "So scores, logs and bug reports can say exactly which prompt produced an output, and two versions can be compared", "It makes the prompt shorter", "It caches the prompt"]
    answer: 1
    explanation: Prompts are code. Versions let you compare scores and roll back a change that made results worse.
assignment: >
  Take the review classifier from the previous lesson. Move its prompt into `prompts.py` with a version,
  build an evaluation set of at least 15 labelled reviews (including injection attempts and borderline mixed
  reviews), report accuracy and the failing cases, and add unit tests for `build_messages` and `parse_label`.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Prompts are code

Keep every prompt in one module, give it a name and a version, and fill it in with a small function. Then
the rest of the app never builds prompt strings by hand, a change shows up in code review, and logs can
record which version produced each answer. `string.Template` uses `$name` placeholders, and `substitute()`
raises `KeyError` when one is missing. Values are inserted as plain text, so a `$5` inside a ticket is safe.

## Test the code around the prompt

Some things can be checked without a model at all: the template fills in every value, no placeholder is left
behind, the input sits inside its delimiters, the parser handles odd replies. These pytest tests cost
nothing and run on every commit. To test code that calls the model, pass in a fake function that returns a
fixed reply, as the `lazy` summariser does.

## Measure the prompt itself

Prompt quality can only be measured against the real model. Keep a small, fixed evaluation set of inputs
with **checks on properties** (length, required words, an exact value where the prompt demands one)
rather than exact wording, since replies vary from run to run. Run it whenever a prompt changes, record the
score next to the prompt version, and add every bug you meet in production as a new case.
