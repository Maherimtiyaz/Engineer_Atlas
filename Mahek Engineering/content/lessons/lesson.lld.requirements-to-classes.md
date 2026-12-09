---
id: lesson.lld.requirements-to-classes
title: From requirements to classes and sequence diagrams
type: text
track: lld
topics: [Practical object modelling, UML, Class diagrams]
est_min: 55
objectives:
  - Turn a short written requirement into candidate classes (nouns), methods (verbs) and checks (rules), and drop the candidates that are only attributes.
  - Give each rule one owning class, so it is enforced in exactly one place.
  - Write a use case as one service method that coordinates the domain objects.
  - Draw the sequence of method calls for a use case as a text sequence diagram, and check it against the running code.
prerequisites: [lesson.lld.class-relationships]
real_world: >
  Low-level design interviews and real feature work both start from a few sentences of requirements: "members
  borrow books, at most three at a time". The skill is turning those sentences into a small set of classes
  with clear responsibilities, then showing how they talk to each other for one use case. Sequence diagrams are
  how teams explain a flow in design reviews and incident write-ups, and how they spot a class that knows too
  much or a call that happens in the wrong order.
visual: |
  REQUIREMENT                                  CLASS / METHOD
  "Members borrow book copies by ISBN"   ──►  Member, Copy, Catalog.find_available(isbn)
  "at most 3 loans at a time"            ──►  Member.can_borrow()
  "a copy is on one loan at a time"      ──►  Copy.lend()  (refuses if on_loan)
  "loans last 14 days, 10 per late day"  ──►  Loan.due, Loan.fine(on)

  SEQUENCE: checkout(member_id, isbn, today)
   Client      LibraryService      Member        Catalog          Copy
     │──checkout──►│                  │              │               │
     │             │──can_borrow()───►│              │               │
     │             │──find_available(isbn)──────────►│               │
     │             │──lend()────────────────────────────────────────►│
     │             │──add_loan(loan)─►│              │               │
     │◄────loan────│                  │              │               │
visual_alt: >
  A table maps four requirement sentences to the classes and methods that implement them: members, copies and
  the catalog's find_available for borrowing by ISBN; Member.can_borrow for the three-loan limit; Copy.lend for
  one loan per copy; Loan.due and Loan.fine for the loan period and late fee. Below, a sequence diagram for
  checkout: the client calls LibraryService.checkout, which calls Member.can_borrow, Catalog.find_available,
  Copy.lend and Member.add_loan in that order, then returns the loan to the client.
visual_caption: Each rule lands in one class; the service method is the use case, and the sequence diagram shows its calls in order.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Pick a design-exercise video from the playlist, pause after the requirements, and model the classes yourself before watching the solution."}
  - {resource: refactoring-guru-python, role: supplementary, note: "Re-read the patterns from this path's patterns stage and note where one might fit the library model."}
  - {resource: python-tutorial, role: supplementary, note: "The Classes chapter covers class variables such as MAX_LOANS."}
