---
id: lesson.lld.exercise-ticket-booking
title: "Design exercise: cinema ticket booking"
type: text
track: lld
topics: [Design exercises, Practical object modelling]
est_min: 55
objectives:
  - Write requirements for a booking system, including the rule that matters most - a seat is never sold twice.
  - Model shows, seat holds and bookings, and explain why a short-lived hold sits between "free" and "booked".
  - Implement the core in Python with an injected clock and payment function, and test expiry, declined payment and a race between 20 threads.
  - Say how the same rule is enforced once the data lives in a database and many servers handle requests.
prerequisites: [lesson.lld.exercise-parking-lot, lesson.lld.dependency-inversion, lesson.cs.os.synchronization]
real_world: >
  Cinema, train, flight, concert and hotel booking all share one hard rule: two people must never get the
  same seat, even when thousands try at once for a popular show. They also share the "hold" step: seats are
  reserved for a few minutes while the customer pays, and released if payment does not happen. Getting this
  model right in a small class first makes the database and API version much easier to reason about.
visual: |
  ┌─────────────────────────────────────────┐        ┌─────────────────────────┐
  │ BookingService                          │ 1    * │ Show (frozen)           │
  ├─────────────────────────────────────────┤◆──────►│ id, movie, starts       │
  │ - clock: () -> datetime   (injected)    │        │ seats: frozenset[str]   │
  │ - hold_for: timedelta                   │        │ price_cents             │
  │ - _holds: {id: Hold}                    │        └─────────────────────────┘
  │ - _booked: {show_id: set[seat]}         │ 1    * ┌─────────────────────────┐
  │ - _lock: threading.Lock                 │◆──────►│ Hold                    │
  ├─────────────────────────────────────────┤        │ id, show_id, user,      │
  │ + available(show_id) -> set[seat]      │        │ seats, expires          │
  │ + hold(show_id, user, seats) -> Hold    │        └─────────────────────────┘
  │ + confirm(hold_id, pay) -> Booking      │ 1    * ┌─────────────────────────┐
  └─────────────────────────────────────────┘◆──────►│ Booking (frozen)        │
                                                     │ id, show_id, user,      │
  seat life:  free ──hold──► held ──confirm──► booked│ seats, total_cents      │
                ▲              │                     └─────────────────────────┘
                └── expires ───┘
visual_alt: >
  Class diagram. BookingService owns Shows, Holds and Bookings, and has an injected clock, a hold duration and
  a lock. Show and Booking are frozen. Hold has an expiry time. Below, a seat's life: free, then held after
  hold, then booked after confirm; a hold that expires returns the seat to free.
visual_caption: The hold is its own entity with an expiry; one lock makes "check the seat is free, then take it" a single step.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "After trying this exercise, watch a booking-system design video from the playlist and compare how seat locking is handled."}
  - {resource: python-tutorial, role: supplementary, note: "The multi-threading section in the second standard library tour chapter is enough background for the lock used here."}
