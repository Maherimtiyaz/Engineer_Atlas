---
id: lesson.lld.ddd-hexagonal-architecture
title: Domain-driven design and hexagonal architecture
type: text
track: lld
topics: [Practical object modelling, SOLID, OOP]
est_min: 65
objectives:
  - Model a domain with value objects (equal by value, immutable), entities (equal by identity) and an aggregate root that is the only way to change its parts.
  - Put business rules inside the aggregate so no caller can break them, and test those rules without any database.
  - Define ports as Protocols owned by the application, implement them with swappable adapters (in memory and SQLite), and run one contract test against every adapter.
  - Protect an aggregate from lost updates with a version number, and judge when this structure is worth its extra layers.
prerequisites: [lesson.lld.dependency-inversion, lesson.lld.liskov-interface-segregation, lesson.lld.requirements-to-classes]
real_world: >
  Business software lives for years while its frameworks, databases and payment providers change around it.
  Teams that mix rules into HTTP handlers and SQL find that the same rule is enforced in three places, slightly
  differently, and that a database migration breaks pricing. Domain-driven design gives the rules one home,
  and hexagonal (ports and adapters) architecture keeps that home free of infrastructure, so the rules are
  fast to test and the database or provider can change by writing one new adapter.
visual: |
  hexagonal architecture - the application core owns the ports

                    ┌──────────────── application core ────────────────┐
   HTTP handler ──► │  PlaceOrder (use case)                           │
   CLI, test     ──►│     │ uses                                       │
                    │     ▼                                            │
                    │  Order (aggregate root) ── OrderLine, Money      │
                    │     rules: <= 10 lines, one currency, placed     │
                    │            orders never change                   │
                    │                                                  │
                    │  ports (Protocols): OrderRepository  PaymentGateway
                    └─────────────────────────▲───────────────▲────────┘
                              implemented by │               │
            InMemoryOrders, SqliteOrders ────┘               └──── FakePayments, a real provider client
visual_alt: >
  An application core contains the PlaceOrder use case, the Order aggregate with its order lines and Money
  value objects, and the rules: at most ten lines, one currency, placed orders never change. The core also
  owns two ports, OrderRepository and PaymentGateway, written as Protocols. HTTP handlers, command-line tools
  and tests call the use case from the left. Adapters outside the core implement the ports: an in-memory and
  a SQLite repository, and a fake or real payment client.
visual_caption: Rules live in the middle; everything that talks to the outside world plugs in at the edge.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Use the videos in this playlist on modelling entities and designing for change as a second explanation."}
  - {resource: refactoring-guru-python, role: supplementary, note: "The adapter pattern page is the shape every adapter here follows."}
  - {resource: pytest-docs, role: further, note: "Read about parametrized fixtures to run one contract test against several adapters."}
