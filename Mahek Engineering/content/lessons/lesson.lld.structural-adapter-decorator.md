---
id: lesson.lld.structural-adapter-decorator
title: "Structural patterns: adapter and decorator"
type: text
track: lld
topics: [Design patterns]
est_min: 45
objectives:
  - Write an adapter that lets a class with the wrong interface (often third-party code) fit the interface your code expects.
  - Write a decorator object that wraps another object with the same interface and adds behaviour such as caching or logging.
  - Tell the decorator pattern apart from Python's `@decorator` syntax, and use a function decorator when wrapping one function is enough.
  - Choose where an adapter belongs, so third-party types do not leak through your code.
prerequisites: [lesson.lld.creational-factory-builder, lesson.lld.composition-inheritance-protocols]
real_world: >
  Payment providers, email services and cloud SDKs each have their own method names, argument shapes and error
  types. Code that calls them directly is tied to one vendor and hard to test. Teams put a thin adapter in front
  of each SDK so the rest of the code talks to one interface they own. Wrappers that add caching, retries,
  timing or logging around an existing object, without editing it, are the decorator pattern, and they are
  everywhere in backend code.
visual: |
  ADAPTER: make a foreign interface fit ours
    CheckoutService ──charge(order_id, Money)──► «Protocol» PaymentGateway
                                                        ▲ implements
                                              AcmePayAdapter ──make_payment(amount_paise=…, ref=…)──► AcmeSdk
                                              (translates arguments, results and errors)              (not ours)

  DECORATOR: same interface, extra behaviour, stackable
    caller ──get(id)──► Logged ──► Cached ──► SlowCatalog        each box has get(id)
                       (records)  (hit? return; miss? ask inner, remember)
visual_alt: >
  Top: CheckoutService calls charge on a PaymentGateway protocol. AcmePayAdapter implements that protocol and
  calls the third-party AcmeSdk's make_payment method, translating arguments, results and errors. Bottom: a
  caller calls get on a Logged wrapper, which calls a Cached wrapper, which calls the slow catalog. All three
  have the same get method, so the wrappers can be stacked in any order.
visual_caption: An adapter changes the interface; a decorator keeps the interface and adds behaviour.
references:
  - {resource: refactoring-guru-python, role: primary, note: "Read the Adapter and Decorator pages in the structural patterns section."}
  - {resource: python-tutorial, role: supplementary, note: "Functions are objects; the tutorial's section on defining functions helps before writing function decorators."}
  - {resource: yt-gauravsen-lld, role: supplementary, note: "Look for a pattern video in the playlist and spot where a wrapper keeps the same interface."}
walkthrough: |
  # Adapter and decorator in idiomatic Python. Run: python3 structural.py
  import functools
  from dataclasses import dataclass
  from typing import Protocol


  # ===== ADAPTER =====
  @dataclass(frozen=True)
  class Money:
      cents: int
      currency: str


  class PaymentFailed(Exception):
      """Our own error type: callers never see the vendor's exceptions."""


  class PaymentGateway(Protocol):                       # the interface WE own
      def charge(self, order_id: str, amount: Money) -> str: ...   # returns a payment id


  class AcmeSdkError(Exception):
      pass


  class AcmeSdk:                                        # pretend third-party code we cannot edit
      def make_payment(self, *, amount_paise: int, ref: str) -> dict:
          if amount_paise <= 0:
              raise AcmeSdkError("E42: bad amount")
          return {"status": "OK", "txn": f"acme-{ref}"}


  class AcmePayAdapter:
      """Implements PaymentGateway by translating to and from AcmeSdk."""

      def __init__(self, sdk: AcmeSdk) -> None:
          self.sdk = sdk

      def charge(self, order_id: str, amount: Money) -> str:
          if amount.currency != "INR":
              raise PaymentFailed(f"Acme only takes INR, got {amount.currency}")
          try:
              result = self.sdk.make_payment(amount_paise=amount.cents, ref=order_id)
          except AcmeSdkError as e:
              raise PaymentFailed(str(e)) from e
          return result["txn"]


  class CheckoutService:
      def __init__(self, gateway: PaymentGateway) -> None:   # knows nothing about Acme
          self.gateway = gateway

      def pay(self, order_id: str, amount: Money) -> str:
          return self.gateway.charge(order_id, amount)


  # ===== DECORATOR (the pattern: wrap an object) =====
  class Catalog(Protocol):
      def get(self, product_id: int) -> str: ...


  class SlowCatalog:
      def __init__(self) -> None:
          self.calls = 0

      def get(self, product_id: int) -> str:
          self.calls += 1                               # imagine a database round trip
          return f"product-{product_id}"


  class Cached:
      def __init__(self, inner: Catalog) -> None:
          self.inner, self._memo = inner, {}

      def get(self, product_id: int) -> str:
          if product_id not in self._memo:
              self._memo[product_id] = self.inner.get(product_id)
          return self._memo[product_id]


  class Logged:
      def __init__(self, inner: Catalog, log: list[str]) -> None:
          self.inner, self.log = inner, log

      def get(self, product_id: int) -> str:
          self.log.append(f"get({product_id})")
          return self.inner.get(product_id)


  # ===== Python's @decorator syntax: wraps ONE function =====
  def counted(func):
      @functools.wraps(func)                            # keep the name and docstring
      def wrapper(*args, **kwargs):
          wrapper.calls += 1
          return func(*args, **kwargs)
      wrapper.calls = 0
      return wrapper


  @counted
  def slugify(title: str) -> str:
      """Lower-case and join words with hyphens."""
      return "-".join(title.lower().split())


  def test_adapter() -> None:
      checkout = CheckoutService(AcmePayAdapter(AcmeSdk()))
      assert checkout.pay("ord-7", Money(49900, "INR")) == "acme-ord-7"
      for bad in (Money(0, "INR"), Money(100, "USD")):
          try:
              checkout.pay("ord-8", bad)
              raise AssertionError("should fail")
          except PaymentFailed as e:
              print("payment failed:", e)


  def test_decorator_objects() -> None:
      slow, log = SlowCatalog(), []
      catalog = Logged(Cached(slow), log)               # stack wrappers; caller sees a Catalog
      assert [catalog.get(1), catalog.get(1), catalog.get(2)] == ["product-1", "product-1", "product-2"]
      assert log == ["get(1)", "get(1)", "get(2)"]      # every call is logged ...
      assert slow.calls == 2                            # ... but only misses reach the slow catalog


  def test_function_decorator() -> None:
      assert slugify("Design  Patterns in Python") == "design-patterns-in-python"
      slugify("x")
      assert slugify.calls == 2
      assert slugify.__name__ == "slugify" and "hyphens" in slugify.__doc__


  if __name__ == "__main__":
      test_adapter()
      test_decorator_objects()
      test_function_decorator()
      print("all tests passed")

  # Output:
  # payment failed: E42: bad amount
  # payment failed: Acme only takes INR, got USD
  # all tests passed
