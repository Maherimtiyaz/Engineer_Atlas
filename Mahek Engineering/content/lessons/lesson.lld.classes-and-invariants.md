---
id: lesson.lld.classes-and-invariants
title: Classes that protect their invariants
type: text
track: lld
topics: [OOP]
est_min: 45
objectives:
  - Say what an invariant is and write it down for a class before writing its methods.
  - Validate in `__init__` and in every method that changes state, so an object can never be built or left in a bad state.
  - Encapsulate state with leading-underscore attributes and read-only properties, and return copies instead of internal lists.
  - Test the invariant, including that a failed call changes nothing.
prerequisites: [lesson.sef.testing.pytest-basics]
real_world: >
  Most bugs in business code are not clever algorithm mistakes; they are data that should never have existed:
  a negative stock count, an order with no items, a refund larger than the payment. If every rule lives in
  scattered `if` checks across the codebase, one forgotten check lets bad data in. A class that owns its data
  and checks its rules in one place makes that whole family of bugs impossible, and gives reviewers one
  place to read the rules.
visual: |
  BEFORE: a dict                           AFTER: a class that owns its rules
  ┌──────────────────────────┐             ┌──────────────────────────────────────┐
  │ {"owner": "ana",         │             │ Account                              │
  │  "balance": 100}         │             ├──────────────────────────────────────┤
  └──────────────────────────┘             │ - _owner: str                        │
        ▲      ▲      ▲                    │ - _balance: int     (never < 0)      │
        │      │      │                    │ - _history: list    (never leaked)   │
   any code can write any value            ├──────────────────────────────────────┤
   account["balance"] -= 250  -> -150      │ + owner, balance, history  (read)    │
                                           │ + deposit(amount)   checks, then     │
                                           │ + withdraw(amount)  changes state    │
                                           └──────────────────────────────────────┘
                                             the only way in is through methods
visual_alt: >
  On the left, account data in a plain dictionary that any code can change, so the balance can be set to minus
  150. On the right, an Account class with private attributes for owner, balance and history, read-only
  properties to look at them, and deposit and withdraw methods that check the rules before changing anything.
visual_caption: An invariant is a rule that is always true for an object; encapsulation makes the class the only code that can break it.
references:
  - {resource: python-tutorial, role: primary, note: "Read the Classes chapter, including the part on private variables."}
  - {resource: yt-corey-python-oop, role: supplementary, note: "The early videos on classes, instances and property decorators match this lesson."}
walkthrough: |
  # Classes that protect their own rules (invariants). Run: python3 account.py

  # BEFORE: a plain dict. Nothing stops bad data.
  account = {"owner": "ana", "balance": 100}
  account["balance"] -= 250              # any code, anywhere, can do this
  print("dict balance:", account["balance"])


  class InsufficientFunds(Exception):
      """Raised when a withdrawal is larger than the balance."""


  class Account:
      """A bank account.

      Invariants (true after __init__ and after every method):
        1. owner is a non-empty string
        2. balance is a whole number of paise and never negative
        3. history lists every change, in order
      """

      def __init__(self, owner: str, opening_balance: int = 0) -> None:
          if not isinstance(owner, str) or not owner.strip():
              raise ValueError("owner must be a non-empty string")
          if not isinstance(opening_balance, int) or isinstance(opening_balance, bool) or opening_balance < 0:
              raise ValueError("opening balance must be a whole number >= 0")
          self._owner = owner
          self._balance = opening_balance
          self._history: list[tuple[str, int]] = []

      # Read-only views. There are no setters, so `acc.balance = 5` fails.
      @property
      def owner(self) -> str:
          return self._owner

      @property
      def balance(self) -> int:
          return self._balance

      @property
      def history(self) -> tuple[tuple[str, int], ...]:
          return tuple(self._history)      # a copy: callers cannot append to our list

      def deposit(self, amount: int) -> None:
          self._check_amount(amount)       # check everything first ...
          self._balance += amount          # ... then change state
          self._history.append(("deposit", amount))

      def withdraw(self, amount: int) -> None:
          self._check_amount(amount)
          if amount > self._balance:
              raise InsufficientFunds(f"balance is {self._balance}, asked for {amount}")
          self._balance -= amount
          self._history.append(("withdraw", amount))

      @staticmethod
      def _check_amount(amount: int) -> None:
          # bool is a subclass of int in Python, so True would otherwise count as 1
          if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0:
              raise ValueError(f"amount must be a positive whole number, got {amount!r}")

      def __repr__(self) -> str:
          return f"Account(owner={self._owner!r}, balance={self._balance})"


  def raises(exc: type[BaseException], fn, *args) -> bool:
      """True if fn(*args) raises exc. pytest.raises does the same job in a test file."""
      try:
          fn(*args)
      except exc:
          return True
      return False


  def test_happy_path() -> None:
      acc = Account("ana", 100)
      acc.deposit(50)
      acc.withdraw(30)
      assert acc.balance == 120
      assert acc.history == (("deposit", 50), ("withdraw", 30))


  def test_bad_input_is_refused_and_changes_nothing() -> None:
      acc = Account("ana", 100)
      for bad in (0, -5, 2.5, True, "10"):
          assert raises(ValueError, acc.deposit, bad), bad
      assert raises(InsufficientFunds, acc.withdraw, 1000)
      assert acc.balance == 100 and acc.history == ()   # the failed calls left no trace


  def test_cannot_build_a_bad_account() -> None:
      assert raises(ValueError, Account, "", 10)
      assert raises(ValueError, Account, "ana", -1)


  def test_state_is_encapsulated() -> None:
      acc = Account("ana", 100)
      assert raises(AttributeError, setattr, acc, "balance", -150)   # no setter
      snapshot = acc.history
      acc.deposit(1)
      assert snapshot == ()                                # our copy did not change


  if __name__ == "__main__":
      for test in (test_happy_path, test_bad_input_is_refused_and_changes_nothing,
                   test_cannot_build_a_bad_account, test_state_is_encapsulated):
          test()
          print("passed", test.__name__)
      acc = Account("ana", 100)
      acc.withdraw(40)
      print(acc, acc.history)

  # Output:
  # dict balance: -150
  # passed test_happy_path
  # passed test_bad_input_is_refused_and_changes_nothing
  # passed test_cannot_build_a_bad_account
  # passed test_state_is_encapsulated
  # Account(owner='ana', balance=60) (('withdraw', 40),)