walkthrough: |
  # Domain model + ports and adapters, with tests that swap adapters.
  # Run: python3 ordering.py   (or: pytest -q ordering.py)
  import json
  import sqlite3
  import uuid
  from dataclasses import dataclass, field
  from decimal import Decimal
  from typing import Protocol


  # ===================== domain: no imports of sqlite, HTTP or frameworks =====================
  @dataclass(frozen=True)
  class Money:                                   # value object: equal by value, immutable
      amount: Decimal
      currency: str

      def __post_init__(self) -> None:
          if self.amount.as_tuple().exponent < -2:
              raise ValueError("at most 2 decimal places")
          if len(self.currency) != 3:
              raise ValueError("currency must be a 3-letter code")

      def __add__(self, other: "Money") -> "Money":
          if other.currency != self.currency:
              raise ValueError(f"cannot add {other.currency} to {self.currency}")
          return Money(self.amount + other.amount, self.currency)

      def times(self, n: int) -> "Money":
          return Money(self.amount * n, self.currency)


  @dataclass(frozen=True)
  class OrderLine:                               # value object inside the aggregate
      sku: str
      qty: int
      unit_price: Money


  class DomainError(Exception):
      pass


  @dataclass(eq=False)
  class Order:
      """Aggregate root. Outside code changes an order only through these methods,
      so these rules hold after every call:
        - an order has at most 10 lines and all lines share the order's currency
        - a placed order cannot change
        - an order can be placed only with at least one line"""
      id: str
      customer_id: str
      currency: str
      lines: list[OrderLine] = field(default_factory=list)
      status: str = "draft"
      version: int = 0                           # for optimistic locking in the repository
      events: list[dict] = field(default_factory=list)

      MAX_LINES = 10

      def add_line(self, sku: str, qty: int, unit_price: Money) -> None:
          if self.status != "draft":
              raise DomainError("a placed order cannot change")
          if qty < 1:
              raise DomainError("quantity must be at least 1")
          if unit_price.currency != self.currency:
              raise DomainError("line currency differs from order currency")
          if len(self.lines) >= self.MAX_LINES:
              raise DomainError("too many lines")
          self.lines.append(OrderLine(sku, qty, unit_price))

      def total(self) -> Money:
          total = Money(Decimal("0"), self.currency)
          for line in self.lines:
              total = total + line.unit_price.times(line.qty)
          return total

      def place(self) -> None:
          if self.status != "draft":
              raise DomainError("already placed")
          if not self.lines:
              raise DomainError("cannot place an empty order")
          self.status = "placed"
          self.events.append({"type": "OrderPlaced", "order_id": self.id, "total": str(self.total().amount)})


  # ===================== ports: what the application needs, owned by the inside =====================
  class OrderRepository(Protocol):
      def get(self, order_id: str) -> Order: ...
      def save(self, order: Order) -> None: ...


  class PaymentGateway(Protocol):
      def charge(self, customer_id: str, amount: Money, idempotency_key: str) -> str: ...


  class ConflictError(Exception):
      pass


  # ===================== application service: one use case, talks only to ports =====================
  class PlaceOrder:
      def __init__(self, orders: OrderRepository, payments: PaymentGateway) -> None:
          self.orders, self.payments = orders, payments

      def __call__(self, order_id: str) -> str:
          order = self.orders.get(order_id)
          order.place()                                      # domain rules first
          receipt = self.payments.charge(order.customer_id, order.total(), idempotency_key=order.id)
          self.orders.save(order)
          return receipt


  # ===================== adapters: the outside, swappable =====================
  class InMemoryOrders:
      def __init__(self) -> None:
          self._rows: dict[str, tuple[int, str]] = {}

      def get(self, order_id: str) -> Order:
          if order_id not in self._rows:
              raise KeyError(order_id)
          version, blob = self._rows[order_id]
          return _from_json(blob, version)

      def save(self, order: Order) -> None:
          current = self._rows.get(order.id, (0, ""))[0]
          if current != order.version:
              raise ConflictError(f"{order.id} changed since it was loaded")
          order.version += 1
          self._rows[order.id] = (order.version, _to_json(order))


  class SqliteOrders:
      def __init__(self, conn: sqlite3.Connection) -> None:
          self.conn = conn
          conn.execute("CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, version INTEGER NOT NULL, body TEXT NOT NULL)")

      def get(self, order_id: str) -> Order:
          row = self.conn.execute("SELECT version, body FROM orders WHERE id = ?", (order_id,)).fetchone()
          if row is None:
              raise KeyError(order_id)
          return _from_json(row[1], row[0])

      def save(self, order: Order) -> None:
          with self.conn:
              if order.version == 0:
                  cur = self.conn.execute("INSERT OR IGNORE INTO orders VALUES (?, 1, ?)", (order.id, _to_json(order)))
              else:
                  cur = self.conn.execute("UPDATE orders SET version = version + 1, body = ? WHERE id = ? AND version = ?",
                                          (_to_json(order), order.id, order.version))
              if cur.rowcount != 1:
                  raise ConflictError(f"{order.id} changed since it was loaded")
          order.version += 1


  def _to_json(o: Order) -> str:
      return json.dumps({"id": o.id, "customer_id": o.customer_id, "currency": o.currency, "status": o.status,
                         "lines": [[ln.sku, ln.qty, str(ln.unit_price.amount)] for ln in o.lines]})


  def _from_json(blob: str, version: int) -> Order:
      d = json.loads(blob)
      lines = [OrderLine(s, q, Money(Decimal(p), d["currency"])) for s, q, p in d["lines"]]
      return Order(d["id"], d["customer_id"], d["currency"], lines, d["status"], version)


  class FakePayments:
      def __init__(self, fail: bool = False) -> None:
          self.charges: dict[str, Money] = {}
          self.fail = fail

      def charge(self, customer_id: str, amount: Money, idempotency_key: str) -> str:
          if self.fail:
              raise ConnectionError("payment provider unavailable")
          self.charges.setdefault(idempotency_key, amount)   # same key: charged once
          return f"rcpt-{idempotency_key}"


  # ===================== tests =====================
  def gbp(x: str) -> Money:
      return Money(Decimal(x), "GBP")


  def test_money_is_a_value_object() -> None:
      assert gbp("1.10") + gbp("2.20") == gbp("3.30")        # Decimal: no 3.3000000000000003
      for bad in (lambda: gbp("1.234"), lambda: gbp("1") + Money(Decimal("1"), "EUR")):
          try:
              bad()
              raise AssertionError("expected ValueError")
          except ValueError:
              pass


  def test_aggregate_protects_its_rules() -> None:
      order = Order("o1", "c1", "GBP")
      for bad in (lambda: order.place(), lambda: order.add_line("pen", 0, gbp("1"))):
          try:
              bad()
              raise AssertionError("expected DomainError")
          except DomainError:
              pass
      order.add_line("pen", 3, gbp("1.50"))
      order.place()
      try:
          order.add_line("ink", 1, gbp("4.00"))
          raise AssertionError("placed order changed")
      except DomainError:
          pass
      assert order.total() == gbp("4.50") and order.events[0]["type"] == "OrderPlaced"


  def repository_contract(make_repo) -> None:
      """The same checks for every OrderRepository adapter."""
      repo = make_repo()
      order = Order(str(uuid.uuid4()), "c1", "GBP")
      order.add_line("pen", 2, gbp("1.25"))
      repo.save(order)
      loaded = repo.get(order.id)
      assert loaded.total() == gbp("2.50") and loaded.version == 1
      a, b = repo.get(order.id), repo.get(order.id)          # two requests load the same order
      a.add_line("ink", 1, gbp("3.00"))
      repo.save(a)
      b.add_line("pad", 1, gbp("2.00"))
      try:
          repo.save(b)                                       # stale copy must not overwrite a's change
          raise AssertionError("lost update")
      except ConflictError:
          pass
      assert [ln.sku for ln in repo.get(order.id).lines] == ["pen", "ink"]


  def test_in_memory_repository_contract() -> None:
      repository_contract(InMemoryOrders)


  def test_sqlite_repository_contract() -> None:
      repository_contract(lambda: SqliteOrders(sqlite3.connect(":memory:")))


  def test_place_order_use_case_with_either_adapter() -> None:
      for repo in (InMemoryOrders(), SqliteOrders(sqlite3.connect(":memory:"))):
          draft = Order("o9", "c7", "GBP")
          draft.add_line("pen", 4, gbp("2.00"))
          repo.save(draft)
          payments = FakePayments()
          receipt = PlaceOrder(repo, payments)("o9")
          assert receipt == "rcpt-o9" and payments.charges == {"o9": gbp("8.00")}
          assert repo.get("o9").status == "placed"


  def test_failed_payment_leaves_order_unplaced() -> None:
      repo = InMemoryOrders()
      draft = Order("o5", "c7", "GBP")
      draft.add_line("pen", 1, gbp("2.00"))
      repo.save(draft)
      try:
          PlaceOrder(repo, FakePayments(fail=True))("o5")
          raise AssertionError("expected ConnectionError")
      except ConnectionError:
          pass
      assert repo.get("o5").status == "draft"                 # nothing was saved


  if __name__ == "__main__":
      for name, fn in list(globals().items()):
          if name.startswith("test_"):
              fn()
              print("ok", name)
      print("all tests passed")

  # Output:
  # ok test_money_is_a_value_object
  # ok test_aggregate_protects_its_rules
  # ok test_in_memory_repository_contract
  # ok test_sqlite_repository_contract
  # ok test_place_order_use_case_with_either_adapter
  # ok test_failed_payment_leaves_order_unplaced
  # all tests passed
