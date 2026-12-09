---
id: lesson.lld.creational-factory-builder
title: "Creational patterns: factory and builder"
type: text
track: lld
topics: [Design patterns]
est_min: 45
objectives:
  - Explain what a design pattern is (a named, reusable shape for a common design problem) and why naming it helps a team.
  - Write a factory in idiomatic Python, from a plain dict of classes to a `@classmethod` alternative constructor, so callers do not hard-code which class to create.
  - Write a builder for an object that is assembled step by step and checked once at the end.
  - Recognise when keyword arguments, defaults and a dataclass already do the job, so no pattern is needed.
prerequisites: [lesson.lld.composition-inheritance-protocols, lesson.lld.single-responsibility-open-closed]
real_world: >
  Real code creates objects whose exact class depends on configuration or input: which storage backend, which
  file format, which payment provider. If every caller writes its own `if kind == "csv": ... elif ...`, adding a
  format means hunting down every copy. A factory keeps that choice in one place. Builders show up wherever an
  object has many optional parts that are added in steps, such as SQL query builders, HTTP request builders and
  test-data builders. Many classic pattern books were written for languages without keyword arguments or
  first-class functions, so in Python several patterns shrink to a few lines or disappear.
visual: |
  FACTORY: callers ask by name, one place knows the classes
     export(rows, "csv") ──► make_exporter("csv") ──► EXPORTERS = {"csv":  CsvExporter,
                                     │                             "json": JsonExporter}
                                     └──► returns an object with .export(rows) -> str

  BUILDER: add parts in steps, validate once in build()
     QueryBuilder("notes") .select("id","title") .where("likes >= %s", 3) .order_by("id") .limit(10)
                                                                                           │
                                                                                     .build()
                                                                                           ▼
     ("SELECT id, title FROM notes WHERE likes >= %s ORDER BY id LIMIT 10", (3,))   immutable Query
visual_alt: >
  Top: callers ask a factory function for an exporter by name. A dictionary inside the factory maps "csv" to
  CsvExporter and "json" to JsonExporter, and the factory returns an object with an export method. Bottom: a
  QueryBuilder for the notes table gets select, where, order_by and limit calls chained one after another, then
  build turns them into a SQL string with placeholders and a tuple of parameters.
visual_caption: A factory decides which class to create; a builder decides how one complex object is put together.
references:
  - {resource: refactoring-guru-python, role: primary, note: "Read the Factory Method and Builder pages in the creational patterns section; compare their structure with the smaller Python versions here."}
  - {resource: yt-gauravsen-lld, role: supplementary, note: "Watch a design-pattern video from the playlist and note which problem the pattern solves before the code appears."}
  - {resource: python-tutorial, role: supplementary, note: "Re-read the Classes chapter if @classmethod or class attributes feel new."}
