---
id: lesson.sef.testing.test-doubles-and-what-to-test
title: Test doubles, monkeypatch and deciding what to test
type: text
track: python
topics: [Testing]
est_min: 55
objectives:
  - Replace slow or unpredictable parts (network, clock, environment, email) with stubs, fakes and mocks.
  - Use pytest's `monkeypatch` to swap a function or an environment variable for one test only.
  - Check an interaction with `unittest.mock.Mock` and `assert_called_once_with`, and pass dependencies in as arguments so code is easy to test.
  - Choose what to test - behaviour, boundaries and error paths - and what not to.
prerequisites: [lesson.sef.testing.fixtures-and-parametrize]
real_world: >
  Backend code talks to payment providers, email services, LLM APIs and the clock. A test that really calls
  them is slow, costs money, fails when the network is down and gives a different answer tomorrow. Test
  doubles keep the suite fast and repeatable, and deciding what to test keeps it small enough that people
  actually run it.
visual: |
  production                              test
  ──────────                              ────
  price_in(10, "EUR")                     price_in(10, "EUR")
     └─► fetch_rate("EUR") ──► network       └─► stub: lambda currency: 0.5    (monkeypatch.setattr)

  api_url() ──► os.environ["RATES_URL"]   api_url() ──► "http://localhost:9000"  (monkeypatch.setenv)

  is_happy_hour()       ──► datetime.now()     is_happy_hour(datetime(2026, 1, 1, 17, 30))  (pass it in)

  confirm_order(42, email, Mailer())      confirm_order(42, email, Mock(spec=Mailer))
     └─► sends a real email                 └─► mailer.send.assert_called_once_with(...)
visual_alt: >
  Four rows compare production with a test. In production, price_in calls fetch_rate, which goes to the
  network; in the test, monkeypatch.setattr swaps fetch_rate for a stub that returns 0.5. api_url reads the
  RATES_URL environment variable; the test sets it with monkeypatch.setenv. is_happy_hour reads the clock;
  the test passes in a fixed datetime instead. confirm_order sends a real email with a Mailer; the test passes
  a Mock with the Mailer spec and checks that send was called once with the right arguments.
visual_caption: Replace what is slow or unpredictable at a clear seam, and assert on results where you can.
references:
  - {resource: pytest-docs, role: primary, note: "Read 'How to monkeypatch/mock modules and environments'."}
  - {resource: python-tutorial, role: secondary, note: "Background only: the tutorial explains modules and namespaces, which is why monkeypatch.setattr on a module works."}
walkthrough: |
  # Run on Python 3.13 with pytest 9.2.0. unittest.mock is part of the standard library.

  # orders.py
  import json
  import os
  import urllib.request
  from datetime import datetime


  def api_url() -> str:
      return os.environ.get("RATES_URL", "https://rates.example.com")


  def fetch_rate(currency: str) -> float:
      """Real network call. Slow, can fail, and the answer changes every day."""
      with urllib.request.urlopen(f"{api_url()}/rates/{currency}", timeout=5) as resp:
          return float(json.load(resp)["rate"])


  def price_in(amount: float, currency: str) -> float:
      return round(amount * fetch_rate(currency), 2)


  def is_happy_hour(now: datetime | None = None) -> bool:
      now = now or datetime.now()
      return 17 <= now.hour < 19


  class Mailer:
      def send(self, to: str, subject: str) -> None:
          raise RuntimeError("would send a real email")


  def confirm_order(order_id: int, email: str, mailer: Mailer) -> None:
      mailer.send(to=email, subject=f"Order {order_id} confirmed")

  # test_orders.py
  from datetime import datetime
  from unittest.mock import Mock

  import orders
  from orders import Mailer, confirm_order, is_happy_hour, price_in


  def test_price_in_uses_the_rate(monkeypatch):
      # Replace the network call with a stub that returns a fixed rate.
      monkeypatch.setattr(orders, "fetch_rate", lambda currency: 0.5)
      assert price_in(10.0, "EUR") == 5.0


  def test_api_url_reads_the_environment(monkeypatch):
      monkeypatch.setenv("RATES_URL", "http://localhost:9000")
      assert orders.api_url() == "http://localhost:9000"


  def test_api_url_default(monkeypatch):
      monkeypatch.delenv("RATES_URL", raising=False)
      assert orders.api_url() == "https://rates.example.com"


  def test_happy_hour_with_a_fixed_clock():
      # No patching needed: the function lets the caller pass the time in.
      assert is_happy_hour(datetime(2026, 1, 1, 17, 30)) is True
      assert is_happy_hour(datetime(2026, 1, 1, 19, 0)) is False


  def test_confirm_order_sends_one_email():
      mailer = Mock(spec=Mailer)
      confirm_order(42, "sam@example.com", mailer)
      mailer.send.assert_called_once_with(to="sam@example.com", subject="Order 42 confirmed")

  $ pytest -q
  .....                                                                    [100%]
  5 passed in 0.04s

  # Why spec=Mailer? A plain Mock accepts any attribute, even a typo such as mailer.sned(...).
  # Mock(spec=Mailer) only allows what Mailer really has:
  Mock(spec=Mailer).sned("x")   # raises AttributeError: Mock object has no attribute 'sned'
  Mock().sned("x")              # no error: the typo goes unnoticed