guided_exercise: >
  Run the program, then run it with pytest. Add a rule to the aggregate - an order total may not exceed
  1000.00 in its currency - and write the failing test first; notice that you only touch `Order` and its
  test, never a repository. Then break the SQLite adapter on purpose by removing `AND version = ?` from its
  UPDATE, and run the tests: the shared contract test catches the lost update in the SQLite adapter while
  the in-memory one still passes. Put the condition back.
independent_exercise: >
  Add a `Notifier` port with a `send(customer_id, text)` method and two adapters: a fake that records
  messages, and one that appends JSON lines to a file. Have `PlaceOrder` notify the customer after saving.
  Then deal with the failure mode: if saving fails with ConflictError after the payment succeeded, the use
  case must not charge twice on retry (show that the idempotency key prevents it) and must not notify. Write
  tests for both adapters through the same contract, and one test for the retry path.
quiz:
  - id: q.lldadv.5
    stem: "`Money(Decimal(\"5.00\"), \"GBP\")` appears in two different orders. Should the two be equal?"
    options: ["Yes - Money is a value object, equal when amount and currency are equal", "No - each object has its own identity", "Only if they are the same Python object", "Only after they are saved"]
    answer: 0
    explanation: Value objects have no identity of their own. Orders are entities, where two orders with the same lines are still different orders.
  - id: q.lldadv.6
    stem: An HTTP handler appends an OrderLine straight to `order.lines` after the order was placed. What has gone wrong in the design?
    options: ["Nothing, lists are meant to be changed", "The handler should have used a database trigger", "Code outside the aggregate changed its parts, bypassing the rule that placed orders cannot change; changes should go through `order.add_line`", "OrderLine should be mutable"]
    answer: 2
    explanation: The aggregate root is the only door into the aggregate, so its rules are checked in one place. Expose a read-only view of lines if callers need to read them.
  - id: q.lldadv.7
    stem: Which way should dependencies point in a hexagonal architecture?
    options: ["The domain imports the SQLite adapter", "Adapters depend on the ports defined by the application core; the core imports no adapter", "The use case imports FastAPI", "Every layer imports every other layer"]
    answer: 1
    explanation: The core owns the Protocols and the adapters implement them. That is dependency inversion applied to a whole application.
  - id: q.lldadv.8
    stem: Your team has a 200-line internal tool that copies rows from one table to a CSV file. A colleague wants aggregates, ports and three adapters. What is the best response?
    options: ["Agree; every program needs hexagonal architecture", "Add a fourth adapter in case it is needed", "Rewrite it as microservices", "Keep it simple - there are no business rules to protect; extract a seam only if a second data source or real tests make it worth it"]
    answer: 3
    explanation: These patterns pay off where rules are rich and outlive infrastructure. On a thin script they only add indirection.
