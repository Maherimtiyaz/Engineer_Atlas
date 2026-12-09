---
id: lesson.lld.exercise-parking-lot
title: "Design exercise: a parking lot"
type: text
track: lld
topics: [Design exercises, Practical object modelling]
est_min: 50
objectives:
  - Turn a vague prompt ("design a parking lot") into a short list of requirements and explicit non-goals.
  - Pick the entities and value objects from the requirements, and draw them as a class diagram before coding.
  - Implement the core in Python with a spot-allocation rule and a pricing strategy, and test the rules that matter.
  - Extend the design (new vehicle sizes, new pricing, reservations) and say which classes each change touches.
prerequisites: [lesson.lld.requirements-to-classes, lesson.lld.behavioural-strategy-observer-state]
real_world: >
  The parking lot is the most common low-level design interview question because it is small enough to finish
  in 45 minutes and still has real rules: sizes that fit, a fee that depends on time, a lot that fills up.
  The same shape (a pool of typed resources, an allocation rule, a ticket, a bill) appears in hotel rooms,
  cloud machine pools, warehouse bins and meeting-room booking.
visual: |
  ┌───────────────────────────────┐ 1     * ┌──────────────┐ 1    * ┌──────────────────────┐
  │ ParkingLot                    │◆───────►│ Level        │◆──────►│ Spot                 │
  ├───────────────────────────────┤         ├──────────────┤        ├──────────────────────┤
  │ - _active: {id: Ticket}       │         │ number: int  │        │ id: str              │
  │ - _parked: set[plate]         │         │ free_count() │        │ size: Size           │
  ├───────────────────────────────┤         └──────────────┘        │ vehicle: Vehicle|None│
  │ + park(vehicle, at) -> Ticket │                                 │ fits(vehicle) -> bool│
  │ + leave(ticket_id, at) -> fee │                                 └──────────┬───────────┘
  │ + free_spots() -> {Size: n}   │                                            │ 0..1
  └──────┬─────────────┬──────────┘                                            ▼
         │ creates     │ uses       «Protocol»              ┌──────────────────────────────┐
         ▼             └──────────► FeePolicy ◄ ─ ─ ─ ─ ─ ─ │ HourlyFee                    │
  ┌──────────────┐                  fee(size, stay) -> int  │ cents_per_hour, free_minutes │
  │ Ticket       │  (frozen)                                └──────────────────────────────┘
  │ id, plate,   │                  ┌─────────────────────┐   ┌────────────────────────────┐
  │ spot_id,     │                  │ Vehicle (frozen)    │──►│ Size (IntEnum)             │
  │ entered      │                  │ plate, size         │   │ MOTORCYCLE < COMPACT <     │
  └──────────────┘                  └─────────────────────┘   │ LARGE                      │
                                                              └────────────────────────────┘
visual_alt: >
  Class diagram. ParkingLot owns many Levels, and each Level owns many Spots. A Spot holds zero or one Vehicle.
  ParkingLot creates Tickets and uses a FeePolicy protocol, which HourlyFee implements with a rate per hour per
  size and some free minutes. Vehicle and Ticket are frozen value objects. Size is an ordered enum: motorcycle,
  then compact, then large.
visual_caption: Composition (filled diamonds) for things the lot owns; a Protocol for the part that changes most often, pricing.
references:
  - {resource: yt-gauravsen-lld, role: primary, note: "Watch one design-exercise video from the playlist after you have tried this one yourself, and compare the entities chosen."}
  - {resource: refactoring-guru-python, role: supplementary, note: "Read the Strategy pattern page; FeePolicy here is a strategy."}
