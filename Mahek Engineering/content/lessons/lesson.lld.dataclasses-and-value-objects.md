---
id: lesson.lld.dataclasses-and-value-objects
title: Dataclasses, value objects and entities
type: text
track: lld
topics: [OOP]
est_min: 45
objectives:
  - Write a `@dataclass` and know what it generates for you (`__init__`, `__repr__`, `__eq__`).
  - Build an immutable value object with `frozen=True` and validate it in `__post_init__`.
  - Tell a value object (equal when its values are equal) from an entity (equal only to itself), and choose `eq=False` for entities.
  - Avoid the shared mutable default trap with `field(default_factory=list)`.
prerequisites: [lesson.lld.classes-and-invariants]
real_world: >
  Money, date ranges, addresses, coordinates and email addresses appear in almost every codebase, usually as
  loose ints and strings. Then someone adds rupees to dollars, or stores an amount of minus ten. Small
  immutable value objects stop that: they are checked once when created and cannot change afterwards, so they
  can be passed around, cached and used as dictionary keys safely. Dataclasses make them a few lines long.
visual: |
  VALUE OBJECT (frozen)                     ENTITY (identity matters)
  ┌───────────────────────────┐             ┌─────────────────────────────────┐
  │ Money                     │             │ Order          @dataclass(eq=False)
  ├───────────────────────────┤             ├─────────────────────────────────┤
  │ amount: int   (>= 0)      │◄────────────│ order_id: str                   │
  │ currency: str (3 letters) │  uses       │ currency: str                   │
  ├───────────────────────────┤             │ items: list[LineItem]  ◆────────┼──► LineItem (frozen)
  │ __add__, times            │             ├─────────────────────────────────┤      sku, unit_price: Money,
  └───────────────────────────┘             │ add(item), total() -> Money     │      quantity (>= 1)
   Money(500,"INR") == Money(500,"INR")     └─────────────────────────────────┘
   immutable, hashable, no identity          two orders with the same items are still two orders
visual_alt: >
  On the left, a frozen Money value object with an amount that must be zero or more and a three-letter currency;
  two Money objects with the same values are equal, and they cannot be changed. On the right, an Order entity with
  an id, a currency and a list of LineItem value objects; it uses Money for prices, and two orders are only equal
  if they are the same object.
visual_caption: Values are compared by what they contain; entities are compared by who they are.
references:
  - {resource: python-tutorial, role: primary, note: "Read the Classes chapter first; the dataclasses module documentation on docs.python.org covers every option."}
  - {resource: yt-corey-python-oop, role: supplementary, note: "Watch for the videos on special (dunder) methods; dataclasses generate several of them for you."}
walkthrough: |
  # Value objects and entities with dataclasses. Run: python3 orders.py
  from dataclasses import FrozenInstanceError, dataclass, field, replace


  @dataclass(frozen=True)
  class Money:
      """A value object: an amount in the smallest unit (paise, cents) and a currency code."""
      amount: int
      currency: str

      def __post_init__(self) -> None:          # runs after the generated __init__
          if not isinstance(self.amount, int) or self.amount < 0:
              raise ValueError(f"amount must be a whole number >= 0, got {self.amount!r}")
          if len(self.currency) != 3 or not self.currency.isalpha() or not self.currency.isupper():
              raise ValueError(f"currency must be a 3-letter code such as 'INR', got {self.currency!r}")

      def __add__(self, other: "Money") -> "Money":
          if other.currency != self.currency:
              raise ValueError(f"cannot add {self.currency} and {other.currency}")
          return Money(self.amount + other.amount, self.currency)   # a new object; self is unchanged

      def times(self, n: int) -> "Money":
          return Money(self.amount * n, self.currency)


  @dataclass(frozen=True)
  class LineItem:
      sku: str
      unit_price: Money
      quantity: int = 1

      def __post_init__(self) -> None:
          if self.quantity < 1:
              raise ValueError("quantity must be at least 1")

      @property
      def total(self) -> Money:
          return self.unit_price.times(self.quantity)


  @dataclass(eq=False)          # an entity: equal only to itself, whatever it contains
  class Order:
      order_id: str
      currency: str
      items: list[LineItem] = field(default_factory=list)   # a new list for every order

      def add(self, item: LineItem) -> None:
          if item.unit_price.currency != self.currency:
              raise ValueError(f"order {self.order_id} is in {self.currency}")
          self.items.append(item)

      def total(self) -> Money:
          result = Money(0, self.currency)
          for item in self.items:
              result = result + item.total
          return result


  def raises(exc, fn, *args) -> bool:
      try:
          fn(*args)
      except exc:
          return True
      return False


  def test_money_is_a_value() -> None:
      a, b = Money(500, "INR"), Money(500, "INR")
      assert a == b and a is not b                   # equal by value
      assert len({a, b}) == 1                        # frozen dataclasses are hashable
      assert raises(FrozenInstanceError, setattr, a, "amount", 1)
      assert replace(a, amount=700) == Money(700, "INR") and a.amount == 500
      assert a + Money(250, "INR") == Money(750, "INR")
      assert raises(ValueError, a.__add__, Money(1, "USD"))
      for bad in ((-1, "INR"), (10, "rupees"), (10, "inr"), (1.5, "INR")):
          assert raises(ValueError, Money, *bad), bad


  def test_order_is_an_entity() -> None:
      o1, o2 = Order("A-1", "INR"), Order("A-1", "INR")
      assert o1 != o2 and o1 == o1                   # identity, not contents
      o1.add(LineItem("pen", Money(2_000, "INR"), 3))
      o1.add(LineItem("book", Money(45_000, "INR")))
      assert o1.total() == Money(51_000, "INR")
      assert o2.items == []                          # default_factory: no shared list
      assert raises(ValueError, o1.add, LineItem("mug", Money(900, "USD")))
      assert raises(ValueError, LineItem, "pen", Money(2_000, "INR"), 0)


  if __name__ == "__main__":
      test_money_is_a_value()
      test_order_is_an_entity()
      print("all tests passed")
      print(Money(500, "INR"))
      print(LineItem("pen", Money(2_000, "INR"), 3).total)
      try:
          @dataclass
          class Basket:
              items: list = []       # one list shared by every Basket: a classic bug
      except ValueError as e:
          print("dataclass refused it:", e)

  # Output:
  # all tests passed
  # Money(amount=500, currency='INR')
  # Money(amount=6000, currency='INR')
  # dataclass refused it: mutable default <class 'list'> for field items is not allowed: use default_factory
