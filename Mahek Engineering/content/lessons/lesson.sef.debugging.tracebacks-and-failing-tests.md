---
id: lesson.sef.debugging.tracebacks-and-failing-tests
title: Reading tracebacks and reproducing a bug with a failing test
type: text
track: python
topics: [Python foundations, Testing]
est_min: 45
objectives:
  - Read a Python traceback from the bottom up and find the exception type, the message and the line in your own code that failed.
  - Turn a bug report into the smallest failing test that reproduces it, before changing any code.
  - Fix the bug, watch the test pass, and keep the test as a guard against the bug coming back.
prerequisites: [lesson.sef.testing.pytest-basics]
real_world: >
  Production errors usually arrive as a traceback in a log, or a message like "the report crashes on the new
  file". Engineers who read the traceback carefully and reproduce the bug in a test first fix it faster, prove
  that the fix works, and never see the same bug again because the test stays in the suite.
visual: |
  Traceback (most recent call last):           read this way ▲
    File "main.py", line 6, in <module>        3. who called it (the start of the chain)
      print(average_by_user(lines))
    File "stats.py", line 9, in average_by_user  2. the caller, one level up
      name, amount = parse_line(line)
    File "stats.py", line 2, in parse_line     1. where it broke: file, line, function
      name, amount = line.split(",")
  ValueError: not enough values to unpack (expected 2, got 1)   ◄── START HERE: type and message

  bug report ──► failing test (red) ──► smallest fix ──► test passes (green) ──► keep the test
visual_alt: >
  A traceback is shown with arrows saying how to read it. Start at the last line, the exception type and
  message: ValueError, not enough values to unpack, expected 2, got 1. Then go up: the deepest frame is
  stats.py line 2 in parse_line, where the error happened; above it, stats.py line 9 in average_by_user called
  parse_line; at the top, main.py line 6 started the chain. Below, the workflow: bug report, then a failing
  test, then the smallest fix, then the test passes, then keep the test.
visual_caption: Start at the bottom line, then walk up the frames until you reach code you own.
references:
  - {resource: python-tutorial, role: primary, note: "Read chapter 8, 'Errors and Exceptions'."}
  - {resource: pytest-docs, role: secondary, note: "Read 'How to write and report assertions in tests', in particular the part on asserting that exceptions are raised."}
walkthrough: |
  # Run on Python 3.13 with pytest 9.2.0. Paths are shortened; yours will differ.

  # stats.py
  def parse_line(line: str) -> tuple[str, float]:
      name, amount = line.split(",")
      return name.strip(), float(amount)


  def average_by_user(lines: list[str]) -> dict[str, float]:
      amounts: dict[str, list[float]] = {}
      for line in lines:
          name, amount = parse_line(line)
          amounts.setdefault(name, []).append(amount)
      return {name: sum(v) / len(v) for name, v in amounts.items()}

  # main.py
  from pathlib import Path

  from stats import average_by_user

  lines = Path("payments.csv").read_text().split("\n")
  print(average_by_user(lines))

  # payments.csv holds three lines, and like most text files it ends with a newline:
  #   asha,10
  #   ben,4
  #   asha,20
  $ python3 main.py
  Traceback (most recent call last):
    File "/home/you/report/main.py", line 6, in <module>
      print(average_by_user(lines))
            ~~~~~~~~~~~~~~~^^^^^^^
    File "/home/you/report/stats.py", line 9, in average_by_user
      name, amount = parse_line(line)
                     ~~~~~~~~~~^^^^^^
    File "/home/you/report/stats.py", line 2, in parse_line
      name, amount = line.split(",")
      ^^^^^^^^^^^^
  ValueError: not enough values to unpack (expected 2, got 1)

  # Reading it: line.split(",") returned ONE item, so some line has no comma.
  # Hypothesis: the trailing newline makes split("\n") produce a final empty string "".
  # Reproduce that in a test, without files, before touching the code.

  # test_stats.py
  from stats import average_by_user


  def test_averages_per_user():
      assert average_by_user(["asha,10", "ben,4", "asha,20"]) == {"asha": 15.0, "ben": 4.0}


  def test_blank_last_line_is_ignored():
      # Reproduces the crash: a file that ends with "\n" splits into a final "".
      assert average_by_user(["asha,10", "ben,4", ""]) == {"asha": 10.0, "ben": 4.0}

  $ pytest -q
  .F                                                                       [100%]
  ...
  line = ''

      def parse_line(line: str) -> tuple[str, float]:
  >       name, amount = line.split(",")
          ^^^^^^^^^^^^
  E       ValueError: not enough values to unpack (expected 2, got 1)

  stats.py:2: ValueError
  =========================== short test summary info ============================
  FAILED test_stats.py::test_blank_last_line_is_ignored - ValueError: not enoug...
  1 failed, 1 passed in 0.02s

  # pytest even shows the argument: line = ''. The hypothesis is confirmed. The smallest fix,
  # in average_by_user:
      for line in lines:
          if not line.strip():          # the fix: skip blank lines
              continue
          name, amount = parse_line(line)

  $ pytest -q
  ..                                                                       [100%]
  2 passed in 0.01s
  $ python3 main.py
  {'asha': 15.0, 'ben': 4.0}
