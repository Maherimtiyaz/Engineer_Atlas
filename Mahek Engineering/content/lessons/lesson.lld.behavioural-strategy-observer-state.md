---
id: lesson.lld.behavioural-strategy-observer-state
title: "Behavioural patterns: strategy, observer and state"
type: text
track: lld
topics: [Design patterns]
est_min: 55
objectives:
  - Use the strategy pattern to swap an algorithm at runtime, written as plain functions where that is enough and as classes when a strategy needs its own data.
  - Build a small observer (publish and subscribe) so one part of the code can announce events without knowing who listens.
  - Model an object whose allowed actions depend on its status with the state pattern, and compare it with a transition table.
  - Pick between these three patterns and a plain if/elif from the shape of the problem.
prerequisites: [lesson.lld.structural-adapter-decorator]
real_world: >
  Pricing rules, retry back-off policies and ranking functions change often and differ per customer, so they
  are swapped in as strategies. When an order is paid, several things must happen (email, stock update,
  analytics) and the order code should not grow each time a new one is added, which is what observers or
  event handlers solve. Orders, tickets, payments and deployments all move through statuses with rules about
  which moves are legal; bugs where a cancelled order gets shipped are state-machine bugs.
visual: |
  STRATEGY: one slot, many interchangeable algorithms
    Checkout(pricing=…) ──► pricing(cart) -> cents      no_discount | percent_off(10) | BulkDiscount(min_qty=3)

  OBSERVER: publisher does not know its subscribers
    Order.pay() ──publish("order_paid", order)──► EventBus ──► send_receipt(order)
                                                            ├─► reserve_stock(order)
                                                            └─► record_metric(order)

  STATE: allowed moves depend on the current status
    [new] ──pay──► [paid] ──ship──► [shipped] ──deliver──► [delivered]
      │              │
      └──cancel──►[cancelled]◄──cancel (refund)       ship on [new] or [cancelled]  ──►  InvalidTransition
visual_alt: >
  Strategy: a Checkout object has one pricing slot that can hold no_discount, a ten percent off function or a
  BulkDiscount object. Observer: Order.pay publishes an order_paid event to an EventBus, which calls three
  subscribers: send_receipt, reserve_stock and record_metric. State: an order moves from new to paid to shipped
  to delivered; new and paid can also move to cancelled; shipping from new or cancelled raises
  InvalidTransition.
visual_caption: Strategy swaps an algorithm, observer fans out an event, state guards which actions are legal now.
references:
  - {resource: refactoring-guru-python, role: primary, note: "Read the Strategy, Observer and State pages in the behavioural patterns section."}
  - {resource: yt-gauravsen-lld, role: supplementary, note: "Watch a design-exercise video from the playlist and notice where statuses and events appear in the model."}
  - {resource: python-tutorial, role: supplementary, note: "The Enum and functions sections help with the state and strategy examples."}
walkthrough: |
  # Strategy, observer and state in idiomatic Python. Run: python3 behavioural.py
  from collections import defaultdict
  from dataclasses import dataclass, field
  from enum import Enum
  from typing import Callable


  @dataclass
  class Line:
      sku: str
      unit_cents: int
      qty: int


  # ===== STRATEGY: a function is enough =====
  Pricing = Callable[[list[Line]], int]


  def no_discount(lines: list[Line]) -> int:
      return sum(li.unit_cents * li.qty for li in lines)


  def percent_off(pct: int) -> Pricing:                 # a configured strategy, via a closure
      def pricing(lines: list[Line]) -> int:
          return no_discount(lines) * (100 - pct) // 100
      return pricing


  @dataclass
  class BulkDiscount:                                   # a class when the strategy has its own settings
      min_qty: int
      cents_off_each: int

      def __call__(self, lines: list[Line]) -> int:
          return sum((li.unit_cents - (self.cents_off_each if li.qty >= self.min_qty else 0)) * li.qty
                     for li in lines)


  @dataclass
  class Checkout:
      pricing: Pricing = no_discount

      def total(self, lines: list[Line]) -> int:
          return self.pricing(lines)


  # ===== OBSERVER =====
  class EventBus:
      def __init__(self) -> None:
          self._handlers: dict[str, list[Callable]] = defaultdict(list)

      def subscribe(self, event: str, handler: Callable) -> None:
          self._handlers[event].append(handler)

      def publish(self, event: str, payload) -> None:
          for handler in list(self._handlers[event]):   # copy: handlers may subscribe others
              handler(payload)


  # ===== STATE =====
  class Status(Enum):
      NEW = "new"
      PAID = "paid"
      SHIPPED = "shipped"
      DELIVERED = "delivered"
      CANCELLED = "cancelled"


  class InvalidTransition(Exception):
      pass


  # The transition table: (current status, action) -> next status. Everything else is illegal.
  TRANSITIONS = {
      (Status.NEW, "pay"): Status.PAID,
      (Status.NEW, "cancel"): Status.CANCELLED,
      (Status.PAID, "ship"): Status.SHIPPED,
      (Status.PAID, "cancel"): Status.CANCELLED,
      (Status.SHIPPED, "deliver"): Status.DELIVERED,
  }


  @dataclass
  class Order:
      id: str
      bus: EventBus
      status: Status = Status.NEW
      history: list[Status] = field(default_factory=list)

      def _move(self, action: str) -> None:
          nxt = TRANSITIONS.get((self.status, action))
          if nxt is None:
              raise InvalidTransition(f"cannot {action} an order that is {self.status.value}")
          self.history.append(self.status)
          self.status = nxt
          self.bus.publish(f"order_{nxt.value}", self)  # announce; Order knows no listeners

      def pay(self) -> None:
          self._move("pay")

      def ship(self) -> None:
          self._move("ship")

      def deliver(self) -> None:
          self._move("deliver")

      def cancel(self) -> None:
          self._move("cancel")


  def test_strategy() -> None:
      cart = [Line("pen", 2000, 3), Line("book", 50000, 1)]
      assert Checkout().total(cart) == 56000
      assert Checkout(percent_off(10)).total(cart) == 50400
      assert Checkout(BulkDiscount(min_qty=3, cents_off_each=500)).total(cart) == 54500


  def test_observer_and_state() -> None:
      bus, outbox, stock = EventBus(), [], []
      bus.subscribe("order_paid", lambda o: outbox.append(f"receipt for {o.id}"))
      bus.subscribe("order_paid", lambda o: stock.append(o.id))
      bus.subscribe("order_cancelled", lambda o: outbox.append(f"refund for {o.id}"))

      a = Order("A1", bus)
      a.pay()
      a.ship()
      a.deliver()
      assert a.status is Status.DELIVERED
      assert a.history == [Status.NEW, Status.PAID, Status.SHIPPED]

      b = Order("B2", bus)
      b.pay()
      b.cancel()
      assert outbox == ["receipt for A1", "receipt for B2", "refund for B2"]
      assert stock == ["A1", "B2"]

      for order, action in ((b, "ship"), (Order("C3", bus), "deliver"), (a, "cancel")):
          try:
              getattr(order, action)()
              raise AssertionError("should be refused")
          except InvalidTransition as e:
              print("refused:", e)


  if __name__ == "__main__":
      test_strategy()
      test_observer_and_state()
      print("all tests passed")

  # Output:
  # refused: cannot ship an order that is cancelled
  # refused: cannot deliver an order that is new
  # refused: cannot cancel an order that is delivered
  # all tests passed
