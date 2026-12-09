---
id: lesson.sef.debugging.pdb-and-logging
title: Debugging with breakpoint(), pdb and logging
type: text
track: python
topics: [Python foundations, Testing]
est_min: 50
objectives:
  - Pause a program with `breakpoint()` and inspect it with the pdb commands `p`, `ll`, `n`, `s`, `c` and `q`.
  - Open the debugger at a failing test with `pytest --pdb`, and switch breakpoints off with `PYTHONBREAKPOINT=0`.
  - Replace debugging prints with the `logging` module - a named logger, levels and one `basicConfig` call - and check a log message in a test with `caplog`.
prerequisites: [lesson.sef.debugging.tracebacks-and-failing-tests]
real_world: >
  Not every bug crashes. Wrong totals, a discount that is too small, a request that is silently skipped: for
  these you need to see the values while the code runs. Locally a debugger shows you everything at one
  moment. On a server you cannot pause anything, so you rely on the log messages the code already writes.
visual: |
  order_total([(50.0, 2)], "SAVE10")  expected 90.0, got 99.9
       │
       ▼  breakpoint()  ── program pauses ──►  (Pdb) p subtotal     ──► 100.0
                                               (Pdb) p coupon       ──► {'percent': 0.1}   ◄── a fraction!
                                               (Pdb) n              ──► run one line
                                               (Pdb) p subtotal     ──► 99.9    (0.1 / 100 = 0.001)
                                               (Pdb) c              ──► carry on

  logging levels:  DEBUG < INFO < WARNING < ERROR < CRITICAL
  basicConfig(level=INFO) ──► shows INFO and above, hides DEBUG
visual_alt: >
  A call to order_total with one 50.0 item twice and the coupon SAVE10 should return 90.0 but returns 99.9. A
  breakpoint pauses the program, and pdb commands inspect it: p subtotal shows 100.0, p coupon shows percent
  0.1, which is a fraction, n runs one line, p subtotal now shows 99.9 because 0.1 divided by 100 is 0.001, and
  c continues. Below, the logging levels in order: DEBUG, INFO, WARNING, ERROR, CRITICAL. basicConfig with level
  INFO shows INFO and above and hides DEBUG.
visual_caption: The debugger shows values at one moment; logs record them every time the code runs.
references:
  - {resource: python-tutorial, role: primary, note: "Read section 11.5, 'Logging', in 'Brief Tour of the Standard Library - Part II'."}
  - {resource: pytest-docs, role: secondary, note: "Read 'How to handle test failures' for --pdb, and 'How to manage logging' for caplog."}
  - {resource: missing-semester, role: optional, note: "The 2020 lecture 'Debugging and Profiling' covers debuggers and logging with more examples."}
walkthrough: |
  # Run on Python 3.13 with pytest 9.2.0. Paths are shortened; yours will differ.

  # checkout.py  (buggy: SAVE10 should take 10% off 100.00, giving 90.0)
  import logging

  logger = logging.getLogger(__name__)

  COUPONS = {"SAVE10": {"percent": 0.1}}   # loaded from a config file somewhere


  def order_total(items: list[tuple[float, int]], code: str | None = None) -> float:
      subtotal = sum(price * qty for price, qty in items)
      if code:
          coupon = COUPONS[code]
          breakpoint()                      # pause here and look around
          subtotal -= subtotal * coupon["percent"] / 100
      logger.info("subtotal=%.2f code=%s", subtotal, code)
      return round(subtotal, 2)


  if __name__ == "__main__":
      print(order_total([(50.0, 2)], code="SAVE10"))   # expected 90.0

  $ python3 checkout.py
  > /home/you/shop/checkout.py(12)order_total()
  -> breakpoint()                      # pause here and look around
  (Pdb) p subtotal
  100.0
  (Pdb) p coupon
  {'percent': 0.1}
  (Pdb) n
  > /home/you/shop/checkout.py(13)order_total()
  -> subtotal -= subtotal * coupon["percent"] / 100
  (Pdb) n
  > /home/you/shop/checkout.py(14)order_total()
  -> logger.info("subtotal=%.2f code=%s", subtotal, code)
  (Pdb) p subtotal
  99.9
  (Pdb) c
  99.9
  # Found it: the config stores 0.1 (a fraction) but the code divides by 100 again.
  # (On Python 3.12 and older, pdb stops on the line AFTER breakpoint() instead.)

  $ PYTHONBREAKPOINT=0 python3 checkout.py     # breakpoints switched off, runs straight through
  99.9

  # The fixed checkout.py: no breakpoint, correct maths, and logging instead of prints.
  # (The imports, logger and COUPONS lines at the top stay the same.)
  def order_total(items: list[tuple[float, int]], code: str | None = None) -> float:
      subtotal = sum(price * qty for price, qty in items)
      if code:
          coupon = COUPONS.get(code)
          if coupon is None:
              logger.warning("unknown coupon code %r, charging full price", code)
          else:
              subtotal -= subtotal * coupon["percent"]
      logger.debug("subtotal=%.2f code=%s", subtotal, code)
      return round(subtotal, 2)


  if __name__ == "__main__":
      logging.basicConfig(level=logging.DEBUG, format="%(levelname)s %(name)s: %(message)s")
      print(order_total([(50.0, 2)], code="SAVE10"))
      print(order_total([(50.0, 2)], code="SAVE99"))

  $ python3 checkout.py
  DEBUG __main__: subtotal=90.00 code=SAVE10
  90.0
  WARNING __main__: unknown coupon code 'SAVE99', charging full price
  DEBUG __main__: subtotal=100.00 code=SAVE99
  100.0

  # test_checkout.py
  import logging

  from checkout import order_total


  def test_coupon_takes_ten_percent_off():
      assert order_total([(50.0, 2)], code="SAVE10") == 90.0


  def test_unknown_coupon_is_logged(caplog):
      with caplog.at_level(logging.WARNING):
          assert order_total([(50.0, 2)], code="SAVE99") == 100.0
      assert "unknown coupon code 'SAVE99'" in caplog.text

  $ pytest -q
  ..                                                                       [100%]
  2 passed in 0.01s

  # When a test fails, pytest --pdb opens the debugger at the failing line of the test:
  $ pytest -q --pdb
  ...
  >>>>>>>>>>>>>>>>>> PDB post_mortem (IO-capturing turned off) >>>>>>>>>>>>>>>>>>>
  > /home/you/shop/test_checkout.py(7)test_coupon_takes_ten_percent_off()
  -> assert order_total([(50.0, 2)], code="SAVE10") == 85.0
  (Pdb)
