---
id: lesson.sef.testing.fixtures-and-parametrize
title: Fixtures and parametrize - shared setup and many cases from one test
type: text
track: python
topics: [Testing]
est_min: 50
objectives:
  - Share setup between tests with a `@pytest.fixture`, and put shared fixtures in `conftest.py`.
  - Clean up after a test with a `yield` fixture, and use the built-in `tmp_path` fixture for files.
  - Run one test against a table of inputs with `@pytest.mark.parametrize`, including the boundary values.
prerequisites: [lesson.sef.testing.pytest-basics]
real_world: >
  Real tests need setup: a database connection, a user, a temporary file, a client. Copying that setup into
  every test makes the suite long and fragile. Fixtures write it once and give each test a fresh copy, and
  parametrize turns "check these ten inputs" into one short, readable test that reports each case separately.
visual: |
  conftest.py                       test_cart.py
  ───────────                       ────────────
  @pytest.fixture                   def test_total_of_prefilled_cart(cart):
  def cart():          ── fresh ──►      assert cart.total() == 25.0
      c = Cart(); ...     copy
      return c         ── fresh ──►  def test_adding_the_same_item_increases_qty(cart): ...
                          copy
  @pytest.fixture
  def db():
      conn = connect()  ◄── setup
      yield conn        ──► test runs here
      conn.close()      ◄── teardown, even if the test failed

  @pytest.mark.parametrize("total, expected", [(0.0, 4.99), (49.99, 4.99), (50.0, 0.0)])
      ──► test_shipping_cost[empty]   test_shipping_cost[just-under]   test_shipping_cost[boundary]
visual_alt: >
  A conftest.py file defines a fixture named cart that builds a Cart and returns it. Two tests in test_cart.py
  take a parameter named cart, and each receives its own fresh copy. A second fixture, db, opens a connection,
  yields it so the test can run, then closes it as teardown even if the test failed. Below, a parametrize
  decorator with three rows of total and expected values produces three separate test runs named empty,
  just-under and boundary.
visual_caption: Fixtures are injected by parameter name; parametrize turns one test into one run per row.
references:
  - {resource: pytest-docs, role: primary, note: "Read 'How to use fixtures' and 'How to parametrize fixtures and test functions'."}
  - {resource: cs50p, role: secondary, note: "Lecture 5, 'Unit Tests', for more practice with small pytest tests."}
walkthrough: |
  # Run on Python 3.13 with pytest 9.2.0. Three files in one folder.

  # cart.py
  import csv
  from pathlib import Path


  class Cart:
      def __init__(self) -> None:
          self.lines: dict[str, tuple[float, int]] = {}

      def add(self, item: str, price: float, qty: int = 1) -> None:
          if qty < 1:
              raise ValueError("qty must be at least 1")
          old_qty = self.lines.get(item, (price, 0))[1]
          self.lines[item] = (price, old_qty + qty)

      def total(self) -> float:
          return round(sum(price * qty for price, qty in self.lines.values()), 2)


  def load_prices(path: Path) -> dict[str, float]:
      """Read a CSV file with the columns item,price."""
      with path.open(newline="") as f:
          return {row["item"]: float(row["price"]) for row in csv.DictReader(f)}


  def shipping_cost(total: float) -> float:
      """Free shipping from 50.00; otherwise a flat 4.99."""
      return 0.0 if total >= 50 else 4.99

  # conftest.py  (pytest loads it automatically; its fixtures work in every test file in this folder)
  import pytest

  from cart import Cart


  @pytest.fixture
  def cart():
      """A cart that already holds two books. Every test gets a fresh one."""
      c = Cart()
      c.add("book", 12.50, qty=2)
      return c


  @pytest.fixture
  def db():
      """An in-memory SQLite database, closed after the test even if the test fails."""
      import sqlite3

      conn = sqlite3.connect(":memory:")
      conn.execute("CREATE TABLE orders (id INTEGER PRIMARY KEY, total REAL)")
      yield conn            # the test runs here
      conn.close()          # teardown

  # test_cart.py
  import pytest

  from cart import Cart, load_prices, shipping_cost


  def test_total_of_prefilled_cart(cart):
      assert cart.total() == 25.0


  def test_adding_the_same_item_increases_qty(cart):
      cart.add("book", 12.50)
      assert cart.lines["book"] == (12.50, 3)


  def test_each_test_gets_a_fresh_cart(cart):
      assert cart.lines["book"][1] == 2      # the previous test's add() did not leak


  def test_load_prices_reads_csv(tmp_path):
      f = tmp_path / "prices.csv"
      f.write_text("item,price\nbook,12.50\npen,1.20\n")
      assert load_prices(f) == {"book": 12.5, "pen": 1.2}


  @pytest.mark.parametrize(
      ("total", "expected"),
      [
          (0.0, 4.99),
          (49.99, 4.99),
          (50.0, 0.0),      # the boundary: exactly 50 ships free
          (120.0, 0.0),
      ],
      ids=["empty", "just-under", "boundary", "well-over"],
  )
  def test_shipping_cost(total, expected):
      assert shipping_cost(total) == expected


  @pytest.mark.parametrize("qty", [0, -1])
  def test_add_rejects_bad_qty(qty):
      with pytest.raises(ValueError):
          Cart().add("pen", 1.20, qty=qty)


  def test_orders_table_starts_empty(db):
      assert db.execute("SELECT count(*) FROM orders").fetchone() == (0,)

  $ pytest -q
  ...........                                                              [100%]
  11 passed in 0.21s

  $ pytest -v -k shipping        # each parametrize row is its own test
  test_cart.py::test_shipping_cost[empty] PASSED                           [ 25%]
  test_cart.py::test_shipping_cost[just-under] PASSED                      [ 50%]
  test_cart.py::test_shipping_cost[boundary] PASSED                        [ 75%]
  test_cart.py::test_shipping_cost[well-over] PASSED                       [100%]

  $ pytest -q --setup-show -k "orders or prefilled"     # watch setup and teardown happen
          SETUP    F cart
          test_cart.py::test_total_of_prefilled_cart (fixtures used: cart) .
          TEARDOWN F cart
          SETUP    F db
          test_cart.py::test_orders_table_starts_empty (fixtures used: db) .
          TEARDOWN F db
  2 passed, 9 deselected in 0.01s
