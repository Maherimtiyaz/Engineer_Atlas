---
id: lesson.lld.liskov-interface-segregation
title: "SOLID 2: Liskov substitution and interface segregation"
type: text
track: lld
topics: [SOLID]
est_min: 50
objectives:
  - State the Liskov substitution principle as "a subtype must keep every promise its base type makes" and spot violations such as surprise exceptions and changed side effects.
  - Write a contract test that runs the same checks against every implementation of a type.
  - Apply interface segregation by splitting a wide interface into small Protocols, so a class only promises what it can do.
  - Type functions with the narrowest Protocol they need.
prerequisites: [lesson.lld.single-responsibility-open-closed]
real_world: >
  Liskov violations are a common source of "works in tests, fails in production" bugs: a subclass that raises
  `NotImplementedError` for half its methods, a cache that silently drops writes, a read replica handed to code
  that writes. Fat interfaces cause them, because they force classes to promise things they cannot do. Small,
  honest interfaces let a type checker catch the mistake before it runs, and contract tests catch the rest.
visual: |
  LSP BREAK                                   ISP BREAK (fat interface)
  Rectangle  width, height (settable)         «ABC» Storage: get  keys  put  delete
     ▲                                                 ▲                     ▲
  Square  setting width also sets height      DictStorage (all 4)    ReadOnlySnapshot: put/delete raise!
  stretch(r): r.width = 10                    copy_all(src, dst: Storage)  ── given a snapshot as dst ──► crash
   expects area 10*h, gets 100

  FIX                                         FIX: small Protocols
  «Protocol» Shape: area()                    «Protocol» Reader: get, keys     «Protocol» Writer: put, delete
     ▲            ▲                               ▲          ▲                        ▲
  Rectangle    Square   (frozen; no setters)  DictStorage  ReadOnlySnapshot       DictStorage
                                              copy_all(src: Reader, dst: Writer)  ◄── checker rejects a snapshot as dst
visual_alt: >
  Top left, a Square subclass of a mutable Rectangle: setting its width also changes its height, so a function
  that stretches a rectangle gets the wrong area. Top right, a wide Storage base class with get, keys, put and
  delete, where a read-only snapshot must raise errors from put and delete, so copying into it crashes. Below,
  the fixes: Rectangle and Square as separate immutable shapes that share only an area method, and storage split
  into a Reader protocol and a Writer protocol, so copy_all asks for a Reader and a Writer and a read-only
  snapshot cannot be passed as the destination.
visual_caption: A subtype must keep its base type's promises; small interfaces mean fewer promises to break.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Use the SOLID video in the playlist; compare its Liskov example with the rectangle and square here."}
  - {resource: pep-484, role: supplementary, note: "Background on type hints, which is what lets a type checker reject the wrong Protocol."}