guided_exercise: >
  Build both files and run `pytest -q` (5 passed). Change the subject in `confirm_order` to
  `f"Order #{order_id} confirmed"` and run again. The mock test fails with `expected call not found`, and
  the report shows `Expected: send(... subject='Order 42 confirmed')` next to
  `Actual: send(... subject='Order #42 confirmed')`. Undo the change. Note that `monkeypatch` undid its own
  changes after each test, so `RATES_URL` and `fetch_rate` are back to normal for the next test.
independent_exercise: >
  Test `fetch_rate` itself without the network. Use `monkeypatch.setenv` to set `RATES_URL` to
  `http://test`, and `monkeypatch.setattr(orders.urllib.request, "urlopen", fake_urlopen)` where
  `fake_urlopen(url, timeout)` records the URL it was given and returns `io.BytesIO(b'{"rate": 0.9}')`.
  Assert that the result is 0.9 and that the recorded URL is `http://test/rates/EUR`. Then write down one
  thing this test cannot catch that only a real call would.
quiz:
  - id: q.sectest.9
    stem: A test calls a real currency-rate API. What is the main problem?
    options: ["Nothing; real calls are always better", "It is slow, can fail when the network is down, and the expected value changes over time, so the test is not repeatable", "pytest cannot make network calls", "It uses too much memory"]
    answer: 1
    explanation: A good unit test gives the same result every run. Swap the network call for a stub, and keep a few separate checks for the real integration.
  - id: q.sectest.10
    stem: "What does `monkeypatch.setattr(orders, \"fetch_rate\", lambda currency: 0.5)` do?"
    options: ["Edits orders.py on disk", "Replaces fetch_rate in every module for the whole test run", "Replaces orders.fetch_rate with the lambda for this test only, and restores the original afterwards", "Deletes fetch_rate"]
    answer: 2
    explanation: monkeypatch records the original and puts it back after the test, so tests cannot leak changes into each other.
  - id: q.sectest.11
    stem: "`is_happy_hour(now=None)` uses `datetime.now()` only when no time is passed in. Why does this make it easy to test?"
    options: ["It makes the function faster", "The test can pass a fixed datetime, so no patching of the clock is needed", "datetime.now() cannot be called in tests", "It hides the bug"]
    answer: 1
    explanation: Passing a dependency in as an argument (dependency injection) is the simplest test seam there is.
  - id: q.sectest.12
    stem: Which test is most worth writing for a `shipping_cost(total)` function?
    options: ["A test that the function contains an if statement", "A test that checks a private helper variable's name", "Tests of the result for totals just below, exactly at and above the free-shipping limit", "A test that Python's round() works"]
    answer: 2
    explanation: Test behaviour that callers depend on, especially at boundaries. Tests tied to how the code is written break on every refactor without catching bugs.
assignment: >
  Find a function in one of your projects that reads the time, an environment variable, a file or the
  network. Refactor it so the dependency can be passed in or patched, then write tests for its normal case,
  one edge case and one failure case (for example the API returning an error) without touching the real
  dependency. Write one sentence in a comment about what is still untested.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Test doubles

A test double stands in for a real dependency. A **stub** returns a fixed answer (`lambda currency: 0.5`).
A **fake** is a small working version, such as an in-memory store instead of a database. A **mock** also
records how it was called, so the test can check it: `mock.send.assert_called_once_with(...)`. Prefer stubs
and fakes and assert on results. Use a mock when the call itself is the behaviour, such as "send exactly one
email", and create it with `spec=` so a typo fails loudly.

## monkeypatch and test seams

pytest's `monkeypatch` fixture changes something for one test and undoes it afterwards: `setattr` swaps a
function or attribute, `setenv` and `delenv` change environment variables. Patch the name where the code
looks it up: `price_in` looks up `fetch_rate` in the `orders` module, so you patch `orders.fetch_rate`. Even
better than patching is a seam in the design: pass the clock, client or mailer in as an argument. The FastAPI
lesson on dependencies and testing uses the same idea with `dependency_overrides`.

## What to test

Test behaviour that callers rely on: normal inputs, empty and zero inputs, values at every boundary, and
each error the code promises to raise. Every bug you fix deserves a test that would have caught it. Do not
test private details such as variable names or the exact order of internal calls unless that order matters:
such tests break when you tidy the code, without finding bugs. A few slower tests that use the real database
or service are still worth having; keep them separate from the fast unit tests.