assignment: >
  Pick one use case from your own project that currently mixes rules with HTTP or SQL code. Move the rules
  into a domain class with tests that need no database, define the port it needs as a Protocol, and write an
  in-memory adapter and the real one. Run one contract test against both, and note how many lines of the HTTP
  handler remain.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Entities, value objects and aggregates

Domain-driven design starts from the business's own words. A value object, such as Money, is defined by its
values, is immutable and validates itself, so an invalid amount cannot exist. An entity, such as Order, has an
identity that stays the same while its data changes. An aggregate is a cluster of objects changed together
under one root, which is the only entry point and enforces the rules that span its parts. Keep aggregates
small, refer to other aggregates by id, and change one aggregate per transaction; rules that span aggregates
become use-case logic or sagas.

## Ports and adapters

The application core holds the domain and the use cases. Everything it needs from the outside world is a
port, written as a Protocol in the core's own language: save an order, charge a customer. Adapters
implement ports for a real technology (SQLite, PostgreSQL, a payment provider) or for tests (in memory,
fakes). A contract test runs the same checks against every adapter, which is how you know the fast fake in
your unit tests behaves like the real thing, including refusing a stale update.

## Costs and judgement

The structure costs extra types, mapping code between domain objects and storage, and some indirection when
reading code. It pays off when rules are rich and change often, when infrastructure will change, or when fast
tests matter. It does not pay off for create-read-update-delete screens over a table with no rules, where a
plain module and the ORM are clearer. A use case that calls two outside systems, here charging then saving,
also needs an answer for partial failure: idempotency keys for the first and a version check or outbox for
the second.