walkthrough: |
  # A cinema ticket booking core: holds that expire, confirmed bookings, no double booking.
  # Run: python3 ticket_booking.py
  import threading
  from dataclasses import dataclass, field
  from datetime import datetime, timedelta
  from itertools import count
  from typing import Callable

  Clock = Callable[[], datetime]             # injected, so tests control time


  @dataclass(frozen=True)
  class Show:
      id: str
      movie: str
      starts: datetime
      seats: frozenset[str]                  # e.g. {"A1", "A2", ...}
      price_cents: int


  @dataclass
  class Hold:
      id: int
      show_id: str
      user: str
      seats: frozenset[str]
      expires: datetime


  @dataclass(frozen=True)
  class Booking:
      id: int
      show_id: str
      user: str
      seats: frozenset[str]
      total_cents: int


  class SeatUnavailable(Exception):
      pass


  class HoldExpired(Exception):
      pass


  @dataclass
  class BookingService:
      clock: Clock
      hold_for: timedelta = timedelta(minutes=5)
      _shows: dict[str, Show] = field(default_factory=dict)
      _holds: dict[int, Hold] = field(default_factory=dict)
      _booked: dict[str, set[str]] = field(default_factory=dict)        # show id -> sold seats
      _bookings: list[Booking] = field(default_factory=list)
      _ids: count = field(default_factory=lambda: count(1))
      _lock: threading.Lock = field(default_factory=threading.Lock)

      def add_show(self, show: Show) -> None:
          self._shows[show.id] = show
          self._booked[show.id] = set()

      def _drop_expired(self) -> None:
          now = self.clock()
          for hid in [h.id for h in self._holds.values() if h.expires <= now]:
              del self._holds[hid]

      def _taken(self, show_id: str) -> set[str]:
          held = {s for h in self._holds.values() if h.show_id == show_id for s in h.seats}
          return held | self._booked[show_id]

      def available(self, show_id: str) -> set[str]:
          with self._lock:
              self._drop_expired()
              return set(self._shows[show_id].seats) - self._taken(show_id)

      def hold(self, show_id: str, user: str, seats: set[str]) -> Hold:
          show = self._shows[show_id]
          if not seats or not seats <= show.seats:
              raise ValueError(f"unknown seats: {sorted(seats - show.seats)}")
          with self._lock:                    # check-then-act must be one step, or two users win
              self._drop_expired()
              clash = seats & self._taken(show_id)
              if clash:
                  raise SeatUnavailable(f"seats {sorted(clash)} are not free")
              h = Hold(next(self._ids), show_id, user, frozenset(seats), self.clock() + self.hold_for)
              self._holds[h.id] = h
              return h

      def confirm(self, hold_id: int, pay: Callable[[int], bool]) -> Booking:
          with self._lock:
              self._drop_expired()
              h = self._holds.get(hold_id)
              if h is None:
                  raise HoldExpired(f"hold {hold_id} has expired or does not exist")
              total = len(h.seats) * self._shows[h.show_id].price_cents
              if not pay(total):              # payment gateway is a dependency, faked in tests
                  raise ValueError("payment declined")
              del self._holds[hold_id]
              self._booked[h.show_id] |= h.seats
              b = Booking(next(self._ids), h.show_id, h.user, h.seats, total)
              self._bookings.append(b)
              return b


  class FakeClock:
      def __init__(self, start: datetime) -> None:
          self.now = start

      def __call__(self) -> datetime:
          return self.now


  def test_booking() -> None:
      clock = FakeClock(datetime(2026, 3, 1, 18, 0))
      svc = BookingService(clock)
      seats = frozenset(f"{r}{n}" for r in "AB" for n in range(1, 4))      # A1..A3, B1..B3
      svc.add_show(Show("S1", "The Matrix", datetime(2026, 3, 1, 21, 0), seats, 25000))
      assert len(svc.available("S1")) == 6

      h1 = svc.hold("S1", "user-1", {"A1", "A2"})
      try:
          svc.hold("S1", "user-2", {"A2", "A3"})
          raise AssertionError("A2 is already held")
      except SeatUnavailable as e:
          print("refused:", e)

      b1 = svc.confirm(h1.id, pay=lambda cents: True)
      assert b1.total_cents == 50000 and b1.seats == {"A1", "A2"}
      assert svc.available("S1") == {"A3", "B1", "B2", "B3"}

      # A hold that is not paid in time releases its seats.
      h2 = svc.hold("S1", "user-2", {"B1"})
      clock.now += timedelta(minutes=6)
      assert "B1" in svc.available("S1")
      try:
          svc.confirm(h2.id, pay=lambda cents: True)
          raise AssertionError("expired hold confirmed")
      except HoldExpired:
          pass

      # A declined payment keeps the hold, so the user can retry before it expires.
      h3 = svc.hold("S1", "user-3", {"B2"})
      try:
          svc.confirm(h3.id, pay=lambda cents: False)
      except ValueError:
          pass
      assert "B2" not in svc.available("S1")
      svc.confirm(h3.id, pay=lambda cents: True)


  def test_no_double_booking_under_threads() -> None:
      svc = BookingService(FakeClock(datetime(2026, 3, 1, 18, 0)))
      svc.add_show(Show("S2", "Up", datetime(2026, 3, 1, 20, 0), frozenset({"C1"}), 20000))
      winners, barrier = [], threading.Barrier(20)

      def try_hold(user: str) -> None:
          barrier.wait()                       # start all threads together
          try:
              winners.append(svc.hold("S2", user, {"C1"}))
          except SeatUnavailable:
              pass

      threads = [threading.Thread(target=try_hold, args=(f"u{i}",)) for i in range(20)]
      for t in threads:
          t.start()
      for t in threads:
          t.join()
      assert len(winners) == 1, winners


  if __name__ == "__main__":
      test_booking()
      test_no_double_booking_under_threads()
      print("all tests passed")

  # Output:
  # refused: seats ['A2'] are not free
  # all tests passed
