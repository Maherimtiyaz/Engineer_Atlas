---
id: lesson.lld.single-responsibility-open-closed
title: "SOLID 1: single responsibility and open/closed"
type: text
track: lld
topics: [SOLID]
est_min: 50
objectives:
  - State the single responsibility principle as "one reason to change" and find the separate reasons inside a large method.
  - Split pricing, formatting and storage into separate units that can be tested on their own.
  - Apply the open/closed principle by adding a new discount rule as a new class, without editing tested code.
  - Refactor safely by pinning the old behaviour with a test before changing the structure.
prerequisites: [lesson.lld.composition-inheritance-protocols]
real_world: >
  The classic "god method" (one function that validates, calculates, formats, saves and emails) is where
  merge conflicts and regressions collect, because every kind of change has to edit it. Splitting by reason
  to change lets the finance rules, the invoice layout and the storage evolve separately and be reviewed by
  the people who own them. Open/closed is what lets a team add this week's promotion without touching, and
  retesting, the pricing code that already works.
visual: |
  BEFORE                                       AFTER
  ┌────────────────────────────────────┐       ┌─────────────────┐   ┌──────────────────────────┐
  │ InvoiceServiceBefore.process()     │       │ InvoiceService  │◆─►│ Pricer(rules)            │
  │  - sum line totals                 │       │ process(order)  │   │ price(order)             │──► «Protocol» DiscountRule
  │  - if/elif on customer type        │       └──┬──────────┬───┘   └──────────────────────────┘       discount(order) -> int
  │  - build invoice text              │          │          │                                      ▲            ▲
  │  - save it                         │          ▼          ▼                        CustomerTypeDiscount   FestivalDiscount
  └────────────────────────────────────┘   render_invoice()  InvoiceStore                (existing)          (new: no edits)
   4 reasons to change, 1 place to edit    (layout changes)  (storage changes)
visual_alt: >
  Before, one process method sums the lines, chooses a discount with an if/elif chain, builds the invoice text
  and saves it, so four kinds of change all edit it. After, an InvoiceService uses a Pricer, a render_invoice
  function and an InvoiceStore. The Pricer holds a list of discount rules that follow a DiscountRule protocol;
  the existing customer-type rule and a new festival rule both plug in without editing the Pricer.
visual_caption: One reason to change per unit; new behaviour arrives as a new rule, not as an edit.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Find the SOLID principles video in the playlist and compare its examples with this refactor."}
  - {resource: refactoring-guru-python, role: supplementary, note: "The Strategy pattern page shows the same plug-in idea as the discount rules."}
