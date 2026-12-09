---
id: lesson.lld.composition-inheritance-protocols
title: Composition over inheritance, ABCs and Protocols
type: text
track: lld
topics: [Composition, Inheritance]
est_min: 50
objectives:
  - Spot an inheritance tree that grows one subclass per combination of features, and replace it with composition.
  - Build behaviour by giving an object the parts it uses (has-a) and wrapping objects to add features.
  - Use an abstract base class (`abc.ABC`) when subclasses really are kinds of the base and share an algorithm.
  - Describe what a collaborator must do with a `typing.Protocol`, so any object with the right methods fits.
prerequisites: [lesson.lld.dataclasses-and-value-objects]
real_world: >
  Inheritance is the first tool most people learn, so codebases fill up with deep class trees where a change
  to a base class breaks subclasses far away, and every new feature doubles the number of classes. Most
  production Python instead passes small objects into other objects: a service gets a repository, a notifier
  gets a channel, a client gets a retry policy. Python's standard library and type checkers support both
  styles, so knowing which fits saves a painful rewrite later.
visual: |
  INHERITANCE: one class per combination          COMPOSITION: small parts, combined at runtime
                 Notifier                          ┌──────────────┐ channel ┌───────────────────┐
        ┌───────────┴───────────┐                  │ Notifier     │◆───────►│ «Protocol» Channel│
   EmailNotifier           SmsNotifier             │ welcome(user)│         │ send(to, text)    │
        │                       │                  └──────────────┘         └─────────▲─────────┘
   RetryingEmailNotifier   RetryingSmsNotifier                  ┌───────────────┬─────┴────────────┐
        (retry code written twice;                          FakeEmail       FakeSms       Retrying(inner)
         push + logging = more classes)                     (no base class needed)   wraps any Channel

   ABC: real "is a" with a shared algorithm
   Report.render() = header + rows + footer   ◄── SalesReport, StockReport fill in header() and rows()
visual_alt: >
  On the left, an inheritance tree: a Notifier base with Email and SMS subclasses, each with its own retrying
  subclass, so the retry code is written twice and every new feature adds more classes. On the right, a Notifier
  that holds a Channel, where Channel is a Protocol with a send method; FakeEmail, FakeSms and a Retrying wrapper
  all satisfy it without a common base class. At the bottom, an abstract Report base class whose render method
  calls header and rows, which the SalesReport and StockReport subclasses fill in.
visual_caption: Prefer has-a; use is-a when the subclass truly is a kind of the base and reuses its algorithm.
references:
  - {resource: python-tutorial, role: primary, note: "Read the Inheritance part of the Classes chapter."}
  - {resource: pep-484, role: supplementary, note: "The type-hint basics behind Protocols; structural typing with Protocol builds on them."}
  - {resource: yt-gauravsen-lld, role: supplementary, note: "Pick an early object modelling video and notice where it chooses has-a over is-a."}
walkthrough: |
  # Composition, Protocols and ABCs. Run: python3 notify.py
  from abc import ABC, abstractmethod
  from typing import Protocol, runtime_checkable


  # BEFORE: features added by subclassing. The retry loop exists twice, and adding a
  # push channel or logging would mean even more classes (channels x features).
  class EmailNotifierOld:
      def send(self, to: str, text: str) -> None:
          print(f"email to {to}: {text}")


  class RetryingEmailNotifierOld(EmailNotifierOld):
      def send(self, to: str, text: str) -> None:
          for attempt in range(3):
              try:
                  return super().send(to, text)
              except ConnectionError:
                  if attempt == 2:
                      raise

  # (and the same again for RetryingSmsNotifierOld ...)


  # AFTER: describe what a channel must do, then combine small parts.
  @runtime_checkable
  class Channel(Protocol):
      def send(self, to: str, text: str) -> None: ...


  class FakeEmail:                     # no base class: having send() is enough
      def __init__(self, fail_times: int = 0) -> None:
          self.sent: list[tuple[str, str]] = []
          self.fail_times = fail_times

      def send(self, to: str, text: str) -> None:
          if self.fail_times > 0:
              self.fail_times -= 1
              raise ConnectionError("mail server did not answer")
          self.sent.append((to, text))


  class FakeSms(FakeEmail):            # a test double; reusing FakeEmail here is fine
      pass


  class Retrying:
      """Wraps any Channel and retries it. It is a Channel itself, so wrappers stack."""

      def __init__(self, inner: Channel, attempts: int = 3) -> None:
          if attempts < 1:
              raise ValueError("attempts must be at least 1")
          self.inner, self.attempts = inner, attempts

      def send(self, to: str, text: str) -> None:
          for attempt in range(1, self.attempts + 1):
              try:
                  return self.inner.send(to, text)
              except ConnectionError:
                  if attempt == self.attempts:
                      raise


  class Notifier:
      def __init__(self, channel: Channel) -> None:   # has-a: given its channel
          self.channel = channel

      def welcome(self, user: str) -> None:
          self.channel.send(user, f"Welcome, {user}!")


  # ABC: inheritance that fits. Every report IS a report and reuses render().
  class Report(ABC):
      def render(self) -> str:                         # the shared algorithm
          return "\n".join([self.header(), *self.rows(), "-- end --"])

      @abstractmethod
      def header(self) -> str: ...

      @abstractmethod
      def rows(self) -> list[str]: ...


  class StockReport(Report):
      def __init__(self, stock: dict[str, int]) -> None:
          self.stock = stock

      def header(self) -> str:
          return "STOCK"

      def rows(self) -> list[str]:
          return [f"{sku}: {n}" for sku, n in sorted(self.stock.items())]


  class HalfDoneReport(Report):                        # forgot rows()
      def header(self) -> str:
          return "?"


  def test_composition() -> None:
      email = FakeEmail(fail_times=2)
      Notifier(Retrying(email, attempts=3)).welcome("ana")
      assert email.sent == [("ana", "Welcome, ana!")]   # two failures, third try worked

      sms = FakeSms(fail_times=5)
      try:
          Notifier(Retrying(sms, attempts=3)).welcome("ben")
          raise AssertionError("should have given up")
      except ConnectionError:
          pass
      assert sms.sent == [] and sms.fail_times == 2     # exactly 3 attempts were made

      for obj in (FakeEmail(), FakeSms(), Retrying(FakeEmail())):
          assert isinstance(obj, Channel)               # structural: no inheritance from Channel
      assert not isinstance("not a channel", Channel)


  def test_abc() -> None:
      assert StockReport({"pen": 4, "cup": 2}).render() == "STOCK\ncup: 2\npen: 4\n-- end --"
      for cls in (Report, HalfDoneReport):
          try:
              cls()
              raise AssertionError(f"{cls.__name__} should not be instantiable")
          except TypeError as e:
              print("refused:", e)


  if __name__ == "__main__":
      test_composition()
      test_abc()
      print("all tests passed")

  # Output:
  # refused: Can't instantiate abstract class Report without an implementation for abstract methods 'header', 'rows'
  # refused: Can't instantiate abstract class HalfDoneReport without an implementation for abstract method 'rows'
  # all tests passed
