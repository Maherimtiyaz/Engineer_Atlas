---
id: lesson.sef.testing.pytest-basics
title: pytest basics - test functions, assertions and reading a failure
type: text
track: python
topics: [Testing]
est_min: 45
objectives:
  - Write test functions in a `test_*.py` file and run them with `pytest`, `-q`, `-v`, `-k` and `-x`.
  - Check results with plain `assert`, compare floats with `pytest.approx` and check errors with `pytest.raises`.
  - Read a pytest failure report and find the failing line, the actual value and the expected value.
prerequisites: [lesson.sef.shell.processes-env-scripts]
real_world: >
  Every change to a backend can break something that used to work. A test suite runs the important cases in
  under a second, so you find out before your users do. Code review, CI and refactoring all depend on tests,
  and almost every Python team uses pytest to write and run them.
visual: |
  test_pricing.py                          pytest
  ───────────────                          ──────
  def test_ten_percent_off():      ──►  1. find files named test_*.py
      assert apply_discount(200, 10)    2. find functions named test_*
             == 180.0                    3. call each one
                                        4. no exception      ──►  .  (passed)
                                           AssertionError    ──►  F  (failed: show the values)
                                           other exception   ──►  F  (failed: show the traceback)
visual_alt: >
  On the left, a file test_pricing.py holds a function test_ten_percent_off that asserts apply_discount(200,
  10) equals 180.0. On the right, pytest's steps: find files named test_*.py, find functions named test_*, call
  each one. If the function returns without an exception, pytest prints a dot for passed. If an assert fails
  or any other exception escapes, pytest prints F and shows the values or the traceback.
visual_caption: A test is a function that raises if something is wrong; pytest finds, runs and reports them.
references:
  - {resource: pytest-docs, role: primary, note: "Read 'Get Started', then the how-to guide 'How to write and report assertions in tests'."}
  - {resource: cs50p, role: secondary, note: "Lecture 5, 'Unit Tests', introduces assert and pytest step by step."}