guided_exercise: >
  Run the walkthrough and check the three totals by hand (3 pens at 20.00, 1 book at 500.00). Add a
  `cap(strategy, max_off_cents)` function that wraps any pricing strategy so the discount never exceeds a limit;
  notice that this wrapper is a decorator around a strategy. Then add a `return` action allowed only from
  `delivered` to a new `returned` status, with a subscriber that records refunds. Only the table, the enum and one
  method should change.
independent_exercise: >
  Model a support ticket with statuses open, in_progress, waiting_on_customer, resolved and closed. Write the
  transition table, an `InvalidTransition` error, and events published on every change. Add two subscribers (an
  audit log and a "notify customer" stub) and a strategy for choosing the next agent (round robin, or least
  open tickets). Test every legal move and at least three illegal ones.
quiz:
  - id: q.lldpat.9
    stem: Checkout must support "no discount", "10% off" and "bulk discount", chosen per customer. Which pattern fits, and what is the simplest Python form?
    options: ["State; one class per status", "Strategy; often just a function (or callable object) passed in and called", "Observer; one subscriber per discount", "Builder; one step per discount"]
    answer: 1
    explanation: Interchangeable algorithms behind one call are a strategy. In Python, a function or a callable object is usually the whole pattern.
  - id: q.lldpat.10
    stem: What does the observer pattern buy the `Order` class?
    options: ["Faster payments", "It announces events without knowing who listens, so new reactions are added by subscribing, not by editing Order", "It stores the order in a database", "It prevents illegal transitions"]
    answer: 1
    explanation: The publisher and subscribers are decoupled. The cost is that the flow is less visible, so keep event names clear and handlers small.
  - id: q.lldpat.11
    stem: Why use a transition table (or state classes) instead of scattering `if self.status == ...` checks?
    options: ["It is required by Enum", "All legal moves are listed in one place, and anything not listed is refused, so a cancelled order cannot be shipped by a forgotten check", "It uses less memory", "It makes every action legal"]
    answer: 1
    explanation: A single source of truth for transitions makes the rules easy to read, test and extend.
  - id: q.lldpat.12
    stem: An object has two modes and one method that behaves differently in each. What is usually best?
    options: ["A full state pattern with a class per mode", "A plain if/else on the mode, until more modes or rules appear", "An observer", "An abstract factory"]
    answer: 1
    explanation: Patterns earn their place when the problem grows. Start simple and refactor when the branches multiply.
assignment: >
  Find an object in your code with a status field (an order, a job, a task). Draw its states and transitions,
  replace the scattered status checks with one transition table and a single `_move` method, and add tests for
  each illegal move.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Strategy: swap the algorithm

The strategy pattern puts one varying algorithm behind a single call so it can be chosen at runtime. In
Python, functions are objects, so a strategy is usually a function passed as an argument, a closure for one
that needs settings, or a small class with `__call__` when it has several settings or its own state. `sorted`
with a `key=` function is strategy in the standard library. If there is only one algorithm and no plan for a
second, a direct call is enough.

## Observer: announce, do not call

With observers, the subject publishes an event and any number of subscribers react. The subject does not import
or know them, so adding an email or a metric does not touch the order code. Keep it simple and synchronous at
first, as here. The price is that control flow becomes harder to follow, and one failing handler can affect the
others; across processes the same idea becomes a message queue, which background-job tools build on.

## State: legal moves depend on the status

When what an object may do depends on its current status, make the rules explicit. A transition table mapping
(state, action) to the next state is compact and easy to test; the classic state pattern gives each state its
own class with methods for each action, which helps when states carry a lot of different behaviour. Either way,
refuse anything not listed with a clear error, and record the history if you will need to explain what happened.