guided_exercise: >
  Run the walkthrough. Remove `frozen=True` from `Money` and run again: what fails first, and what does the
  error say about hashing? Put it back. Next change `@dataclass(eq=False)` on `Order` to plain `@dataclass`
  and check what `o1 == o2` returns for two empty orders with the same id. Decide which behaviour you want for
  orders in a real shop and write one sentence explaining why. Finally try `Money(10, "INR").amount = 20` in the
  main block and read the `FrozenInstanceError`.
independent_exercise: >
  Write a frozen `DateRange` value object with `start` and `end` (`datetime.date`) whose invariant is
  `start <= end`, with `nights` (the number of days between them), `overlaps(other)` and `contains(day)`. Then
  write a `Booking` entity with a `booking_id`, a `room` and a `DateRange`, and a `Room` that refuses a new
  booking whose range overlaps an existing one. Test the edge cases where one stay ends on the day the next
  begins.
quiz:
  - id: q.lldobj.5
    stem: Which methods does a plain `@dataclass` generate for you?
    options: ["Only `__init__`", "`__init__`, `__repr__` and `__eq__`", "`__init__` and `__hash__` only", "Getters and setters for every field"]
    answer: 1
    explanation: Ordering and hashing are opt-in (`order=True`, `frozen=True` or `unsafe_hash=True`).
  - id: q.lldobj.6
    stem: Where do you validate the fields of a dataclass?
    options: ["In `__repr__`", "In `__post_init__`, which runs after the generated `__init__`", "You cannot validate dataclass fields", "In a class variable"]
    answer: 1
    explanation: Raise there and a bad object is never created.
  - id: q.lldobj.7
    stem: Two `Money(500, "INR")` objects should be equal, but two orders with the same contents should not. Why?
    options: ["Money is smaller", "Money is a value object defined by its values; an order is an entity with its own identity over time", "Orders are mutable so they cannot be compared", "Python compares dataclasses by memory address"]
    answer: 1
    explanation: Value objects are interchangeable when their values match. Entities keep their identity while their contents change.
  - id: q.lldobj.8
    stem: "Why does `items: list = []` in a dataclass raise an error?"
    options: ["Lists cannot be dataclass fields", "One default list would be shared by every instance; use `field(default_factory=list)`", "Empty lists are not allowed in type hints", "Dataclass fields must be immutable"]
    answer: 1
    explanation: The default is created once, when the class is defined. A factory creates a new one per object.
assignment: >
  Find two places in a project of yours where a plain int or str stands for something with rules (money, an
  email address, a percentage, a time range). Replace each with a small frozen dataclass that validates in
  `__post_init__`, and add tests for equality, hashing and the refused values.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What a dataclass writes for you

`@dataclass` reads the annotated class attributes and generates `__init__`, a readable `__repr__` and an
`__eq__` that compares the fields in order. It saves boilerplate, but it does not check anything: put your
rules in `__post_init__`, which runs right after the generated `__init__`. Defaults that are mutable (lists,
dicts, sets) must come from `field(default_factory=...)`, or every object would share one.

## Value objects

A value object is defined only by its values: two `Money(500, "INR")` are the same money. Make value objects
immutable with `frozen=True`. Then they are hashable (usable in sets and as dict keys), safe to share between
objects and threads, and checked once for their whole life. To "change" one, build a new one, with an
operator such as `__add__` or with `dataclasses.replace`.

## Entities

An entity has an identity that lasts while its data changes: an order, a user, a booking. Two orders with the
same items are still two orders, so give entities an id and use `@dataclass(eq=False)`, which keeps
Python's default "equal only to itself". A good model is usually a few entities that hold many small value
objects, with the rules split between them: `Money` checks amounts, `Order` checks that every item uses the
order's currency.