guided_exercise: >
  Run the walkthrough. Swap the order of the wrappers to `Cached(Logged(slow, log))` and predict the log before
  running it; explain the difference in one sentence. Then write a second adapter, `FakeGateway`, that records
  charges in a list and can be told to fail, and use it to test `CheckoutService` without touching `AcmeSdk`.
  Finally, look at `functools.lru_cache` in the standard library and note how it does for a single function what
  `Cached` does for an object.
independent_exercise: >
  A weather library gives `get_temp_f(city) -> float` in Fahrenheit and raises `KeyError` for unknown cities.
  Your app expects a `TemperatureSource` Protocol with `celsius(city: str) -> float | None`. Write the adapter
  (converting units and turning the error into `None`), then a `Rounded` decorator that rounds to one decimal
  place and a `Timed` decorator that records how long each call took. Test the three stacked in two different
  orders.
quiz:
  - id: q.lldpat.5
    stem: What is the main job of an adapter?
    options: ["Add caching to an object", "Translate between the interface a class has and the interface your code expects", "Create objects by name", "Notify listeners of changes"]
    answer: 1
    explanation: An adapter changes the shape of calls, arguments, results and errors so a foreign class fits your interface.
  - id: q.lldpat.6
    stem: Why does `AcmePayAdapter` turn `AcmeSdkError` into `PaymentFailed`?
    options: ["Python requires custom exceptions", "So callers handle one error type the app owns, and switching vendors does not change their error handling", "To hide all errors", "Because `AcmeSdkError` cannot be caught"]
    answer: 1
    explanation: If vendor exceptions leak out, every caller becomes tied to that vendor. The adapter is the one place that knows about it.
  - id: q.lldpat.7
    stem: How does a decorator object differ from an adapter?
    options: ["A decorator keeps the same interface as the object it wraps and adds behaviour; an adapter changes the interface", "They are the same thing", "A decorator must use the `@` syntax", "An adapter can only wrap functions"]
    answer: 0
    explanation: Because the decorator has the same interface, callers cannot tell it apart from the original, and decorators can be stacked.
  - id: q.lldpat.8
    stem: You want to count calls to one function. What is the simplest fit?
    options: ["A class hierarchy of counters", "A function decorator written with `@functools.wraps`", "An adapter class", "A builder"]
    answer: 1
    explanation: Python's `@decorator` syntax wraps a single function, which is all that is needed here. Wrapper classes are for whole objects.
assignment: >
  Pick one external service your project calls (an HTTP API, an email sender, a model API). Define a small
  Protocol for what your code needs from it, write an adapter for the real client and a fake for tests, and
  move all imports of the vendor library into the adapter's module.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Adapter: fit a foreign interface to yours

An adapter implements the interface your code wants and, inside, calls a class with a different interface. It
translates names, argument shapes, units, return values and errors. Put adapters at the edge of your system,
around third-party SDKs, so the rest of the code depends on an interface you own. That also gives you a
natural place for a fake in tests. If the mismatch is a single function, an adapter can be one small function.

## Decorator: same interface, more behaviour

A decorator object holds another object with the same interface and adds work before or after passing the call
on: caching, logging, retries, timing, permission checks. Because the interface is unchanged, decorators can be
stacked, and their order matters (a log placed outside a cache sees every call; inside, only misses). The
retry wrapper in the composition lesson is the same pattern.

## The pattern and the `@` syntax

Python's `@decorator` syntax is a related but narrower idea: a function that takes a function and returns a
replacement, applied at definition time. Use it to wrap one function, and use `functools.wraps` so the wrapper
keeps the original's name and docstring. Reach for wrapper classes when you need to wrap a whole object with
several methods, or choose at runtime which wrappers to apply.