walkthrough: |
  # SRP and OCP: refactor an invoice "god method". Run: python3 invoices.py
  from dataclasses import dataclass
  from typing import Protocol


  # ===== BEFORE: one method, four reasons to change =====
  class InvoiceServiceBefore:
      def __init__(self) -> None:
          self.saved: dict[str, str] = {}

      def process(self, order_id: str, customer_type: str, items: list[tuple[str, int, int]]) -> str:
          subtotal = sum(price * qty for _, price, qty in items)          # 1. pricing
          if customer_type == "regular":                                   # 2. discount policy
              discount = 0
          elif customer_type == "member":
              discount = subtotal * 10 // 100
          elif customer_type == "staff":
              discount = subtotal * 30 // 100
          else:
              raise ValueError(f"unknown customer type {customer_type!r}")
          lines = [f"Invoice {order_id}"]                                  # 3. formatting
          lines += [f"  {name} x{qty}: {price * qty}" for name, price, qty in items]
          lines += [f"  Discount: {discount}", f"  Total: {subtotal - discount}"]
          text = "\n".join(lines)
          self.saved[order_id] = text                                      # 4. storage
          return text


  # ===== AFTER: one reason to change per unit =====
  @dataclass(frozen=True)
  class Item:
      name: str
      price: int        # paise
      qty: int


  @dataclass(frozen=True)
  class Order:
      order_id: str
      customer_type: str
      items: tuple[Item, ...]

      @property
      def subtotal(self) -> int:
          return sum(i.price * i.qty for i in self.items)


  class DiscountRule(Protocol):                       # OCP: the extension point
      def discount(self, order: Order) -> int: ...


  @dataclass(frozen=True)
  class CustomerTypeDiscount:
      percent: tuple[tuple[str, int], ...] = (("regular", 0), ("member", 10), ("staff", 30))

      def discount(self, order: Order) -> int:
          table = dict(self.percent)
          if order.customer_type not in table:
              raise ValueError(f"unknown customer type {order.customer_type!r}")
          return order.subtotal * table[order.customer_type] // 100


  class Pricer:                                       # reason to change: how rules combine
      def __init__(self, rules: list[DiscountRule]) -> None:
          self.rules = list(rules)

      def discount(self, order: Order) -> int:
          return min(order.subtotal, sum(r.discount(order) for r in self.rules))   # never below zero


  def render_invoice(order: Order, discount: int) -> str:   # reason to change: the layout
      lines = [f"Invoice {order.order_id}"]
      lines += [f"  {i.name} x{i.qty}: {i.price * i.qty}" for i in order.items]
      lines += [f"  Discount: {discount}", f"  Total: {order.subtotal - discount}"]
      return "\n".join(lines)


  class InvoiceStore:                                 # reason to change: where invoices live
      def __init__(self) -> None:
          self._by_id: dict[str, str] = {}

      def save(self, order_id: str, text: str) -> None:
          self._by_id[order_id] = text

      def get(self, order_id: str) -> str:
          return self._by_id[order_id]


  class InvoiceService:                               # only coordinates the parts
      def __init__(self, pricer: Pricer, store: InvoiceStore) -> None:
          self.pricer, self.store = pricer, store

      def process(self, order: Order) -> str:
          text = render_invoice(order, self.pricer.discount(order))
          self.store.save(order.order_id, text)
          return text


  # A new requirement arrives: festival sale, 5% off orders of 10,000 paise or more,
  # on top of other discounts. OCP: a new class; Pricer and the old rule are not edited.
  @dataclass(frozen=True)
  class FestivalDiscount:
      threshold: int
      percent: int

      def discount(self, order: Order) -> int:
          return order.subtotal * self.percent // 100 if order.subtotal >= self.threshold else 0


  CASES = [
      ("A1", "regular", [("pen", 2_000, 3)]),
      ("A2", "member", [("pen", 2_000, 3), ("book", 45_000, 1)]),
      ("A3", "staff", [("mug", 900, 2)]),
  ]


  def to_order(order_id: str, ctype: str, raw: list[tuple[str, int, int]]) -> Order:
      return Order(order_id, ctype, tuple(Item(*r) for r in raw))


  def test_refactor_keeps_behaviour() -> None:         # pin the old output first
      old = InvoiceServiceBefore()
      new = InvoiceService(Pricer([CustomerTypeDiscount()]), InvoiceStore())
      for order_id, ctype, raw in CASES:
          assert new.process(to_order(order_id, ctype, raw)) == old.process(order_id, ctype, raw)
      assert new.store.get("A2") == old.saved["A2"]


  def test_units_alone() -> None:                      # SRP pays off: no service, no store needed
      order = to_order("B1", "member", [("book", 45_000, 1)])
      assert CustomerTypeDiscount().discount(order) == 4_500
      assert render_invoice(order, 0).splitlines()[-1] == "  Total: 45000"
      try:
          CustomerTypeDiscount().discount(to_order("B2", "vip", []))
          raise AssertionError("unknown type should be refused")
      except ValueError:
          pass


  def test_new_rule_without_edits() -> None:
      pricer = Pricer([CustomerTypeDiscount(), FestivalDiscount(threshold=10_000, percent=5)])
      big = to_order("C1", "member", [("book", 45_000, 1)])
      small = to_order("C2", "member", [("pen", 2_000, 3)])
      assert pricer.discount(big) == 4_500 + 2_250       # 10% + 5%
      assert pricer.discount(small) == 600               # below the threshold: 10% only


  if __name__ == "__main__":
      for t in (test_refactor_keeps_behaviour, test_units_alone, test_new_rule_without_edits):
          t()
          print("passed", t.__name__)
      festival = InvoiceService(Pricer([CustomerTypeDiscount(), FestivalDiscount(10_000, 5)]), InvoiceStore())
      print(festival.process(to_order("A2", "member", CASES[1][2])))

  # Output:
  # passed test_refactor_keeps_behaviour
  # passed test_units_alone
  # passed test_new_rule_without_edits
  # Invoice A2
  #   pen x3: 6000
  #   book x1: 45000
  #   Discount: 7650
  #   Total: 43350