walkthrough: |
  # LSP and ISP, each as a before/after with tests. Run: python3 contracts.py
  from abc import ABC, abstractmethod
  from dataclasses import dataclass
  from typing import Protocol, runtime_checkable


  # ===== LSP BEFORE: Square inherits from a mutable Rectangle =====
  class Rectangle:
      def __init__(self, width: int, height: int) -> None:
          self.width, self.height = width, height

      def area(self) -> int:
          return self.width * self.height


  class Square(Rectangle):
      def __init__(self, side: int) -> None:
          super().__init__(side, side)

      def __setattr__(self, name: str, value: int) -> None:   # keep it square ...
          super().__setattr__("width", value)
          super().__setattr__("height", value)                # ... by breaking Rectangle's promise


  def rectangle_contract(make) -> list[str]:
      """Promises every Rectangle makes. Returns the ones that are broken."""
      broken = []
      r = make(2, 5)
      r.width = 10
      if r.height != 5:
          broken.append("setting width changed height")
      if r.area() != 50:
          broken.append(f"area after width=10 should be 50, got {r.area()}")
      return broken


  # ===== LSP AFTER: no false is-a; immutable shapes share only what is true =====
  class Shape(Protocol):
      def area(self) -> int: ...


  @dataclass(frozen=True)
  class Rect:
      width: int
      height: int

      def area(self) -> int:
          return self.width * self.height

      def with_width(self, width: int) -> "Rect":
          return Rect(width, self.height)


  @dataclass(frozen=True)
  class Sq:
      side: int

      def area(self) -> int:
          return self.side * self.side


  def total_area(shapes: list[Shape]) -> int:
      return sum(s.area() for s in shapes)


  # ===== ISP BEFORE: one wide interface every storage must implement =====
  class Storage(ABC):
      @abstractmethod
      def get(self, key: str) -> str: ...
      @abstractmethod
      def keys(self) -> list[str]: ...
      @abstractmethod
      def put(self, key: str, value: str) -> None: ...
      @abstractmethod
      def delete(self, key: str) -> None: ...


  class ReadOnlySnapshotBefore(Storage):
      def __init__(self, data: dict[str, str]) -> None:
          self._data = dict(data)
      def get(self, key: str) -> str:
          return self._data[key]
      def keys(self) -> list[str]:
          return sorted(self._data)
      def put(self, key: str, value: str) -> None:          # forced to promise it ...
          raise NotImplementedError("snapshot is read-only")  # ... and forced to break it
      def delete(self, key: str) -> None:
          raise NotImplementedError("snapshot is read-only")


  def copy_all_before(src: Storage, dst: Storage) -> None:
      for k in src.keys():
          dst.put(k, src.get(k))


  # ===== ISP AFTER: small Protocols; each class promises only what it does =====
  @runtime_checkable
  class Reader(Protocol):
      def get(self, key: str) -> str: ...
      def keys(self) -> list[str]: ...


  @runtime_checkable
  class Writer(Protocol):
      def put(self, key: str, value: str) -> None: ...
      def delete(self, key: str) -> None: ...


  class DictStorage:                     # a Reader and a Writer
      def __init__(self) -> None:
          self._data: dict[str, str] = {}
      def get(self, key: str) -> str:
          return self._data[key]
      def keys(self) -> list[str]:
          return sorted(self._data)
      def put(self, key: str, value: str) -> None:
          self._data[key] = value
      def delete(self, key: str) -> None:
          self._data.pop(key, None)


  class ReadOnlySnapshot:                # only a Reader: no put, no delete, no lies
      def __init__(self, data: dict[str, str]) -> None:
          self._data = dict(data)
      def get(self, key: str) -> str:
          return self._data[key]
      def keys(self) -> list[str]:
          return sorted(self._data)


  def copy_all(src: Reader, dst: Writer) -> int:   # asks only for what it uses
      for k in src.keys():
          dst.put(k, src.get(k))
      return len(src.keys())


  def test_lsp() -> None:
      assert rectangle_contract(Rectangle) == []
      broken = rectangle_contract(lambda w, h: Square(w))
      print("Square breaks:", broken)
      assert broken                                   # the contract test exposes the violation
      assert total_area([Rect(2, 5), Sq(3), Rect(2, 5).with_width(10)]) == 10 + 9 + 50


  def test_isp() -> None:
      snap = ReadOnlySnapshot({"a": "1", "b": "2"})
      try:
          src, dst = ReadOnlySnapshotBefore({"a": "1"}), ReadOnlySnapshotBefore({})
          copy_all_before(src, dst)            # both are Storage, so it type-checks ...
          raise AssertionError("expected a crash")   # ... but it crashes at runtime
      except NotImplementedError as e:
          print("before:", e)
      target = DictStorage()
      assert copy_all(snap, target) == 2 and target.get("b") == "2"
      assert isinstance(snap, Reader) and not isinstance(snap, Writer)
      assert isinstance(target, Reader) and isinstance(target, Writer)
      # copy_all(target, snap) would be flagged by mypy: "ReadOnlySnapshot" is not a "Writer".


  if __name__ == "__main__":
      test_lsp()
      test_isp()
      print("all tests passed")

  # Output:
  # Square breaks: ['setting width changed height', 'area after width=10 should be 50, got 100']
  # before: snapshot is read-only
  # all tests passed