guided_exercise: >
  Build the three files and run `pytest -q` (11 passed). Now introduce an off-by-one bug: change `total >= 50`
  to `total > 50` in `shipping_cost`. Run `pytest -q` again: exactly one test fails,
  `test_shipping_cost[boundary]`, with `assert 4.99 == 0.0`. The `ids` make the broken case obvious. Undo the
  change and run `pytest -q -k boundary` to run only that row.
independent_exercise: >
  Add a `remove(item)` method to `Cart` that raises `KeyError` for an item that is not in the cart. Using the
  `cart` fixture, write one test that removing "book" makes the total 0.0 and one that removing "pen" raises.
  Then write a parametrized test for `load_prices` with `tmp_path` that covers a file with one row, a file
  with only the header (expect `{}`), and a price with spaces such as ` 2.50` (decide what should happen and
  make the test say so).
quiz:
  - id: q.sectest.5
    stem: "How does a test receive the `cart` fixture?"
    options: ["By calling `cart()` at the top of the test", "By naming a parameter `cart`; pytest calls the fixture and passes in its return value", "By importing it from conftest.py", "By adding `@pytest.mark.cart`"]
    answer: 1
    explanation: pytest matches parameter names to fixture names. Fixtures in conftest.py need no import.
  - id: q.sectest.6
    stem: In a fixture, what runs after the `yield` line?
    options: ["Nothing; code after yield is ignored", "The next test", "Only the code of tests that failed", "Teardown code, run after the test finishes, whether it passed or failed"]
    answer: 3
    explanation: The fixture pauses at yield while the test runs, then continues, so cleanup such as closing a connection always happens.
  - id: q.sectest.7
    stem: "A test uses `@pytest.mark.parametrize(\"n\", [1, 2, 3])` and the case `n=2` fails. What does pytest report?"
    options: ["The whole test failed, with no detail", "Two cases passed and one failed, named like test_x[2]", "Only the first case runs", "All three are marked failed"]
    answer: 1
    explanation: Each row is collected as its own test, so one failing row does not hide the others.
  - id: q.sectest.8
    stem: Why is `(50.0, 0.0)` the most valuable row in the shipping-cost table?
    options: ["It sits exactly on the boundary in the rule, where off-by-one mistakes like > versus >= show up", "50 is a round number", "It is the largest total", "It makes the test faster"]
    answer: 0
    explanation: Bugs gather at boundaries. Test just below, exactly on, and above each limit.
assignment: >
  Take the tests you wrote for the pytest-basics assignment. Move repeated setup into fixtures in a
  `conftest.py`, add one `yield` fixture that cleans something up, and replace any group of near-identical
  tests with one parametrized test with readable `ids`. The test count should stay the same or grow.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Fixtures

A fixture is a function marked `@pytest.fixture` that builds something a test needs. A test asks for it by
naming a parameter after it, and pytest calls the fixture and passes the result in. By default each test gets
a fresh result, so one test cannot change the data another test sees. Put fixtures that many test files use
in `conftest.py`; pytest loads it on its own.

## Cleaning up, and built-in fixtures

Write `yield value` instead of `return value` when something must be undone: the code after `yield` runs once
the test is over, even if it failed. pytest also ships fixtures you can use straight away: `tmp_path` (a new
empty folder for each test), `monkeypatch` (next lesson) and `caplog` (captured log messages). Run
`pytest --setup-show` to see when each fixture is set up and torn down.

## Parametrize

`@pytest.mark.parametrize` runs the same test body once per row of inputs and expected outputs. Each row is
reported on its own, and `ids` give the rows readable names. Choose rows on purpose: a normal value, the
empty or zero case, and the values just below, exactly on and just above every limit in the rules.
