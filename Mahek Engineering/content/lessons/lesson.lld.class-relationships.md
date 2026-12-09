---
id: lesson.lld.class-relationships
title: Association, aggregation, composition and inheritance
type: text
track: lld
topics: [Class diagrams, UML]
est_min: 45
objectives:
  - Tell apart inheritance (is-a), association (knows-a), aggregation (has-a, shared parts), composition (owns-a, whole and part) and dependency (uses-a briefly).
  - Draw each relationship with the right UML end (triangle, arrow, hollow diamond, filled diamond, dashed arrow) in ASCII and Mermaid.
  - Show in Python code who creates a part and who keeps it alive, which is what separates aggregation from composition.
  - Keep both ends of a two-way association consistent by updating them in one method.
prerequisites: [lesson.lld.reading-class-diagrams]
real_world: >
  The relationship you choose decides real behaviour. Deleting an order should delete its lines but not its
  customer; removing a player from a team should not delete the player's account. Databases express the same
  decisions with foreign keys and cascade rules, and ORMs with relationship options. Getting it wrong shows up as
  orphaned rows, data deleted by accident, or two objects that disagree about whether they are linked.
visual: |2
     Account                Student ─────────── Course          Team ◇────── Player        Order ◆────── OrderLine
        △                      *   association   *               1  aggreg.   *              1   compos.   1..*
        │ inheritance                                            (players made outside,     (lines made by the order,
     SavingsAccount         (each knows the other; no owner)      outlive the team)           die with it)

     print_statement(account) - - - - -> Account      dependency: only used as an argument

  Mermaid:  Account <|-- SavingsAccount     Student "*" -- "*" Course
            Team "1" o-- "*" Player         Order "1" *-- "1..*" OrderLine
            Statement ..> Account
visual_alt: >
  Five relationships drawn side by side. SavingsAccount points to Account with a hollow triangle for inheritance.
  Student and Course are joined by a plain line with many at both ends for association. Team connects to Player
  with a hollow diamond at the Team end for aggregation, because players are made outside the team and outlive
  it. Order connects to OrderLine with a filled diamond at the Order end for composition, because lines are made
  by the order and die with it. A dashed arrow from print_statement to Account shows a dependency. The same five
  relationships are then written in Mermaid syntax.
visual_caption: The diamond sits on the whole; hollow means shared parts, filled means owned parts.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "In an object-modelling video from the playlist, label each link between classes as one of the five relationships."}
  - {resource: refactoring-guru-python, role: supplementary, note: "Pattern structure diagrams use these arrows; read two of them and name each relationship."}
  - {resource: python-tutorial, role: supplementary, note: "The Classes chapter explains how names refer to objects, which is what keeps an object alive."}
walkthrough: |
  # Four relationships in code, with lifetimes checked. Run: python3 relationships.py
  # Lifetime checks use weakref and rely on CPython freeing objects as soon as nothing refers to them.
  import gc
  import weakref
  from dataclasses import dataclass, field


  # INHERITANCE (is-a): a SavingsAccount IS an Account and can be used wherever one is expected.
  class Account:
      def __init__(self, owner: str) -> None:
          self.owner, self.balance = owner, 0

      def deposit(self, cents: int) -> None:
          if cents <= 0:
              raise ValueError("deposit must be positive")
          self.balance += cents


  class SavingsAccount(Account):
      def add_interest(self, pct: int) -> None:
          self.balance += self.balance * pct // 100


  # ASSOCIATION (knows-a): a Student and a Course refer to each other; neither creates or owns the other.
  class Student:
      def __init__(self, name: str) -> None:
          self.name = name
          self.courses: list["Course"] = []


  class Course:
      def __init__(self, code: str) -> None:
          self.code = code
          self.students: list[Student] = []

      def enrol(self, student: Student) -> None:      # keep both ends consistent in ONE place
          if student not in self.students:
              self.students.append(student)
              student.courses.append(self)


  # AGGREGATION (has-a, shared parts): a Team groups Players that were created outside it
  # and live on after it is gone. The parts are passed IN.
  class Player:
      def __init__(self, name: str) -> None:
          self.name = name


  class Team:
      def __init__(self, name: str, players: list[Player]) -> None:
          self.name, self.players = name, list(players)


  # COMPOSITION (owns-a, whole-part): an Order CREATES its lines, never hands them out
  # for keeping, and the lines make no sense without it. When the order goes, they go.
  @dataclass(frozen=True)
  class OrderLine:
      sku: str
      qty: int


  @dataclass
  class Order:
      id: str
      _lines: list[OrderLine] = field(default_factory=list)

      def add(self, sku: str, qty: int) -> None:      # the whole makes its parts
          if qty < 1:
              raise ValueError("qty must be at least 1")
          self._lines.append(OrderLine(sku, qty))

      def item_count(self) -> int:
          return sum(line.qty for line in self._lines)


  # DEPENDENCY (uses-a, briefly): a function or method that only receives an object as an argument.
  def print_statement(account: Account) -> str:
      return f"{account.owner}: {account.balance / 100:.2f}"


  def test_inheritance_and_dependency() -> None:
      s = SavingsAccount("ana")
      s.deposit(10_000)
      s.add_interest(5)
      assert isinstance(s, Account) and print_statement(s) == "ana: 105.00"


  def test_association() -> None:
      ana, python = Student("ana"), Course("PY101")
      python.enrol(ana)
      python.enrol(ana)                               # enrolling twice changes nothing
      assert ana.courses == [python] and python.students == [ana]
      del python
      assert ana.courses[0].code == "PY101"           # ana still knows the course: neither owns the other


  def test_aggregation() -> None:
      ben = Player("ben")
      team = Team("Owls", [ben])
      ref = weakref.ref(team)
      del team
      gc.collect()
      assert ref() is None and ben.name == "ben"      # team gone, player still exists


  def test_composition() -> None:
      order = Order("A1")
      order.add("pen", 3)
      order.add("book", 1)
      assert order.item_count() == 4
      line_ref = weakref.ref(order._lines[0])
      del order
      gc.collect()
      assert line_ref() is None                       # the parts died with the whole


  if __name__ == "__main__":
      test_inheritance_and_dependency()
      test_association()
      test_aggregation()
      test_composition()
      print("all tests passed")

  # Output:
  # all tests passed