walkthrough: |
  # Factory and builder in idiomatic Python. Run: python3 creational.py
  import csv
  import io
  import json
  from dataclasses import dataclass, field
  from typing import Protocol


  # ===== FACTORY =====
  class Exporter(Protocol):
      def export(self, rows: list[dict]) -> str: ...


  class CsvExporter:
      def export(self, rows: list[dict]) -> str:
          buf = io.StringIO()
          writer = csv.DictWriter(buf, fieldnames=list(rows[0]), lineterminator="\n")
          writer.writeheader()
          writer.writerows(rows)
          return buf.getvalue()


  class JsonExporter:
      def __init__(self, indent: int | None = None) -> None:
          self.indent = indent

      def export(self, rows: list[dict]) -> str:
          return json.dumps(rows, indent=self.indent)


  # The whole "factory": one dict and one function. Adding a format = one new line here.
  EXPORTERS: dict[str, type] = {"csv": CsvExporter, "json": JsonExporter}


  def make_exporter(kind: str, **options) -> Exporter:
      try:
          cls = EXPORTERS[kind]
      except KeyError:
          raise ValueError(f"unknown format {kind!r}; choose from {sorted(EXPORTERS)}") from None
      return cls(**options)


  # Another common factory: a @classmethod alternative constructor.
  @dataclass(frozen=True)
  class Money:
      cents: int
      currency: str

      @classmethod
      def parse(cls, text: str) -> "Money":          # "12.50 INR" -> Money(1250, "INR")
          amount, currency = text.split()
          whole, _, frac = amount.partition(".")
          return cls(int(whole) * 100 + int(frac.ljust(2, "0")[:2]), currency.upper())


  # ===== BUILDER =====
  @dataclass(frozen=True)
  class Query:
      sql: str
      params: tuple


  @dataclass
  class QueryBuilder:
      table: str
      _columns: list[str] = field(default_factory=list)
      _wheres: list[str] = field(default_factory=list)
      _params: list = field(default_factory=list)
      _order: str | None = None
      _limit: int | None = None

      def select(self, *columns: str) -> "QueryBuilder":
          self._columns.extend(columns)
          return self                                 # returning self allows chaining

      def where(self, condition: str, *params) -> "QueryBuilder":
          if condition.count("%s") != len(params):
              raise ValueError("one parameter per %s placeholder")
          self._wheres.append(condition)
          self._params.extend(params)
          return self

      def order_by(self, column: str) -> "QueryBuilder":
          self._order = column
          return self

      def limit(self, n: int) -> "QueryBuilder":
          self._limit = n
          return self

      def build(self) -> Query:                       # all checks happen once, here
          if self._limit is not None and self._limit < 1:
              raise ValueError("limit must be at least 1")
          parts = [f"SELECT {', '.join(self._columns) or '*'} FROM {self.table}"]
          if self._wheres:
              parts.append("WHERE " + " AND ".join(self._wheres))
          if self._order:
              parts.append(f"ORDER BY {self._order}")
          if self._limit is not None:
              parts.append(f"LIMIT {self._limit}")
          return Query(" ".join(parts), tuple(self._params))


  # When a builder is NOT needed: keyword arguments with defaults already name every part.
  @dataclass(frozen=True)
  class EmailMessage:
      to: str
      subject: str
      body: str = ""
      cc: tuple[str, ...] = ()
      high_priority: bool = False


  def test_factory() -> None:
      rows = [{"id": 1, "title": "TCP"}, {"id": 2, "title": "DNS"}]
      assert make_exporter("csv").export(rows) == "id,title\n1,TCP\n2,DNS\n"
      assert make_exporter("json").export(rows) == '[{"id": 1, "title": "TCP"}, {"id": 2, "title": "DNS"}]'
      assert make_exporter("json", indent=2).export(rows[:1]).startswith('[\n  {\n    "id": 1')
      try:
          make_exporter("xml")
          raise AssertionError("xml should be refused")
      except ValueError as e:
          print("refused:", e)
      assert Money.parse("12.5 inr") == Money(1250, "INR")
      assert Money.parse("3 USD") == Money(300, "USD")


  def test_builder() -> None:
      q = (QueryBuilder("notes").select("id", "title")
           .where("likes >= %s", 3).where("author = %s", "ana")
           .order_by("id").limit(10).build())
      print(q.sql, q.params)
      assert q.sql == "SELECT id, title FROM notes WHERE likes >= %s AND author = %s ORDER BY id LIMIT 10"
      assert q.params == (3, "ana")
      assert QueryBuilder("notes").build() == Query("SELECT * FROM notes", ())
      for bad in (lambda: QueryBuilder("t").where("a = %s"), lambda: QueryBuilder("t").limit(0).build()):
          try:
              bad()
              raise AssertionError("should have raised")
          except ValueError:
              pass


  def test_plain_dataclass() -> None:
      msg = EmailMessage(to="ana@example.com", subject="Hi", high_priority=True)
      assert msg.cc == () and msg.high_priority


  if __name__ == "__main__":
      test_factory()
      test_builder()
      test_plain_dataclass()
      print("all tests passed")

  # Output:
  # refused: unknown format 'xml'; choose from ['csv', 'json']
  # SELECT id, title FROM notes WHERE likes >= %s AND author = %s ORDER BY id LIMIT 10 (3, 'ana')
  # all tests passed