walkthrough: |
  # From requirements to classes, then a sequence diagram of one use case. Run: python3 library.py
  #
  # Requirements (nouns -> classes, verbs -> methods, rules -> checks):
  #   R1 Members borrow book COPIES by ISBN.               Member, Copy, Catalog.find_available
  #   R2 A member may hold at most 3 loans at a time.      Member.can_borrow
  #   R3 A copy can be on at most one loan at a time.      Copy.on_loan, Copy.lend
  #   R4 A loan lasts 14 days; late returns cost 10/day.   Loan.due, Loan.fine
  #   R5 Checkout and return are the two use cases.        LibraryService.checkout / give_back
  import functools
  from dataclasses import dataclass, field
  from datetime import date, timedelta

  TRACE: list[tuple[str, str, str]] = []   # (caller, callee, message), filled by @traced
  _stack: list[str] = ["Client"]


  def traced(method):
      """Record caller -> callee.method, so the run can be drawn as a sequence diagram."""
      @functools.wraps(method)
      def wrapper(self, *args, **kwargs):
          callee = type(self).__name__
          TRACE.append((_stack[-1], callee, method.__name__))
          _stack.append(callee)
          try:
              return method(self, *args, **kwargs)
          finally:
              _stack.pop()
      return wrapper


  class CheckoutRefused(Exception):
      pass


  @dataclass
  class Copy:
      copy_id: str
      isbn: str
      on_loan: bool = False

      @traced
      def lend(self) -> None:
          if self.on_loan:                                       # R3
              raise CheckoutRefused(f"{self.copy_id} is already on loan")
          self.on_loan = True


  @dataclass
  class Loan:
      copy: Copy
      member_id: int
      start: date
      returned: date | None = None

      @property
      def due(self) -> date:
          return self.start + timedelta(days=14)                 # R4

      def fine(self, on: date) -> int:
          return max(0, (on - self.due).days) * 10               # R4


  @dataclass
  class Member:
      id: int
      name: str
      loans: list[Loan] = field(default_factory=list)
      MAX_LOANS = 3                                              # class constant, not a field

      @traced
      def can_borrow(self) -> bool:
          return sum(1 for loan in self.loans if loan.returned is None) < self.MAX_LOANS   # R2

      @traced
      def add_loan(self, loan: Loan) -> None:
          self.loans.append(loan)


  class Catalog:
      def __init__(self, copies: list[Copy]) -> None:
          self._copies = copies

      @traced
      def find_available(self, isbn: str) -> Copy:               # R1
          for c in self._copies:
              if c.isbn == isbn and not c.on_loan:
                  return c
          raise CheckoutRefused(f"no copy of {isbn} is available")


  class LibraryService:                                          # R5: one method per use case
      def __init__(self, catalog: Catalog, members: dict[int, Member]) -> None:
          self.catalog, self.members = catalog, members

      @traced
      def checkout(self, member_id: int, isbn: str, today: date) -> Loan:
          member = self.members[member_id]
          if not member.can_borrow():
              raise CheckoutRefused(f"{member.name} already has {Member.MAX_LOANS} loans")
          copy = self.catalog.find_available(isbn)
          copy.lend()
          loan = Loan(copy, member.id, today)
          member.add_loan(loan)
          return loan

      @traced
      def give_back(self, loan: Loan, today: date) -> int:
          loan.returned, loan.copy.on_loan = today, False
          return loan.fine(today)


  def to_sequence(trace: list[tuple[str, str, str]]) -> str:
      lines = ["sequenceDiagram"]
      lines += [f"    {caller}->>{callee}: {msg}()" for caller, callee, msg in trace]
      return "\n".join(lines)


  def test_checkout_sequence() -> None:
      lib = LibraryService(Catalog([Copy("c1", "111"), Copy("c2", "111")]), {1: Member(1, "Ana")})
      TRACE.clear()
      loan = lib.checkout(1, "111", date(2026, 3, 1))
      text = to_sequence(TRACE)
      print(text)
      assert TRACE == [("Client", "LibraryService", "checkout"),
                       ("LibraryService", "Member", "can_borrow"),
                       ("LibraryService", "Catalog", "find_available"),
                       ("LibraryService", "Copy", "lend"),
                       ("LibraryService", "Member", "add_loan")]
      assert loan.due == date(2026, 3, 15)
      assert lib.give_back(loan, date(2026, 3, 18)) == 30       # 3 days late x 10


  def test_rules() -> None:
      lib = LibraryService(Catalog([Copy(f"c{i}", "222") for i in range(5)]), {1: Member(1, "Ben"), 4: Member(4, "Eve")})
      for _ in range(3):
          lib.checkout(1, "222", date(2026, 3, 1))
      for args in ((1, "222"), (4, "999")):
          try:
              lib.checkout(*args, date(2026, 3, 2))
              raise AssertionError("should be refused")
          except CheckoutRefused as e:
              print("refused:", e)
      x = Copy("x", "333")
      solo = LibraryService(Catalog([x]), {2: Member(2, "Cy"), 3: Member(3, "Di")})
      solo.checkout(2, "333", date(2026, 3, 1))
      try:
          solo.checkout(3, "333", date(2026, 3, 1))
          raise AssertionError("copy is taken")
      except CheckoutRefused as e:
          print("refused:", e)
      try:
          x.lend()                                               # R3 holds even if a caller skips the catalog
          raise AssertionError("copy is taken")
      except CheckoutRefused as e:
          print("refused:", e)


  if __name__ == "__main__":
      test_checkout_sequence()
      test_rules()
      print("all tests passed")

  # Output:
  # sequenceDiagram
  #     Client->>LibraryService: checkout()
  #     LibraryService->>Member: can_borrow()
  #     LibraryService->>Catalog: find_available()
  #     LibraryService->>Copy: lend()
  #     LibraryService->>Member: add_loan()
  # refused: Ben already has 3 loans
  # refused: no copy of 999 is available
  # refused: no copy of 333 is available
  # refused: x is already on loan
  # all tests passed