guided_exercise: >
  Save the walkthrough as `account.py` and run it with `python3 account.py`. Then break it on purpose: in
  `withdraw`, move the line `self._balance -= amount` above the `if amount > self._balance` check, and run
  again. Which test fails, and why does the order of "check, then change" matter? Put the line back. Next,
  write `acc._balance = -5` in the main block and print the account: Python lets you, because a leading
  underscore is a convention, not a lock. Explain in one sentence what the underscore tells other developers.
  Finally move the tests into `test_account.py`, replace `raises` with `pytest.raises`, and run `pytest`.
independent_exercise: >
  Write a `StockItem` class for a shop with `sku`, `quantity` and `reserved`. Invariants: `sku` is non-empty,
  both counts are whole numbers, and `0 <= reserved <= quantity`. Give it `reserve(n)`, `release(n)`,
  `ship(n)` (ships reserved units, lowering both counts) and `restock(n)`, plus a read-only `available`
  property. Write tests for each invariant, including one per method that shows a refused call changes
  nothing.
quiz:
  - id: q.lldobj.1
    stem: What is a class invariant?
    options: ["A variable that never changes value", "A rule about an object's data that is true after construction and after every public method", "A method that takes no arguments", "A class with no subclasses"]
    answer: 1
    explanation: Methods may change the data, but each one must leave the object in a state where the rule still holds.
  - id: q.lldobj.2
    stem: "`withdraw` subtracts the amount first and then raises `InsufficientFunds` if the balance went negative. What is wrong?"
    options: ["Nothing; the error is still raised", "The object is left broken after the error, because the state changed before the check", "Exceptions cannot be raised inside methods", "It should return False instead"]
    answer: 1
    explanation: Check everything, then change state. A failed call should leave the object exactly as it was.
  - id: q.lldobj.3
    stem: Why does `history` return `tuple(self._history)` instead of `self._history`?
    options: ["Tuples are faster to print", "Returning the internal list would let callers append to it and break the invariant", "Properties must return tuples", "It sorts the history"]
    answer: 1
    explanation: Handing out a reference to a mutable internal list gives every caller a back door into your state.
  - id: q.lldobj.4
    stem: In Python, what does a leading underscore such as `self._balance` do?
    options: ["Makes the attribute impossible to read from outside", "Marks it as internal by convention; Python does not block access", "Makes it a class variable", "Makes it read-only"]
    answer: 1
    explanation: The underscore is a signal to other developers. Read-only access comes from a property with no setter.
assignment: >
  Pick one object from a project of yours (an order, a booking, a user profile). Write its invariants as a
  docstring, turn it into a class that enforces them in `__init__` and in every method that changes state,
  and add one test per invariant.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Invariants first

An invariant is a rule that is always true for an object: a balance is never negative, an order has at least
one item, a booking ends after it starts. Write the invariants down, in the class docstring, before you write
the methods. Then every method has one job besides its own: leave the invariants true. `__init__` checks them
so a bad object can never be built, and each method that changes state checks its input first and only then
changes anything, so a refused call leaves no trace.

## Encapsulation in Python

Python has no `private` keyword. A leading underscore (`_balance`) means "internal: do not touch from
outside", and tools and reviewers respect it. Expose state through a `@property` with no setter, so reading is
easy and writing goes through methods that check the rules. Never return an internal list or dict directly;
return a copy or a tuple, or the caller can change your state without asking.

## Test the rules, not just the happy path

The useful tests for a class are the ones that try to break it: zero, negative and wrong-type amounts, a
withdrawal larger than the balance, an empty owner. Assert that each is refused and that the object is
unchanged afterwards. Those tests are the invariants written as code, and they catch the day someone adds a
new method that forgets a check.