walkthrough: |
  # A parking lot: the core model and its tests. Run: python3 parking_lot.py
  from dataclasses import dataclass, field
  from datetime import datetime, timedelta
  from enum import IntEnum
  from itertools import count
  from typing import Protocol


  class Size(IntEnum):                       # ordered: a vehicle fits any spot of its size or bigger
      MOTORCYCLE = 1
      COMPACT = 2
      LARGE = 3


  @dataclass(frozen=True)
  class Vehicle:                             # value object: two vehicles with the same plate are the same
      plate: str
      size: Size


  @dataclass
  class Spot:
      id: str
      size: Size
      vehicle: Vehicle | None = None

      def fits(self, v: Vehicle) -> bool:
          return self.vehicle is None and v.size <= self.size


  @dataclass
  class Level:
      number: int
      spots: list[Spot]

      def free_count(self, size: Size) -> int:
          return sum(1 for s in self.spots if s.vehicle is None and s.size == size)


  @dataclass(frozen=True)
  class Ticket:
      id: int
      plate: str
      spot_id: str
      entered: datetime


  class LotFull(Exception):
      pass


  class UnknownTicket(Exception):
      pass


  class FeePolicy(Protocol):                 # strategy: how much a stay costs
      def fee(self, size: Size, stay: timedelta) -> int: ...


  @dataclass
  class HourlyFee:
      cents_per_hour: dict[Size, int]
      free_minutes: int = 15

      def fee(self, size: Size, stay: timedelta) -> int:
          minutes = int(stay.total_seconds() // 60)
          if minutes <= self.free_minutes:
              return 0
          hours = -(-minutes // 60)          # every started hour is charged (ceiling division)
          return hours * self.cents_per_hour[size]


  @dataclass
  class ParkingLot:
      levels: list[Level]
      pricing: FeePolicy
      _active: dict[int, Ticket] = field(default_factory=dict)
      _parked: set[str] = field(default_factory=set)
      _ids: count = field(default_factory=lambda: count(1))

      def _find_spot(self, v: Vehicle) -> Spot | None:
          # smallest spot that fits, lowest level first, so large spots stay free for large vehicles
          candidates = [s for lv in self.levels for s in lv.spots if s.fits(v)]
          return min(candidates, key=lambda s: s.size, default=None)

      def _spot(self, spot_id: str) -> Spot:
          return next(s for lv in self.levels for s in lv.spots if s.id == spot_id)

      def park(self, v: Vehicle, at: datetime) -> Ticket:
          if v.plate in self._parked:
              raise ValueError(f"{v.plate} is already parked")
          spot = self._find_spot(v)
          if spot is None:
              raise LotFull(f"no free spot for a {v.size.name.lower()}")
          spot.vehicle = v
          ticket = Ticket(next(self._ids), v.plate, spot.id, at)
          self._active[ticket.id] = ticket
          self._parked.add(v.plate)
          return ticket

      def leave(self, ticket_id: int, at: datetime) -> int:
          ticket = self._active.pop(ticket_id, None)
          if ticket is None:
              raise UnknownTicket(f"ticket {ticket_id} is not active")
          spot = self._spot(ticket.spot_id)
          size = spot.vehicle.size
          spot.vehicle = None
          self._parked.discard(ticket.plate)
          return self.pricing.fee(size, at - ticket.entered)

      def free_spots(self) -> dict[Size, int]:
          return {sz: sum(lv.free_count(sz) for lv in self.levels) for sz in Size}


  def make_lot() -> ParkingLot:
      def level(n: int) -> Level:
          sizes = [Size.MOTORCYCLE, Size.COMPACT, Size.COMPACT, Size.LARGE]
          return Level(n, [Spot(f"L{n}-{i}", sz) for i, sz in enumerate(sizes, 1)])
      rates = {Size.MOTORCYCLE: 1000, Size.COMPACT: 2000, Size.LARGE: 4000}
      return ParkingLot([level(1), level(2)], HourlyFee(rates))


  def test_parking_lot() -> None:
      t0 = datetime(2026, 1, 5, 9, 0)
      lot = make_lot()
      assert lot.free_spots() == {Size.MOTORCYCLE: 2, Size.COMPACT: 4, Size.LARGE: 2}

      bike = Vehicle("BIKE-1", Size.MOTORCYCLE)
      car = Vehicle("CAR-1", Size.COMPACT)
      t_bike = lot.park(bike, t0)
      t_car = lot.park(car, t0)
      assert (t_bike.spot_id, t_car.spot_id) == ("L1-1", "L1-2")     # smallest fitting spots

      try:
          lot.park(car, t0)
          raise AssertionError("same car parked twice")
      except ValueError:
          pass

      # Fill every spot a bus can use, then one more bus is refused.
      lot.park(Vehicle("BUS-1", Size.LARGE), t0)
      lot.park(Vehicle("BUS-2", Size.LARGE), t0)
      try:
          lot.park(Vehicle("BUS-3", Size.LARGE), t0)
          raise AssertionError("lot should be full for large vehicles")
      except LotFull as e:
          print("refused:", e)

      assert lot.leave(t_bike.id, t0 + timedelta(minutes=10)) == 0           # inside free minutes
      assert lot.leave(t_car.id, t0 + timedelta(hours=2, minutes=1)) == 6000  # 3 started hours x 2000
      try:
          lot.leave(t_car.id, t0)
          raise AssertionError("a ticket cannot be used twice")
      except UnknownTicket:
          pass
      assert lot.free_spots() == {Size.MOTORCYCLE: 2, Size.COMPACT: 4, Size.LARGE: 0}

      # When small spots run out, a motorcycle may take a bigger spot.
      lot.park(Vehicle("BIKE-2", Size.MOTORCYCLE), t0)
      lot.park(Vehicle("BIKE-3", Size.MOTORCYCLE), t0)
      t4 = lot.park(Vehicle("BIKE-4", Size.MOTORCYCLE), t0)
      assert lot._spot(t4.spot_id).size == Size.COMPACT


  if __name__ == "__main__":
      test_parking_lot()
      print("all tests passed")

  # Output:
  # refused: no free spot for a large
  # all tests passed
guided_exercise: >
  Run the walkthrough. Then write the requirements list yourself without looking at the lesson: who uses the
  system, what they do, what must never happen. Compare it with the "Requirements" section below. Add one
  test: a lot with only LARGE spots must still accept a motorcycle, and `free_spots()` must then show one
  fewer LARGE spot. Change `_find_spot` to take the largest fitting spot instead of the smallest, run the
  tests, and explain in one sentence why the existing test for BIKE-1 now fails and why "smallest fit" is the
  better rule.
independent_exercise: >
  Add a second pricing strategy, `FlatDayRate`, that charges a fixed amount per started 24 hours, with a cap of
  the hourly price. Do it without editing `ParkingLot`, `Level` or `Spot`, only by passing a different
  `pricing` object. Then add an `ELECTRIC` spot type that only electric vehicles may use (and which they prefer).
  Write down which classes you had to change for each feature and why the first needed no changes to the lot.
quiz:
  - id: q.lldex.1
    stem: Why is `Size` an `IntEnum` rather than a plain `Enum` in this design?
    options: ["IntEnum is faster", "The fit rule is 'vehicle size <= spot size', and IntEnum members can be compared with <", "Plain Enum cannot be used in a dataclass", "So the sizes can be stored in a database"]
    answer: 1
    explanation: Ordering is part of the domain rule. An ordered enum turns "a motorcycle fits a compact spot" into one comparison.
  - id: q.lldex.2
    stem: Pricing is passed in as a `FeePolicy` object. What does that buy?
    options: ["Nothing; it only adds a class", "New pricing rules can be added and tested without editing ParkingLot", "It makes park() faster", "It stops two cars parking in the same spot"]
    answer: 1
    explanation: Pricing changes far more often than parking rules. Putting it behind a small interface is the open/closed principle applied where change is likely.
  - id: q.lldex.3
    stem: "`park` and `leave` take the time as an argument (`at`) instead of calling `datetime.now()`. Why?"
    options: ["datetime.now() is not allowed in classes", "Tests can state exact times and check exact fees without waiting or patching the clock", "It saves memory", "So the lot can work offline"]
    answer: 1
    explanation: Time is an input like any other. Passing it in (or injecting a clock) makes fee rules easy to test.
  - id: q.lldex.4
    stem: Which of these is the best first step when given "design a parking lot" in an interview?
    options: ["Start writing the ParkingLot class", "Ask and write down requirements and non-goals: vehicle sizes, pricing, levels, payments in scope or not", "Draw the database schema", "Pick a design pattern"]
    answer: 1
    explanation: The requirements decide the entities. Writing them down also gives you the list of tests.
assignment: >
  Put the parking lot in a small package (`models.py`, `pricing.py`, `lot.py`, `test_lot.py` with pytest) and
  add the two features from the independent exercise. Keep a short DESIGN.md with your requirements,
  non-goals, class diagram and one paragraph on each extension you would add next.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Requirements and entities

Start with requirements, not classes. Functional: a lot has levels; each level has spots of three sizes; a
vehicle gets the smallest free spot that fits; the driver gets a ticket; on leaving, the fee is charged per
started hour by vehicle size, with the first 15 minutes free; staff can see free spots per size. Rules that
must never break: one vehicle per spot, a vehicle parked at most once, a ticket used at most once.
Non-goals for this round: payments, gates and cameras, reservations. Nouns in the requirements become
candidate classes (lot, level, spot, vehicle, ticket); rules with variants (pricing) become a strategy.

## From diagram to code

`Vehicle` and `Ticket` are frozen dataclasses because they are values that never change. `Spot`, `Level`
and `ParkingLot` are entities with state. `ParkingLot` is the only public entry point, so it can enforce
the rules across spots: no plate parked twice, no ticket used twice. Allocation lives in one private method,
`_find_spot`, so changing the rule is a one-place edit. The tests follow the requirements list line by line,
including the failure cases.

## Extensions

Good follow-up questions and where they land: a new vehicle or spot size (the `Size` enum and the fit rule),
new pricing (a new `FeePolicy` class, no lot changes), several entry gates at once (a lock around `park` and
`leave`, or a database row lock per spot), a display board per level (an observer notified on park and
leave), and reservations (a new `Reservation` entity and a spot state between free and taken). Say which
classes change for each; that is what the interviewer is checking.