guided_exercise: >
  Run the walkthrough. Then delete the `with self._lock:` line in `hold` (dedent its body) and add
  `time.sleep(0.001)` between computing `clash` and creating the hold. Run the thread test a few times: more
  than one user now wins seat C1. Put the lock back and explain in two sentences why "check the seat is free"
  and "record the hold" must happen as one step. Finally add a test that a user cannot hold a seat that does
  not exist (`Z9`).
independent_exercise: >
  Add `cancel(booking_id)` that frees the seats of a booking, but only until 1 hour before the show starts
  (use the injected clock), and records a refund amount. Add a limit of 6 seats per hold. Write tests for the
  edge cases: exactly 1 hour before, a booking that does not exist, a cancelled booking cancelled again.
quiz:
  - id: q.lldex.5
    stem: Why does the design have a separate `Hold` with an expiry instead of booking seats directly when the user picks them?
    options: ["Holds are faster to store", "Payment takes time; the hold reserves the seats during payment and releases them automatically if the user never pays", "Python cannot store bookings until they are paid", "It is required by the state pattern"]
    answer: 1
    explanation: Without a hold, either two users can pay for the same seat, or abandoned checkouts block seats forever.
  - id: q.lldex.6
    stem: Without the lock, 20 threads call `hold` for the same free seat at the same moment. What can happen?
    options: ["Exactly one always wins", "Several threads can all see the seat as free before any records its hold, so several win", "Python raises a RuntimeError", "All 20 fail"]
    answer: 1
    explanation: Check-then-act is a race. The check and the write must be one atomic step, with a lock here or a unique constraint or row lock in a database.
  - id: q.lldex.7
    stem: The service takes `clock` and `pay` as arguments. What does that mainly make possible?
    options: ["Running without Python", "Testing expiry and declined payments quickly and exactly, with fakes", "Sharing the clock between machines", "Skipping the lock"]
    answer: 1
    explanation: This is dependency inversion. The core depends on small callables, so tests pass a fake clock and a fake payment function.
  - id: q.lldex.8
    stem: The booking data moves to PostgreSQL and the service runs on 4 servers. What replaces the in-process `threading.Lock` for the "never sold twice" rule?
    options: ["Nothing; the lock still works across servers", "A database guarantee such as a unique constraint on (show_id, seat) or a row lock taken inside a transaction", "A longer hold time", "Running only one thread per server"]
    answer: 1
    explanation: A Python lock only protects one process. Across servers the database, which all of them share, must enforce the rule.
assignment: >
  Put the booking core behind a small FastAPI app (`GET /shows/{id}/seats`, `POST /holds`,
  `POST /holds/{id}/confirm`) that keeps state in memory, and write API tests that cover a seat clash (409),
  an expired hold (410 or 409, your choice, written down) and a declined payment (402).
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Requirements and entities

Functional: list shows and their free seats; a user holds one or more seats; a hold lasts 5 minutes; the
user confirms by paying the seats' total; a confirmed booking is permanent. The rule that must never break:
a seat is held or booked by at most one user at a time. Non-goals here: seat maps with prices per row,
discounts, refunds, accounts. Entities: `Show` (fixed once scheduled, so frozen), `Hold` (short-lived, with an
expiry), `Booking` (final, frozen). `BookingService` is the single entry point that owns the rule.

## Time, money and races

Three things make booking harder than it looks, and the design names each one. Time: holds expire, so the
service takes a `clock` callable and tests move a fake clock forward instead of sleeping. Money: payment is an
outside system, passed in as `pay(cents) -> bool`, so a declined payment can be tested and leaves the hold in
place. Races: "is the seat free?" followed by "take it" is two steps; with a lock around both, only one of 20
threads can win. This walkthrough calls `pay` inside the lock to keep the code short. A real service would
not hold a lock during a slow network call: it would mark the hold as "paying", release the lock, call the
gateway, then take the lock again to finish.

## Extensions

Many servers (the database enforces uniqueness: a unique constraint on show and seat for bookings, and a
row lock or conditional update for holds; see the isolation levels lesson), expired holds cleaned up by a
background job instead of on every call, seat categories with different prices (a price strategy per show),
waitlists (an observer notified when a hold expires), and idempotent confirm so a retried payment request does
not book twice.
