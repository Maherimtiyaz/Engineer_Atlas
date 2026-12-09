---
id: lesson.lld.reading-class-diagrams
title: Reading and drawing class diagrams
type: text
track: lld
topics: [UML, Class diagrams]
est_min: 45
objectives:
  - Read a UML class box, with its name, attributes, methods, types and visibility markers (+ public, - private, # protected).
  - Read the common arrows and multiplicities, such as inheritance and "one member has many loans".
  - Draw a class diagram as plain text, in ASCII or in Mermaid's `classDiagram` syntax, and keep it next to the code.
  - Decide how much detail a diagram needs for its purpose, from a whiteboard sketch to a design review.
prerequisites: [lesson.lld.dataclasses-and-value-objects, lesson.lld.composition-inheritance-protocols]
real_world: >
  Design discussions, design documents and low-level design interviews all use class diagrams to show the
  shape of a solution before, or instead of, reading the code. A diagram written as text (Mermaid or ASCII)
  lives in the repository, shows up in code review and renders on many documentation and code hosting sites,
  so it is updated alongside the code instead of going stale in a drawing tool. You do not need all of UML;
  a small, consistent subset is what most teams use.
visual: |
  ┌──────────────────────────┐         ┌──────────────────┐
  │ Member                   │ 1     * │ Loan             │
  ├──────────────────────────┤────────►├──────────────────┤ 1   ┌───────────┐
  │ + id: int                │ _loans  │ + due: date      │────►│ Book      │
  │ + name: str              │         └──────────────────┘ book├───────────┤
  │ - _loans: list[Loan]     │                                  │ + isbn    │
  ├──────────────────────────┤                                  │ + title   │
  │ + borrow(book, today)    │                                  └───────────┘
  │ + can_borrow() -> bool   │
  └────────────△─────────────┘    △ hollow triangle = inheritance ("is a")
               │                  ──► plain arrow  = association ("knows about")
     ┌─────────┴────────┐         1, *            = multiplicity (exactly one, many)
     │ StaffMember      │         + public   - private   # protected
     │ + desk: str      │
     └──────────────────┘
visual_alt: >
  A Member class box with three sections: the name, then attributes id, name and a private list of loans, then
  methods borrow and can_borrow. An arrow from Member to Loan is labelled 1 to many. Loan has a due date and an
  arrow to exactly one Book, which has isbn and title. StaffMember sits below Member and connects to it with a
  hollow triangle, meaning StaffMember is a Member. A legend explains the triangle, the plain arrow, the
  multiplicities and the visibility symbols.
visual_caption: Three compartments per class, arrows for relationships, numbers for how many.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Watch an object-modelling video from the playlist and redraw its classes as a text diagram while you watch."}
  - {resource: refactoring-guru-python, role: supplementary, note: "Each pattern page has a structure diagram; practise reading the boxes and arrows before reading the code."}
  - {resource: python-tutorial, role: supplementary, note: "The Classes chapter covers the private-name convention behind the - marker."}
walkthrough: |
  # Draw a class diagram from Python classes. Run: python3 diagram.py
  import inspect
  import typing
  from dataclasses import dataclass, field
  from datetime import date, timedelta


  # ===== the model we want to draw =====
  @dataclass
  class Book:
      isbn: str
      title: str

      def label(self) -> str:
          return f"{self.title} ({self.isbn})"


  @dataclass
  class Member:
      id: int
      name: str
      _loans: list["Loan"] = field(default_factory=list)   # leading _ = private by convention

      def borrow(self, book: Book, today: date) -> "Loan":
          loan = Loan(book, self, today + timedelta(days=14))
          self._loans.append(loan)
          return loan

      def can_borrow(self) -> bool:
          return len(self._loans) < 3


  @dataclass
  class StaffMember(Member):
      desk: str = "front"


  @dataclass
  class Loan:
      book: Book
      member: Member
      due: date


  # ===== the drawing code =====
  def visibility(name: str) -> str:
      return "-" if name.startswith("_") else "+"


  def type_name(tp) -> str:
      if typing.get_origin(tp) is list:
          return f"List~{type_name(typing.get_args(tp)[0])}~"   # Mermaid writes generics with ~
      return getattr(tp, "__name__", str(tp))


  def own_fields(cls) -> dict:
      hints = typing.get_type_hints(cls)
      inherited = {n for base in cls.__bases__ if base is not object for n in typing.get_type_hints(base)}
      return {n: t for n, t in hints.items() if n not in inherited}


  def own_methods(cls) -> list[str]:
      out = []
      for name, fn in cls.__dict__.items():
          if inspect.isfunction(fn) and not name.startswith("__"):
              sig = inspect.signature(fn)
              params = [p for p in sig.parameters if p != "self"]
              ret = type_name(typing.get_type_hints(fn).get("return"))
              out.append(f"{visibility(name)}{name}({', '.join(params)}) {ret}")
      return out


  def to_mermaid(classes: list[type]) -> str:
      known = set(classes)
      lines = ["classDiagram"]
      for cls in classes:
          lines.append(f"    class {cls.__name__} {{")
          for name, tp in own_fields(cls).items():
              lines.append(f"        {visibility(name)}{type_name(tp)} {name}")
          for m in own_methods(cls):
              lines.append(f"        {m}")
          lines.append("    }")
      for cls in classes:
          for base in cls.__bases__:
              if base in known:
                  lines.append(f"    {base.__name__} <|-- {cls.__name__}")
          for name, tp in own_fields(cls).items():
              if typing.get_origin(tp) is list and typing.get_args(tp)[0] in known:
                  lines.append(f'    {cls.__name__} "1" --> "*" {typing.get_args(tp)[0].__name__} : {name}')
              elif tp in known:
                  lines.append(f'    {cls.__name__} --> "1" {tp.__name__} : {name}')
      return "\n".join(lines)


  def test_diagram() -> None:
      text = to_mermaid([Book, Member, StaffMember, Loan])
      print(text)
      assert "        +str isbn" in text
      assert "        -List~Loan~ _loans" in text
      assert "        +borrow(book, today) Loan" in text
      assert "    Member <|-- StaffMember" in text
      assert '    Member "1" --> "*" Loan : _loans' in text
      assert '    Loan --> "1" Book : book' in text
      assert "+int id" not in text.split("class StaffMember")[1].split("}")[0]   # inherited, not repeated


  def test_model_still_works() -> None:
      ana = Member(1, "Ana")
      loan = ana.borrow(Book("978-0", "Clean Code"), date(2026, 1, 1))
      assert loan.due == date(2026, 1, 15) and ana.can_borrow()


  if __name__ == "__main__":
      test_diagram()
      test_model_still_works()
      print("all tests passed")

  # Output:
  # classDiagram
  #     class Book {
  #         +str isbn
  #         +str title
  #         +label() str
  #     }
  #     class Member {
  #         +int id
  #         +str name
  #         -List~Loan~ _loans
  #         +borrow(book, today) Loan
  #         +can_borrow() bool
  #     }
  #     class StaffMember {
  #         +str desk
  #     }
  #     class Loan {
  #         +Book book
  #         +Member member
  #         +date due
  #     }
  #     Member "1" --> "*" Loan : _loans
  #     Member <|-- StaffMember
  #     Loan --> "1" Book : book
  #     Loan --> "1" Member : member
  # all tests passed
guided_exercise: >
  Run the walkthrough and paste the printed text into any Mermaid live editor or a Markdown file on a site that
  renders Mermaid, and compare the picture with the ASCII diagram above. Then add a `Library` class that holds
  a list of books and a list of members, and a `Fine` class with an amount, linked to one loan. Regenerate the
  diagram and check that the new arrows and multiplicities say what you meant. Finally, mark `can_borrow` private
  by renaming it and see the marker change.
independent_exercise: >
  Draw, by hand in ASCII or Mermaid, a class diagram for a food-delivery order: Customer, Restaurant, MenuItem,
  Order, OrderLine and DeliveryAgent. Show attributes with types, two or three key methods per class, visibility,
  and multiplicities on every association. Then write the Python dataclasses for it and run the walkthrough's
  `to_mermaid` on them; list every place where your hand-drawn diagram and the generated one disagree, and decide
  which one was wrong.
quiz:
  - id: q.lldd.1
    stem: In a class box, what do the three compartments hold, from top to bottom?
    options: ["Methods, attributes, name", "Name, attributes, methods", "Name, methods, tests", "Attributes, name, methods"]
    answer: 1
    explanation: The class name comes first, then its data (attributes), then its behaviour (methods).
  - id: q.lldd.2
    stem: "What does `- _loans: list[Loan]` tell you?"
    options: ["The attribute is deleted", "A private attribute named _loans holding a list of Loan objects", "A method that returns loans", "A public constant"]
    answer: 1
    explanation: The minus sign marks private visibility; in Python that is the leading-underscore convention.
  - id: q.lldd.3
    stem: An arrow from Member to Loan is labelled `1` at Member and `*` at Loan. What does it say?
    options: ["Each loan has many members", "One member can have many loans, and each loan belongs to one member", "There is one loan in total", "Member inherits from Loan"]
    answer: 1
    explanation: Multiplicities are read at the far end. Each member relates to many (*) loans; each loan relates to one (1) member.
  - id: q.lldd.4
    stem: In Mermaid, what does `Member <|-- StaffMember` draw?
    options: ["StaffMember holds a Member", "Inheritance: StaffMember is a Member (hollow triangle at Member)", "A dependency from Member to StaffMember", "A one-to-many association"]
    answer: 1
    explanation: The `<|` end is the hollow triangle and points at the parent class.
assignment: >
  Add a `docs/design.md` to one of your projects with a Mermaid class diagram of its main domain classes (five to
  eight), written by hand. Keep only the attributes and methods that explain the design, and link the diagram
  from the README.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## The class box

A class is a box with up to three compartments: the name, the attributes and the methods. Attributes are
written `name: type` (or `type name` in Mermaid), methods as `name(params) -> return`. A visibility marker
goes in front: `+` public, `-` private, `#` protected; in Python these map to naming conventions, not
enforced rules. Abstract classes and interfaces are marked with italics or a label such as «abstract» or
«interface». Leave compartments empty or out when they do not help the reader.

## Arrows and numbers

Lines between boxes are relationships. A hollow triangle points from a subclass to its parent (is-a). A plain
line or arrow is an association: one class holds or uses a reference to another, with the arrow pointing in
the direction it can navigate. Multiplicities near each end say how many: `1`, `0..1`, `*` (many) or `1..*`.
The next lesson adds the diamonds for aggregation and composition.

## Diagrams as text

Mermaid's `classDiagram` and a careful ASCII sketch are both plain text, so they can be reviewed in a pull
request and kept next to the code. Match the detail to the job: a whiteboard sketch shows names and arrows only;
a design review adds key methods, types and multiplicities. A diagram generated from code shows what exists; one
drawn by hand shows what you intend. Comparing the two is a quick way to catch design drift.