guided_exercise: >
  Run the walkthrough and paste the printed `sequenceDiagram` text into a Mermaid editor to see the picture.
  Then add requirement R6, "a member with an unpaid fine cannot borrow": decide which class owns the rule, add it,
  and run the trace again to see whether a new arrow appears. Finally trace `give_back` and draw its sequence by
  hand first; compare with the generated one and notice that `Loan.fine` and the copy update are not traced,
  then decide whether they should be.
independent_exercise: >
  Requirements for a parking lot: the lot has levels; each level has spots of size small, medium or large; a
  vehicle (motorbike, car, van) needs a spot at least its size; entering issues a ticket with the time; leaving
  charges 20 per started hour; the lot refuses entry when no spot fits. List nouns, verbs and rules; write the
  classes with one owner per rule; draw the class diagram and the sequence for `enter(vehicle)`; implement it in
  Python with tests for a full lot and for the fee at exactly 1 hour and at 61 minutes.
quiz:
  - id: q.lldd.9
    stem: In "a member may hold at most three loans", which part usually becomes a check inside a method?
    options: ["The word member", "The rule 'at most three loans', placed in the class that has the data to check it (Member.can_borrow)", "The word loans, as a new class", "Nothing; rules stay in the documentation"]
    answer: 1
    explanation: Nouns suggest classes, verbs suggest methods, and rules become checks owned by the class that holds the data they need.
  - id: q.lldd.10
    stem: A noun from the requirements, such as "due date", has no behaviour of its own. What is it most likely?
    options: ["A new class with a manager", "An attribute (or computed property) of another class, here Loan", "A service", "A subclass of Member"]
    answer: 1
    explanation: Not every noun earns a class. Values without behaviour are usually attributes or small value objects.
  - id: q.lldd.11
    stem: What does a sequence diagram show that a class diagram does not?
    options: ["Which classes exist", "The order of method calls between objects for one scenario", "Attribute types", "Inheritance"]
    answer: 1
    explanation: Class diagrams show structure; sequence diagrams show one interaction over time, top to bottom.
  - id: q.lldd.12
    stem: Why is `checkout` a method on `LibraryService` rather than spread across the client code?
    options: ["Services must have one method", "The use case coordinates several objects in a fixed order; keeping it in one method makes the order, the rules and the errors easy to see and test", "Member cannot have methods", "It makes the code run faster"]
    answer: 1
    explanation: One service method per use case is a simple, testable home for the flow, while the rules stay in the domain classes.
assignment: >
  Choose a feature you have built or plan to build. Write its requirements as five to eight short sentences, map
  each to a class and method, draw the class diagram and the sequence diagram of its main use case in Mermaid,
  and add both to your project's design notes.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Nouns, verbs and rules

Read the requirements and underline three things: nouns (candidate classes), verbs (candidate methods) and
rules (limits, conditions, prices). Then prune: a noun with no behaviour of its own is usually an attribute or a
small value object, and synonyms collapse into one class. Ask what is missing; "book" often splits into the
title (an ISBN in the catalog) and the physical copy that is actually lent. Keep the first model small.

## One owner per rule, one method per use case

Give each rule to the class that holds the data needed to check it: the loan limit to `Member`, one loan per
copy to `Copy`. Then the rule is enforced however the object is reached. A use case such as checkout becomes one
service method that coordinates the domain objects in order and turns failures into a clear error. Services
coordinate; domain classes decide.

## Sequence diagrams

A sequence diagram puts the participating objects across the top and draws each call as an arrow, top to bottom
in time order, with returns as dashed or backward arrows. Draw one for each important use case before coding to
check that responsibilities fall where you expect, and compare it with what the code really does, for example by
logging calls as the walkthrough does. A long chain of calls through one object is a sign it knows too much.