guided_exercise: >
  Save the buggy `checkout.py` and run it. At the `(Pdb)` prompt type `p subtotal`, `p coupon`, `n`, `n`,
  `p subtotal` and `c`, and check you see 100.0, `{'percent': 0.1}` and finally 99.9. Then run it with
  `PYTHONBREAKPOINT=0` and see that it no longer pauses. Apply the fix, run the fixed script, and see the DEBUG
  and WARNING lines. Change the level in `basicConfig` to `logging.INFO`: the DEBUG lines disappear and the
  WARNING line stays.
independent_exercise: >
  Add a `ll` and a `w` (where) to your pdb session and explain in one sentence what each printed. Then make
  `test_coupon_takes_ten_percent_off` fail on purpose (expect 85.0), run `pytest -q --pdb`, and at the prompt
  type `p order_total([(50.0, 2)], code="SAVE10")` to see the real value; quit with `q`. Finally, call the fixed
  `order_total` with an unknown code from a fresh `python3 -c` without any `basicConfig` and notice that the
  warning is still printed (without the level prefix) while debug messages are not.
quiz:
  - id: q.debugf.5
    stem: At a `(Pdb)` prompt, which command runs the current line and stops at the next line in the same function?
    options: ["c", "n", "q", "p"]
    answer: 1
    explanation: n (next) runs one line, stepping over calls. s steps into a call, c continues to the next breakpoint, q quits.
  - id: q.debugf.6
    stem: "You left a `breakpoint()` in the code and the CI job hangs. What is the quickest safe way to run the code without pausing, while you remove it?"
    options: ["Set PYTHONBREAKPOINT=0 in the environment", "Delete pdb from the Python installation", "Run with python -O", "Add a try/except around it"]
    answer: 0
    explanation: PYTHONBREAKPOINT=0 makes every breakpoint() call do nothing. Still remove the line before you commit.
  - id: q.debugf.7
    stem: "With `logging.basicConfig(level=logging.INFO)`, which calls produce output?"
    options: ["Only logger.info", "All of them, including debug", "logger.info, logger.warning, logger.error and logger.critical, but not logger.debug", "Only logger.error"]
    answer: 2
    explanation: The level is a minimum. Messages at that level or higher are shown; lower ones are dropped.
  - id: q.debugf.8
    stem: Why prefer `logger.info(...)` over `print(...)` for messages about what a backend did?
    options: ["Logs carry a level and the logger name, can be switched up or down without code changes, and go wherever the app's log handler sends them", "print is slower", "print does not work on servers", "logging encrypts the message"]
    answer: 0
    explanation: On a server you cannot attach a debugger; the logs are your record of what happened, so they need levels and structure.
assignment: >
  Take a script of yours that uses `print` for progress or debugging. Replace the prints with a module-level
  `logger = logging.getLogger(__name__)` and suitable levels (debug for detail, info for milestones, warning
  for odd but handled cases), configure logging once in the `if __name__ == "__main__":` block, and add one
  test with `caplog` that checks a warning is logged.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Pausing with breakpoint()

Write `breakpoint()` where you want to stop and run the program normally. At the `(Pdb)` prompt: `p expr`
prints a value, `ll` lists the current function, `n` runs the next line, `s` steps into a call, `w` shows the
call stack, `c` continues and `q` quits. You can also type any Python expression. `pytest --pdb` opens the
debugger where a test failed, and `PYTHONBREAKPOINT=0` turns every `breakpoint()` off. Never commit one.

## Logging instead of print

Create one logger per module with `logger = logging.getLogger(__name__)`, then call `logger.debug`, `info`,
`warning`, `error`, or `logger.exception` inside an `except` block to include the traceback. Pass values as
arguments (`"subtotal=%.2f", subtotal`) instead of building the string yourself. Configure output once, at
the program's entry point, with `logging.basicConfig(level=..., format=...)`; library modules only create
loggers.

## Which tool when

Use the debugger when you can reproduce the bug on your machine and need to look at many values at one
moment. Use logs for what happens on servers, in background jobs and in rare cases you cannot reproduce. Once
you know the cause, write a failing test, as in the previous lesson, and check important log messages with
pytest's `caplog` fixture.