guided_exercise: >
  Run the walkthrough. Add a `MarkdownExporter` that renders the rows as a Markdown table, and register it with
  one new line in `EXPORTERS`; confirm that no caller and no other class changed (that is the open/closed idea
  from the SOLID lesson). Then add a `.where_in(column, values)` step to `QueryBuilder` that produces
  `column IN (%s, %s, ...)` with one placeholder per value, and refuse an empty list in `build()` or in the step.
  Write a test for each.
independent_exercise: >
  Write a `NotificationFactory` that, given a settings dict such as `{"channel": "sms", "retries": 2}`, returns a
  ready channel object (email, SMS or a fake for tests) wrapped in a retry wrapper when `retries > 0`. Unknown
  channels must raise `ValueError` naming the valid ones. Then decide, in two sentences, whether a builder
  would help for this object or whether keyword arguments are enough, and justify the choice.
quiz:
  - id: q.lldpat.1
    stem: 'Five modules each contain `if fmt == "csv": CsvExporter() elif fmt == "json": JsonExporter()`. What does a factory change?'
    options: ["Nothing; duplication is fine for creation code", "The choice of class lives in one place, so a new format is added once and callers just ask by name", "It makes the exporters faster", "It removes the need for the exporter classes"]
    answer: 1
    explanation: A factory centralises the decision of which class to create. Callers depend on the name and the shared interface, not on the concrete classes.
  - id: q.lldpat.2
    stem: In Python, what is often enough to implement a simple factory?
    options: ["An abstract factory class hierarchy", "A dict that maps names to classes (or functions) plus one small function", "A metaclass", "A global variable per class"]
    answer: 1
    explanation: Classes and functions are objects in Python, so a lookup table is the whole factory. Add classes only when there is real logic to share.
  - id: q.lldpat.3
    stem: Which object most justifies a builder?
    options: ["A point with x and y", "An email with four optional fields that all have sensible defaults", "A SQL query assembled from optional clauses in several steps, with rules that must be checked once it is complete", "A user with a name"]
    answer: 2
    explanation: Builders help when parts are added gradually, possibly in different places, and the result must be validated as a whole. Fixed sets of optional fields are better served by keyword arguments.
  - id: q.lldpat.4
    stem: What does `Money.parse("3 USD")` illustrate?
    options: ["A builder", "A `@classmethod` alternative constructor, a small factory that creates an instance from another representation", "An adapter", "A singleton"]
    answer: 1
    explanation: Alternative constructors such as `datetime.fromisoformat` or `dict.fromkeys` are the most common factory in the standard library.
assignment: >
  In a project of yours, find one place where an object's class is chosen with an if/elif chain on a string or
  a setting. Replace it with a registry dict and a factory function, add a test for an unknown name, and write
  one sentence on whether the change was worth it.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Patterns are names for shapes

A design pattern is a well-known solution shape for a problem that keeps coming back. The value is partly the
code and partly the shared vocabulary: "put a factory in front of the exporters" says a lot in five words. In
Python, functions, classes and modules are ordinary objects, so many patterns from older books become a dict,
a function or a keyword argument. Use the smallest version that solves the problem, and keep the pattern's name
for talking about it.

## Factory: choose the class in one place

A factory is any function or method whose job is to create and return an object, so callers do not decide the
concrete class. The simplest form is a registry dict plus a function that looks the name up and raises a clear
error for unknown names. A `@classmethod` alternative constructor (`Money.parse`, `datetime.fromisoformat`) is a
factory for one class that builds an instance from another form of input. If you only ever create one class
and never switch, a direct call is clearer than a factory.

## Builder: assemble in steps, validate once

A builder collects the parts of a complex object through separate method calls, often chained by returning
`self`, and produces the finished, usually immutable, object in `build()`, where it checks the whole thing.
It earns its place when parts arrive gradually or conditionally, like clauses of a query. When the object just
has many optional fields, a dataclass with defaults and keyword arguments is shorter, already readable at the
call site and harder to misuse.