guided_exercise: >
  Create the files, run `python3 main.py`, and before reading further write down three things from the
  traceback: the exception type, the deepest file and line, and the line of `main.py` that started it. Then
  add `test_blank_last_line_is_ignored`, run `pytest -q`, and confirm it fails with the same `ValueError`.
  Only then apply the fix and see both tests pass and `main.py` print `{'asha': 15.0, 'ben': 4.0}`.
independent_exercise: >
  A new file contains the line `ben,four`. Write a failing test first: `parse_line("ben,four")` currently
  raises `ValueError: could not convert string to float: 'four'`, which does not say which line was bad. Change
  `average_by_user` so that a bad line raises `ValueError` with the line number in the message, using
  `raise ValueError(...) from err`. Use `pytest.raises(ValueError, match="line 2")` in the test. Run the
  script on the bad file and find the sentence `The above exception was the direct cause of the following
  exception` that links the two tracebacks.
quiz:
  - id: q.debugf.1
    stem: Where should you start reading a Python traceback?
    options: ["The first line, Traceback (most recent call last)", "The last line: the exception type and message, then the frames just above it", "The middle frame", "Only the line that mentions main.py"]
    answer: 1
    explanation: The last line says what went wrong. The frame just above it says where; the frames above that say who called it.
  - id: q.debugf.2
    stem: "A traceback ends with `AttributeError: 'NoneType' object has no attribute 'strip'`. What is the most likely cause?"
    options: ["The str class has no strip method", "Python is out of memory", "strip needs an argument", "A variable you expected to hold a string holds None, for example because a function returned nothing or a lookup found nothing"]
    answer: 3
    explanation: Look for where that value came from. Functions that end without return and dict.get on a missing key both give None.
  - id: q.debugf.3
    stem: Why write a failing test that reproduces a bug before fixing it?
    options: ["It proves you understood the cause, shows the fix works when it turns green, and stops the bug from returning unnoticed", "It is required by pytest", "Tests make the code run faster", "So the bug report can be closed without a fix"]
    answer: 0
    explanation: Red first means the test really detects the bug. A test that was never red might not test anything.
  - id: q.debugf.4
    stem: "The traceback's deepest frame is inside a library, such as `json/decoder.py`. What should you do first?"
    options: ["Edit the library file", "Walk up the frames to the last line in your own code, and check what you passed to the library", "Reinstall Python", "Ignore the error"]
    answer: 1
    explanation: Libraries are rarely wrong. The usual cause is the input your code handed them, so start at your own frame.
assignment: >
  Collect one real traceback from your own work (or force one by passing bad input to a script you wrote).
  Write the three facts - exception, deepest frame, first frame in your code - as a comment, write the
  smallest failing test that reproduces it, fix it, and keep the test. Commit the test and the fix together
  with a message that describes the bug.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## How to read a traceback

Read from the bottom. The last line is the exception type and its message, such as `ValueError: not enough
values to unpack (expected 2, got 1)`. The frame just above it is where the error was raised: file, line
number, function and the source line, with `^` marks under the part that failed. Each frame higher up is the
caller of the one below, back to the start of the program. If the deepest frames are inside a library, walk
up to the last frame in your own code: that is usually where the bad value came from.

## Reproduce before you fix

Form a hypothesis from the traceback ("some line has no comma"), then prove it with the smallest failing
test you can write: plain values instead of files, one function instead of the whole program. Run it and see
it fail with the same error. A test you never saw fail might not test the bug at all.

## Fix, then keep the test

Make the smallest change that turns the test green, then run the whole suite to check nothing else broke.
Keep the test: it documents the bug and stops it from coming back. When you wrap an error in a clearer one,
use `raise NewError(...) from err` so the original traceback is kept.
