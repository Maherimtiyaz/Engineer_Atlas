---
id: lesson.lld.exercise-vending-machine
title: "Design exercise: a vending machine"
type: text
track: lld
topics: [Design exercises, Design patterns]
est_min: 50
objectives:
  - Write requirements for a vending machine as a list of states and the actions allowed in each.
  - Draw the state diagram first, then implement it with the state pattern in Python.
  - Make every action all-or-nothing, so a failed sale (no change, sold out, not enough money) changes nothing.
  - Extend the machine with new states or payment types and judge when a transition table would be simpler.
prerequisites: [lesson.lld.behavioural-strategy-observer-state, lesson.lld.exercise-parking-lot]
real_world: >
  Vending machines, elevators, traffic lights, ATMs, checkout flows and order lifecycles are all state
  machines: what you may do depends on where you are. Bugs in them are expensive and visible, such as taking
  money and giving nothing, or giving a product and wrong change. Interviewers use the vending machine and the
  elevator to see whether you can name the states before writing any code.
visual: |
  STATE DIAGRAM
                 insert(coin)                     insert(coin)
     ┌────────┐ ───────────────► ┌────────────┐ ◄──────────┐
     │  Idle  │                  │  HasMoney  │ ───────────┘
     └────────┘ ◄─────────────── └────────────┘
        ▲        select ok / cancel     │
        │                               │ select ok and it was the last item
        │ restock                       ▼
        │                         ┌────────────┐
        └──────────────────────── │  SoldOut   │   insert / select -> refused
                                  └────────────┘

  CLASSES
  ┌────────────────────────────────────┐  state  ┌──────────────────────┐
  │ VendingMachine                     │────────►│ State                │
  ├────────────────────────────────────┤         ├──────────────────────┤
  │ slots: {code: Slot}                │         │ insert(m, coin)      │ base: refuses all
  │ bank: Counter[coin]   credit: int  │         │ select(m, code)      │
  ├────────────────────────────────────┤         │ cancel(m)            │
  │ insert / select / cancel           │         └──────────▲───────────┘
  │   -> self.state.<action>(self, ..) │           ┌────────┼─────────┐
  │ restock(code, n)                   │         Idle    HasMoney   SoldOut
  └────────────────────────────────────┘
visual_alt: >
  Left, the state diagram: Idle moves to HasMoney when a coin is inserted; HasMoney stays in HasMoney on more
  coins, returns to Idle on a successful selection or cancel, and moves to SoldOut when the last item is sold;
  SoldOut refuses coins and returns to Idle on restock. Right, the classes: VendingMachine holds slots, a coin
  bank, the credit and the current State, and forwards insert, select and cancel to it. State is an abstract
  base with the subclasses Idle, HasMoney and SoldOut.
visual_caption: Draw the states and arrows first; each state class then implements only the arrows that leave it.
references:
  - {resource: refactoring-guru-python, role: primary, note: "Read the State pattern page and compare its structure with the classes here."}
  - {resource: yt-gauravsen-lld, role: supplementary, note: "Pick a state-machine style exercise from the playlist (such as an elevator or a vending machine) and list its states before watching."}