guided_exercise: >
  Run the walkthrough. Then add a third rule, `FirstOrderDiscount`, worth a flat 500 paise for an order whose id
  is in a set of first orders you pass to its constructor. Add it to a `Pricer` and write a test, without
  editing `Pricer`, `CustomerTypeDiscount`, `render_invoice` or `InvoiceService`. Now try the same change in
  `InvoiceServiceBefore` and note which lines you had to touch and which existing tests you would need to rerun.
  Finally make the discount total larger than the subtotal (a 95% staff rate plus the festival rule) and check
  that `Pricer` keeps the total at zero, not negative.
independent_exercise: >
  You are given this function shape: `def export_users(users, path)` that filters out inactive users, sorts
  them by sign-up date, formats them as CSV, and writes the file. Write it first as one function with a test that
  pins its output for three users. Then split it into a selector, a formatter (with a `Formatter` Protocol) and
  a writer, keep the pinned test passing, and add a JSON formatter without editing the other parts.
quiz:
  - id: q.lldsolid.1
    stem: What does the single responsibility principle ask of a class or module?
    options: ["It has exactly one method", "It has one reason to change: it serves one concern or one group of people", "It is used in only one place", "It has no dependencies"]
    answer: 1
    explanation: "Count reasons to change, not methods: pricing policy, invoice layout and storage change for different reasons."
  - id: q.lldsolid.2
    stem: Marketing wants a new festival discount. In the open/closed design, what changes?
    options: ["The Pricer's if/elif chain gets a new branch", "A new class that follows the DiscountRule protocol is added and passed to the Pricer; tested code is not edited", "Every existing rule is rewritten", "The invoice layout"]
    answer: 1
    explanation: Open for extension (new rules plug in), closed for modification (the Pricer and old rules stay untouched).
  - id: q.lldsolid.3
    stem: Before restructuring the invoice code, why write `test_refactor_keeps_behaviour`?
    options: ["To make the code faster", "To pin the old output, so the refactor can be shown to change structure without changing behaviour", "Tests are only needed for new code", "To delete the old class automatically"]
    answer: 1
    explanation: A refactor must not change behaviour. A test that compares old and new outputs proves it.
  - id: q.lldsolid.4
    stem: Which is a sign a function breaks SRP?
    options: ["It is longer than five lines", "Its tests need a database, a template and business rules all at once to check any one of them", "It returns a value", "It has a docstring"]
    answer: 1
    explanation: When you cannot test one concern without setting up all the others, the concerns are tangled together.
assignment: >
  Take the largest function in one of your projects. List its reasons to change in a comment, split it along
  those lines with a pinned behaviour test, and add one new variant (a rule, a format, a destination) as a new
  class without editing the parts you split out.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Single responsibility: one reason to change

SOLID is five design principles, popularised by Robert C. Martin, about keeping code easy to change. The first,
the single responsibility principle (SRP), says a unit should have one reason to change. "Reason" means a
concern, often owned by different people: pricing policy (finance), invoice layout (design), storage
(infrastructure). When one method holds all of them, every change edits it, and a layout tweak can break
pricing. Split along those lines and each part becomes small, separately testable and separately reviewable.
Do not split further than that: ten one-line classes are not "more SOLID".

## Open/closed: extend by adding code

The open/closed principle (OCP) says code should be open for extension but closed for modification. In
practice you find the part that keeps changing (here, discount rules), give it a small interface (the
`DiscountRule` protocol), and let the stable code (`Pricer`) work with any number of implementations. A new
promotion is then a new class, and the tested code does not move. Add an extension point where change has
actually happened or is clearly coming, not everywhere just in case.

## Refactor with a safety net

Change structure and behaviour in separate steps. First write a test that pins what the old code does today,
including its rounding. Then restructure until the test passes again, and only then add the new feature with
its own test. The before/after comparison in `test_refactor_keeps_behaviour` is a cheap, strong way to do this
when the old code still exists.