guided_exercise: >
  Run the walkthrough (the lifetime checks assume CPython, the standard `python3`). Break composition on
  purpose: add `first_line()` that returns `self._lines[0]`, keep the result in a variable, delete the order and
  watch the lifetime assertion fail. Explain why handing out a part turns composition into something weaker, and
  how returning a copy (or a frozen value object) avoids the problem. Then add `Course.drop(student)` that
  updates both ends, with a test.
independent_exercise: >
  For a hospital model with Hospital, Department, Doctor, Patient, Appointment and Address, decide the
  relationship between each linked pair and justify it in one line ("a Department cannot exist without its
  Hospital, so ..."). Draw the Mermaid diagram with correct ends and multiplicities, then implement two of the
  relationships in Python with tests that show who creates the parts and what survives a deletion.
quiz:
  - id: q.lldd.5
    stem: An Order creates its OrderLines in `add()`, and the lines are meaningless without the order. Which relationship is this?
    options: ["Association", "Aggregation", "Composition", "Inheritance"]
    answer: 2
    explanation: Composition is whole-part ownership. The whole creates the parts and they share its lifetime.
  - id: q.lldd.6
    stem: A Team is built from Player objects that already exist and keep existing if the team is disbanded. Which UML end goes on the Team side?
    options: ["A filled diamond", "A hollow diamond (aggregation)", "A hollow triangle", "Nothing; there is no relationship"]
    answer: 1
    explanation: Aggregation is has-a with shared or independent parts, drawn with a hollow diamond on the whole.
  - id: q.lldd.7
    stem: Why does `Course.enrol` update both `course.students` and `student.courses`?
    options: ["Python requires it", "In a two-way association both ends must agree, so one method updates both and no caller can update only half", "To make the student own the course", "It is a form of inheritance"]
    answer: 1
    explanation: If callers update each list separately, sooner or later one forgets and the two objects disagree.
  - id: q.lldd.8
    stem: Which is the best test of whether to use inheritance between two classes?
    options: ["They share some attributes", "The subclass truly is a kind of the parent and can be used anywhere the parent is expected", "One class holds a list of the other", "One class's methods take the other as an argument"]
    answer: 1
    explanation: Inheritance means is-a and substitutability. Sharing fields or holding references are association, aggregation or composition.
assignment: >
  Take the class diagram from your design doc (or draw one for a project now) and label every link with one of
  the five relationships and its multiplicities. For each composition, check the code really creates and keeps
  its parts; for each two-way association, check one method updates both ends.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Is-a, knows-a, uses-a

Inheritance (hollow triangle, pointing at the parent) means the subclass is a kind of the parent and can stand in
for it. Association (a plain line, with an arrow if only one side can navigate) means one object keeps a
reference to another, with no ownership: students and courses. Dependency (dashed arrow) is the weakest link:
a class only receives another as an argument or creates it briefly inside one method.

## Has-a: aggregation versus composition

Both say "the whole has parts", and both put a diamond on the whole. Aggregation (hollow diamond) means the
parts are created elsewhere, passed in, may be shared and outlive the whole. Composition (filled diamond) means
the whole creates its parts, does not hand them out for keeping, and the parts die with it. In Python the test is
in the code: who calls the part's constructor, and who else holds a reference. In a database, composition often
becomes a foreign key with cascade delete.

## Multiplicity and two-way links

Put a multiplicity at each end: `1`, `0..1`, `*`, `1..*`. Read it at the far end ("one order has one or more
lines"). Prefer one-way navigation when it is enough; a two-way association doubles the bookkeeping. When you do
need both directions, update both ends in a single method so they cannot drift apart.