walkthrough: |
  # Run on Python 3.13 with pytest 9.2.0. Install pytest in a virtual environment first:
  #   python3 -m venv .venv && . .venv/bin/activate && python -m pip install pytest

  # pricing.py
  def apply_discount(price: float, percent: float) -> float:
      """Return price reduced by percent, rounded to 2 decimal places."""
      if not 0 <= percent <= 100:
          raise ValueError(f"percent must be between 0 and 100, got {percent}")
      return round(price * (1 - percent / 100), 2)


  def split_bill(total: float, people: int) -> list[float]:
      """Split total into equal shares; the first share absorbs any rounding cents."""
      share = round(total / people, 2)
      shares = [share] * people
      shares[0] = round(total - share * (people - 1), 2)
      return shares

  # test_pricing.py
  import pytest

  from pricing import apply_discount, split_bill


  def test_ten_percent_off():
      assert apply_discount(200.0, 10) == 180.0


  def test_zero_percent_changes_nothing():
      assert apply_discount(59.99, 0) == 59.99


  def test_percent_above_100_is_rejected():
      with pytest.raises(ValueError, match="between 0 and 100"):
          apply_discount(100.0, 150)


  def test_shares_add_up_to_the_total():
      shares = split_bill(100.0, 3)
      assert shares == [33.34, 33.33, 33.33]
      assert sum(shares) == pytest.approx(100.0)

  # In the folder that holds both files:
  $ pytest -q
  ....                                                                     [100%]
  4 passed in 0.04s

  $ pytest -q -k percent          # only tests whose name contains "percent"
  ...                                                                      [100%]
  3 passed, 1 deselected in 0.01s

  # Now break split_bill: comment out the line "shares[0] = ...". Run again:
  $ pytest -q
  ...F                                                                     [100%]
  =================================== FAILURES ===================================
  _______________________ test_shares_add_up_to_the_total ________________________

      def test_shares_add_up_to_the_total():
          shares = split_bill(100.0, 3)
  >       assert shares == [33.34, 33.33, 33.33]
  E       assert [33.33, 33.33, 33.33] == [33.34, 33.33, 33.33]
  E
  E         At index 0 diff: 33.33 != 33.34
  E         Use -v to get more diff

  test_pricing.py:21: AssertionError
  =========================== short test summary info ============================
  FAILED test_pricing.py::test_shares_add_up_to_the_total - assert [33.33, 33.3...
  1 failed, 3 passed in 0.01s
guided_exercise: >
  Create the two files and run `pytest -q` (4 passed). Comment out the `shares[0] = ...` line in `split_bill`
  and run again: one test fails, and the report shows `At index 0 diff: 33.33 != 33.34`, which is the lost
  cent. Restore the line. Then run `pytest -q -x` and `pytest -v` and compare what each prints.
independent_exercise: >
  Add three tests for `apply_discount`: a negative percent is rejected with `ValueError`, exactly 100 percent
  gives `0.0`, and 15 percent off 19.99 gives the value you work out by hand. Then write a test that uses
  `pytest.raises(ValueError)` around `apply_discount(10, 50)`, run it, and read the `DID NOT RAISE ValueError`
  failure: that is what you see when the code does not raise the error a test expects.
quiz:
  - id: q.sectest.1
    stem: You save a test as `checks.py` with a function `test_total()`, then run `pytest` in that folder. What happens?
    options: ["The test runs, because the function name starts with test_", "pytest does not collect it, because by default it only looks in files named test_*.py or *_test.py", "pytest raises a syntax error", "The test runs twice"]
    answer: 1
    explanation: Test discovery needs both a matching file name and a matching function name. Rename the file to `test_checks.py`.
  - id: q.sectest.2
    stem: Why does `assert 0.1 + 0.2 == 0.3` fail, and what should the test use instead?
    options: ["Python has a bug in addition; use integers only", "assert cannot compare floats; use `assertEqual`", "Floats are stored in binary, so the sum is 0.30000000000000004; compare with `pytest.approx(0.3)`", "It does not fail"]
    answer: 2
    explanation: Most decimal fractions cannot be stored exactly. `pytest.approx` compares within a small tolerance.
  - id: q.sectest.3
    stem: "What does `with pytest.raises(ValueError, match=\"between 0 and 100\"):` check?"
    options: ["That the block raises no error", "That the block raises ValueError and the error message contains a match for the pattern", "That the block returns a ValueError object", "That any exception is raised"]
    answer: 1
    explanation: The test fails with `DID NOT RAISE` if nothing is raised, and fails if the message does not match. `match` is a regular expression searched in the message.
  - id: q.sectest.4
    stem: "In a pytest failure report, what does the line starting with `>` show?"
    options: ["The line of the test where the failure happened", "The fixed version of the code", "The slowest test", "A suggestion from pytest"]
    answer: 0
    explanation: The `>` marks the failing line, and the `E` lines below it show the values pytest compared.
assignment: >
  Pick a small pure function you have written before (a parser, a price or date calculation). Write at least
  five tests for it: two normal cases, one edge case (empty input, zero, a boundary value) and one error case
  with `pytest.raises`. Break the function on purpose once and check that at least one test fails.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What a test is

A test is a function whose name starts with `test_`, in a file whose name starts with `test_`. It calls your
code and uses `assert` to state what must be true. If the function finishes, the test passes. If an `assert`
fails or any exception escapes, it fails. pytest finds these functions, runs each one on its own, and prints
a dot for a pass and an `F` for a failure. Useful options: `-q` (quiet), `-v` (one line per test), `-k word`
(only tests whose name matches), `-x` (stop at the first failure).

## Assertions that say exactly what went wrong

Use a plain `assert a == b`. pytest rewrites asserts so that a failure prints both values and, for lists and
dicts, where they differ. Floats are stored in binary, so `0.1 + 0.2` is `0.30000000000000004`; compare them
with `pytest.approx`. To check that bad input is refused, put the call inside `with pytest.raises(SomeError):`
and add `match=` when the message matters.

## Reading a failure

Read the report from the `>` line: that is the line of the test that failed. The `E` lines below it show the
actual value on the left and the expected value on the right. The last line, `test_file.py:21`, gives the
file and line number. A good test name, such as `test_shares_add_up_to_the_total`, tells you which behaviour
broke before you read any code.