guided_exercise: >
  Run the walkthrough. Install mypy (`pip install mypy`), add the line `copy_all(target, snap)` at the end of
  `test_isp`, and run `mypy contracts.py`: read the error that names `Writer`, then remove the line. Next, write a
  `writer_contract(make)` function that checks the promises of any Writer (after `put("k", "v")`, a `get("k")`
  returns `"v"`; after `delete("k")` the key is gone) and run it against `DictStorage`. Then write a
  `NullStorage` whose `put` silently does nothing and show that your contract test catches it even though nothing
  raises.
independent_exercise: >
  A `Bird` base class has `eat()` and `fly()`, and `Penguin(Bird)` raises in `fly()`. Write a contract test that
  shows the LSP break, then redesign with small Protocols (`Eater`, `Flyer`) and a function
  `migrate(flock: list[Flyer])` so the type checker rejects a penguin in a migrating flock. Then do the same for a
  `Printer` interface with `print_doc`, `scan`, `fax` and a basic printer that can only print.
quiz:
  - id: q.lldsolid.5
    stem: What does the Liskov substitution principle require?
    options: ["Subclasses must have more methods than their base", "Code written for a base type must keep working, with the same promises kept, when given any subtype", "Every class must have a base class", "Subclasses must not override methods"]
    answer: 1
    explanation: Overriding is fine. Breaking the base type's promises (raising, ignoring input, changing other state) is not.
  - id: q.lldsolid.6
    stem: A subclass overrides `save()` to raise `NotImplementedError`. Which principles are likely being broken?
    options: ["None; that is normal", "LSP (callers of the base type will crash) and often ISP (the base interface forced a promise the class cannot keep)", "Only SRP", "Only OCP"]
    answer: 1
    explanation: Raising from an inherited method is the most common Liskov smell, usually caused by a too-wide interface.
  - id: q.lldsolid.7
    stem: How does interface segregation fix the read-only snapshot problem?
    options: ["By catching NotImplementedError everywhere", "By splitting storage into `Reader` and `Writer` protocols, so the snapshot only claims to be a Reader and `copy_all` asks for a Writer as destination", "By making the snapshot writable", "By removing type hints"]
    answer: 1
    explanation: A class should not be forced to depend on, or promise, methods it does not use or support.
  - id: q.lldsolid.8
    stem: What is a contract test?
    options: ["A test that checks a legal document", "One set of checks for the promises of a type, run against every implementation", "A test that only checks method names", "A test for the base class only"]
    answer: 1
    explanation: It turns the base type's promises into code, so a new implementation that breaks one fails immediately.
assignment: >
  Find one interface (an ABC, a base class or a Protocol) in your code with four or more methods. List which
  callers use which methods, split it into smaller Protocols along those lines, retype each caller with the
  narrowest one, and add a contract test for each Protocol.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Liskov: keep the promises

The Liskov substitution principle (LSP) says that anywhere code expects a base type, any subtype must work
without surprises. A subtype may do more, but it must accept at least the same inputs, keep the same
guarantees about results and side effects, and not raise new kinds of errors. "A square is a rectangle" is true
in geometry and false for a mutable `Rectangle` class whose width and height can be set separately. Check for
LSP with a contract test: one function that checks the base type's promises and runs against every
implementation.

## Interface segregation: small, honest interfaces

The interface segregation principle (ISP) says no class should be forced to depend on methods it does not
use. A wide `Storage` interface forces a read-only snapshot to pretend it can write, which is how LSP breaks
start. Split interfaces by what callers actually need (`Reader`, `Writer`); a class implements as many as are
true for it, and Python Protocols make that cheap because no base class is needed.

## Type with the narrowest interface

A function should ask for the smallest Protocol it uses: `copy_all(src: Reader, dst: Writer)`. That documents
what it touches, lets more objects be passed in, and lets mypy reject a read-only object as a destination before
the code ever runs. Runtime `isinstance` checks against a `@runtime_checkable` Protocol only see method names,
so rely on the type checker and contract tests for the rest.