guided_exercise: >
  Run the walkthrough (the output shown is from Python 3.13; other versions may word the two error messages
  differently). Add a `Logging` wrapper that records each `(to, text)` in a list and then calls its
  inner channel. Without editing `Notifier`, `Retrying` or the fakes, build
  `Notifier(Logging(Retrying(FakeEmail(fail_times=1))))` and check that the message is logged once and sent
  once. Then swap the order to `Retrying(Logging(...))` and explain why the log now has two entries. Count how
  many subclasses the BEFORE design would need for email, SMS and push, each with or without retry and logging.
independent_exercise: >
  Model a parking lot's vehicles. First sketch the inheritance version (`Vehicle`, `Car`, `ElectricCar`,
  `Bike`, `ElectricBike`, ...) and note where it repeats itself. Then write a composition version: a frozen
  `Vehicle` dataclass with a `size` and an optional `Battery` part, a `Spot` Protocol with `fits(vehicle)`, and
  two spot classes (regular and charging). Write tests that an electric bike fits a charging spot and a car does
  not fit a bike spot. Explain in two sentences where, if anywhere, an ABC would help.
quiz:
  - id: q.lldobj.9
    stem: A codebase has `EmailNotifier`, `SmsNotifier`, `RetryingEmailNotifier` and `RetryingSmsNotifier`, and logging is next. What does composition change?
    options: ["Nothing; four classes is the minimum", "Channels and features become separate objects combined at runtime, so each new feature is one class instead of one per channel", "It removes the need for tests", "It makes every class abstract"]
    answer: 1
    explanation: Inheritance multiplies classes (channels times features). Composition adds them (channels plus features).
  - id: q.lldobj.10
    stem: When is inheritance a good fit?
    options: ["Whenever two classes share one line of code", "When the subclass truly is a kind of the base, can be used anywhere the base is, and reuses its behaviour", "Always, because it is the main idea of OOP", "Never in Python"]
    answer: 1
    explanation: A real is-a relationship with a shared algorithm, like the Report base class, is where inheritance pays off.
  - id: q.lldobj.11
    stem: What happens when you instantiate a subclass of an ABC that has not implemented every `@abstractmethod`?
    options: ["It works until the missing method is called", "Python raises TypeError when the object is created", "The method returns None", "Python adds an empty method"]
    answer: 1
    explanation: The ABC catches the half-finished class early, at construction, not deep inside a later call.
  - id: q.lldobj.12
    stem: "`FakeEmail` does not inherit from `Channel`, yet a type checker accepts it where a `Channel` is expected. Why?"
    options: ["Type checkers ignore classes", "`Channel` is a Protocol, which uses structural typing: any object with a matching `send` method fits", "Every class inherits from Protocol", "Because of `@dataclass`"]
    answer: 1
    explanation: Protocols describe what an object can do, not what it descends from, which suits fakes and third-party classes.
assignment: >
  Find a class hierarchy in your own code (or in an open-source project you use) with three or more levels.
  Write a short note on which links are a real is-a and which are code reuse, then refactor one reuse link into
  composition with a Protocol for the part, keeping the existing tests green.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Has-a before is-a

Inheritance couples a subclass to every detail of its base: change the base and subclasses you never opened can
break. When features are added by subclassing, the class count grows as a product, channels times features.
Composition gives an object the parts it uses (a `Notifier` has a `Channel`) and adds features by wrapping
(`Retrying` holds another channel and is one itself). Parts are small, tested on their own and combined at
runtime, so a new feature is one new class.

## When inheritance fits, and ABCs

Inherit when the subclass really is a kind of the base, can be used wherever the base is expected, and reuses
the base's behaviour, such as a fixed `render` algorithm with steps the subclasses fill in. Mark the steps with
`@abstractmethod` on an `abc.ABC` base: Python then refuses to create a subclass that forgot one, with a clear
`TypeError`. Keep hierarchies shallow; one or two levels is usually enough.

## Protocols: describe the shape, not the family

A `typing.Protocol` lists the methods a collaborator needs. Any class with those methods fits, with no import of
the protocol and no common base, which is ideal for test fakes and third-party objects. Type checkers such as
mypy check it statically; add `@runtime_checkable` only if you need `isinstance`, which checks that the methods
exist but not their signatures. Use an ABC when you want shared code or a forced registration; use a Protocol
when you only want to name the shape.