walkthrough: |
  # A vending machine with the state pattern and exact change. Run: python3 vending_machine.py
  from __future__ import annotations

  from collections import Counter
  from dataclasses import dataclass

  COINS = (20, 10, 5, 2, 1)                  # accepted coin values in rupees, largest first


  @dataclass
  class Slot:
      code: str
      name: str
      price: int
      count: int


  class VendingError(Exception):
      pass


  class State:
      """Base state: every action is refused unless a state allows it."""
      name = "?"

      def insert(self, m: VendingMachine, coin: int) -> None:
          raise VendingError(f"cannot insert a coin while {self.name}")

      def select(self, m: VendingMachine, code: str) -> tuple[str, list[int]]:
          raise VendingError(f"cannot select while {self.name}")

      def cancel(self, m: VendingMachine) -> list[int]:
          raise VendingError(f"nothing to cancel while {self.name}")


  class Idle(State):
      name = "idle"

      def insert(self, m: VendingMachine, coin: int) -> None:
          m._accept(coin)
          m.state = HasMoney()


  class HasMoney(State):
      name = "holding money"

      def insert(self, m: VendingMachine, coin: int) -> None:
          m._accept(coin)

      def select(self, m: VendingMachine, code: str) -> tuple[str, list[int]]:
          slot = m.slots.get(code)
          if slot is None or slot.count == 0:
              raise VendingError(f"{code} is unavailable")
          if m.credit < slot.price:
              raise VendingError(f"insert {slot.price - m.credit} more for {slot.name}")
          change = m._make_change(m.credit - slot.price)   # may raise; nothing has changed yet
          slot.count -= 1
          m.bank.subtract(change)
          m.credit = 0
          m.state = Idle() if any(s.count for s in m.slots.values()) else SoldOut()
          return slot.name, change

      def cancel(self, m: VendingMachine) -> list[int]:
          refund = m._make_change(m.credit)  # always possible: the inserted coins are in the bank
          m.bank.subtract(refund)
          m.credit = 0
          m.state = Idle()
          return refund


  class SoldOut(State):
      name = "sold out"


  class VendingMachine:
      def __init__(self, slots: list[Slot], float_coins: dict[int, int]) -> None:
          self.slots = {s.code: s for s in slots}
          self.bank: Counter[int] = Counter(float_coins)   # coins kept for change
          self.credit = 0
          self.state: State = Idle()

      # the public actions delegate to the current state
      def insert(self, coin: int) -> None:
          self.state.insert(self, coin)

      def select(self, code: str) -> tuple[str, list[int]]:
          return self.state.select(self, code)

      def cancel(self) -> list[int]:
          return self.state.cancel(self)

      def restock(self, code: str, n: int) -> None:
          self.slots[code].count += n
          if isinstance(self.state, SoldOut):
              self.state = Idle()

      # helpers used by the states
      def _accept(self, coin: int) -> None:
          if coin not in COINS:
              raise VendingError(f"coin {coin} not accepted")
          self.bank[coin] += 1
          self.credit += coin

      def _make_change(self, amount: int) -> list[int]:
          """Greedy change from the coins in the bank. Correct for this coin set when coins are plentiful;
          raises instead of guessing when the bank cannot pay the exact amount."""
          out, left = [], amount
          for c in COINS:
              take = min(left // c, self.bank[c])
              out += [c] * take
              left -= c * take
          if left:
              raise VendingError(f"cannot make change of {amount}; use exact money")
          return out


  def test_vending() -> None:
      m = VendingMachine([Slot("A1", "water", 15, 2), Slot("B1", "chips", 22, 1)],
                         float_coins={5: 2, 2: 2, 1: 2})
      try:
          m.select("A1")
          raise AssertionError("selected with no money")
      except VendingError as e:
          print("refused:", e)

      m.insert(10)
      try:
          m.select("A1")
      except VendingError as e:
          print("refused:", e)              # insert 5 more
      m.insert(10)
      assert m.select("A1") == ("water", [5])
      assert isinstance(m.state, Idle) and m.credit == 0

      m.insert(20)
      m.insert(2)
      assert m.cancel() == [20, 2]           # refund gives back the value inserted

      # Not enough coins to make change: refuse and keep everything as it was.
      m2 = VendingMachine([Slot("A1", "water", 15, 1)], float_coins={})
      m2.insert(20)
      try:
          m2.select("A1")
          raise AssertionError("sold without change")
      except VendingError as e:
          print("refused:", e)
      assert m2.slots["A1"].count == 1 and m2.credit == 20
      assert m2.cancel() == [20]

      m.insert(20)
      m.insert(2)
      assert m.select("B1") == ("chips", [])
      m.insert(10)
      m.insert(5)
      assert m.select("A1") == ("water", [])
      assert isinstance(m.state, SoldOut)
      try:
          m.insert(5)
          raise AssertionError("took money while sold out")
      except VendingError:
          pass
      m.restock("A1", 3)
      m.insert(20)
      assert m.select("A1") == ("water", [5])


  if __name__ == "__main__":
      test_vending()
      print("all tests passed")

  # Output:
  # refused: cannot select while idle
  # refused: insert 5 more for water
  # refused: cannot make change of 5; use exact money
  # all tests passed
guided_exercise: >
  Run the walkthrough. Draw the state diagram on paper from the code alone and check it against the picture.
  Then change `select` so it reduces `slot.count` before calling `_make_change`, and run the tests: the "no
  change" case now loses a product. Put the order back and write one sentence on why every check must happen
  before the first change. Last, rewrite the three states as a transition table (a dict of
  (state, action) -> next state, as in the patterns lesson) and note which version is easier to read here.
independent_exercise: >
  Add a `Maintenance` state that a technician enters with a PIN from any state (refunding any credit first)
  and leaves with `exit_maintenance()`; while in it, `restock` and `collect_cash()` are allowed and coins are
  refused. Then design (diagram only) an elevator with states Idle, MovingUp, MovingDown and DoorsOpen and a
  request queue, and list which requests each state accepts.
quiz:
  - id: q.lldex.9
    stem: In the state pattern used here, what does `VendingMachine.insert(coin)` do?
    options: ["Checks `if self.state == 'idle'` and so on for every case", "Forwards the call to the current state object, which decides what happens and may set the next state", "Always accepts the coin", "Raises unless the machine is idle"]
    answer: 1
    explanation: Each state owns the rules for its own actions, so adding a state adds a class instead of editing every if/elif.
  - id: q.lldex.10
    stem: A customer inserts 20 for a 15 item, and the machine has no 5 or smaller coins. What should happen?
    options: ["Sell the item and keep the 5", "Refuse the sale, keep the item and the credit, and tell the customer to use exact money or cancel", "Sell the item and give 20 back", "Switch to SoldOut"]
    answer: 1
    explanation: The sale is all-or-nothing. All checks (stock, credit, change) run before anything changes.
  - id: q.lldex.11
    stem: When is a simple transition table a better choice than one class per state?
    options: ["Never", "When states differ only in which moves are allowed and the moves have little behaviour of their own", "When there are more than two states", "When the code uses dataclasses"]
    answer: 1
    explanation: Classes earn their place when each state has real behaviour. If a dict of (state, action) -> next state says everything, use the dict.
assignment: >
  Implement the elevator you designed in the independent exercise for one car and floors 0 to 9: requests from
  inside and outside the car, a `step()` method that moves one floor or opens doors, and tests that show it
  serves requests in its direction of travel before turning around.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Requirements as states

Functional: the machine has slots with a code, price and count; it accepts coins of 1, 2, 5, 10 and 20; the
customer inserts coins, picks a code, and gets the item and change; cancel refunds the credit; when every slot
is empty it refuses money until restocked. Rules: never take money without giving an item or a refund, never
give an item for less than its price, never give wrong change. Writing these as "in state X, action Y does
Z" gives the state diagram directly, and each arrow becomes a test.

## State classes and all-or-nothing actions

The machine holds data (slots, coin bank, credit) and a `state` object; its public methods forward to that
object. The base `State` refuses everything, so each subclass only writes the actions it allows: this is
safe by default. In `HasMoney.select`, every check runs first (code exists, in stock, enough credit, change can
be made) and only then does anything change. Change is made greedily from the coins in the bank, which is
correct for this coin set when the coins are there, and the method raises rather than guess when it cannot pay
the exact amount.

## Extensions

New payment types (a `PaymentMethod` strategy for coins, cards or UPI), a `Maintenance` state, an observer
that alerts staff when a slot reaches zero, and change-making for coin sets where greedy fails (dynamic
programming over the coins in the bank). The elevator is the same exercise with different states: Idle,
MovingUp, MovingDown and DoorsOpen, plus a scheduling rule for which request to serve next.
