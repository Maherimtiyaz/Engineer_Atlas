---
id: lesson.sd.event-driven-streams
title: Event sourcing, CQRS and stream processing
type: text
track: system-design
topics: [Message queues, Distributed systems, Architecture trade-offs]
est_min: 65
objectives:
  - Store state as an append-only stream of events, rebuild it by replaying them, and stop conflicting writers with an expected-version check.
  - Build a CQRS read model from the event stream with a stored checkpoint, and explain why its reads can be stale.
  - Explain why "exactly once" in a streaming system means at-least-once delivery plus an idempotent or transactional effect, and show the double count when that is missing.
  - Count events in tumbling windows by event time, using a watermark and allowed lateness to decide when a window is final and what to do with late events.
prerequisites: [lesson.sd.message-queues-idempotency, lesson.sd.case-chat]
real_world: >
  Payment ledgers, shopping carts, audit logs and analytics pipelines are often built on streams of events:
  Kafka topics, Redis Streams, or an events table in PostgreSQL. Events give you a full history, easy new read
  models and loose coupling between teams. They also bring the questions this lesson answers: what stops two
  writers from corrupting a stream, why the dashboard is a few seconds behind, why a consumer restart doubled
  a metric, and why the "per minute" chart changes after the minute has passed.
visual: |
  write side                       event log (append-only)               read side
  command ──► aggregate ──► [1 ItemAdded][2 ItemAdded][3 ItemRemoved][4 ...]  ──► consumer ──► read model
               checks            │ expected version must match                checkpoint = 3   (may lag)
               expected v3       ▼
                              replay = current state                consumer crash ─► redelivery from 3
                                                                   skip if position <= checkpoint

  event time ─►   [0 ─────── 10)   [10 ─────── 20)   [20 ─────── 30)
  arrivals:        1  2         12 16  4(late, but within lateness)  19   27   3(too late)
  watermark = max event time seen - allowed lateness; a window closes when the watermark passes its end
visual_alt: >
  On the left a command is checked by an aggregate and appended to an append-only event log only if the
  expected version matches; replaying the log gives the current state. On the right a consumer reads the log
  into a read model and keeps a checkpoint; after a crash events are redelivered and skipped if their position
  is at or below the checkpoint. Below, a time line is split into ten-second windows; events arrive out of
  order, one late event still counts because it is within the allowed lateness, and a very late one is too
  late. The watermark is the largest event time seen minus the allowed lateness.
visual_caption: Events are the truth; everything else is a view that can be rebuilt, and views can lag.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos in this playlist on event-driven architecture, event sourcing and CQRS."}
  - {resource: redis-learn, role: further, note: "Look up Redis Streams and consumer groups for a stream you can run locally."}
  - {resource: high-scalability, role: further, note: "Search the site for case studies of event-driven and streaming architectures."}
walkthrough: |
  # Event sourcing, a CQRS read model, "exactly once" and windowed counts. Run: python3 events.py
  from collections import defaultdict
  from dataclasses import dataclass


  # ===== Part 1: event sourcing - the events are the source of truth =====
  @dataclass(frozen=True)
  class Event:
      stream: str        # one stream per aggregate, e.g. "cart-7"
      version: int       # position inside that stream: 1, 2, 3...
      kind: str
      data: dict


  class ConcurrencyError(Exception):
      pass


  class EventStore:
      def __init__(self) -> None:
          self.all: list[Event] = []                 # global order; index = position

      def read(self, stream: str) -> list[Event]:
          return [e for e in self.all if e.stream == stream]

      def append(self, stream: str, expected_version: int, kind: str, data: dict) -> Event:
          current = len(self.read(stream))
          if current != expected_version:            # optimistic concurrency check
              raise ConcurrencyError(f"{stream}: expected v{expected_version}, found v{current}")
          e = Event(stream, current + 1, kind, data)
          self.all.append(e)
          return e


  def cart_state(events: list[Event]) -> dict[str, int]:
      """Rebuild current state by replaying events: a left fold."""
      items: dict[str, int] = {}
      for e in events:
          if e.kind == "ItemAdded":
              items[e.data["sku"]] = items.get(e.data["sku"], 0) + e.data["qty"]
          elif e.kind == "ItemRemoved":
              items.pop(e.data["sku"], None)
      return items


  store = EventStore()
  store.append("cart-7", 0, "ItemAdded", {"sku": "pen", "qty": 2})
  store.append("cart-7", 1, "ItemAdded", {"sku": "ink", "qty": 1})
  store.append("cart-7", 2, "ItemRemoved", {"sku": "pen"})
  store.append("cart-9", 0, "ItemAdded", {"sku": "pen", "qty": 5})
  print("cart-7 now:", cart_state(store.read("cart-7")))
  print("cart-7 as of version 2:", cart_state(store.read("cart-7")[:2]))   # time travel for free
  try:   # two requests both loaded cart-7 at v3; the first wins, the second must reload and retry
      store.append("cart-7", 3, "ItemAdded", {"sku": "pad", "qty": 1})
      store.append("cart-7", 3, "ItemAdded", {"sku": "cap", "qty": 1})
  except ConcurrencyError as err:
      print("refused:", err)


  # ===== Part 2: CQRS - a separate read model built by a consumer =====
  class PenSalesProjection:
      """Read side: how many pens are in carts right now. Stores its checkpoint
      (last global position applied) together with its data."""
      def __init__(self) -> None:
          self.pens_in_carts: dict[str, int] = {}
          self.checkpoint = 0

      def apply(self, position: int, e: Event, idempotent: bool = True) -> None:
          if idempotent and position <= self.checkpoint:
              return                                 # already applied: a redelivery
          if e.kind == "ItemAdded" and e.data["sku"] == "pen":
              self.pens_in_carts[e.stream] = self.pens_in_carts.get(e.stream, 0) + e.data["qty"]
          elif e.kind == "ItemRemoved" and e.data["sku"] == "pen":
              self.pens_in_carts.pop(e.stream, None)
          self.checkpoint = position                 # same "transaction" as the data change


  def deliver(store: EventStore, proj: PenSalesProjection, upto: int, redeliver_from: int, idempotent: bool) -> None:
      """At-least-once delivery: events from redeliver_from onwards arrive a second time,
      as after a consumer crash that happened before it saved the broker offset."""
      for pos in list(range(1, upto + 1)) + list(range(redeliver_from, upto + 1)):
          proj.apply(pos, store.all[pos - 1], idempotent)


  for idem in (False, True):
      p = PenSalesProjection()
      deliver(store, p, upto=len(store.all), redeliver_from=4, idempotent=idem)
      print(f"read model, idempotent={idem}: {p.pens_in_carts}")
  lagging = PenSalesProjection()
  deliver(store, lagging, upto=2, redeliver_from=3, idempotent=True)
  print("read model that has only reached position 2:", lagging.pens_in_carts, "(stale, as CQRS reads can be)")


  # ===== Part 3: tumbling windows on event time, with a watermark =====
  def windowed_counts(clicks, size: int, allowed_lateness: int):
      """clicks arrive in processing order as (event_time, page). Count per 10-second
      window. The watermark = highest event time seen - allowed_lateness; a window is
      final once the watermark passes its end, and later events for it are 'late'."""
      open_windows: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
      emitted, late, max_seen = [], [], 0
      for event_time, page in clicks:
          start = event_time - event_time % size
          if start + size <= max_seen - allowed_lateness:
              late.append((event_time, page))        # window already emitted
              continue
          open_windows[start][page] += 1
          max_seen = max(max_seen, event_time)
          watermark = max_seen - allowed_lateness
          for w in sorted(open_windows):
              if w + size <= watermark:
                  emitted.append((w, dict(open_windows.pop(w))))
      for w in sorted(open_windows):                 # end of input: flush the rest
          emitted.append((w, dict(open_windows.pop(w))))
      return emitted, late


  # A phone was offline: its click at t=4 arrives after clicks at t=12 and t=16,
  # and a click at t=3 arrives very late, after t=27.
  clicks = [(1, "home"), (2, "cart"), (12, "home"), (16, "home"), (4, "cart"), (19, "cart"), (27, "home"), (3, "home")]
  for lateness in (0, 8):
      emitted, late = windowed_counts(clicks, size=10, allowed_lateness=lateness)
      print(f"allowed_lateness={lateness}: windows={emitted} late={late}")

  # Output:
  # cart-7 now: {'ink': 1}
  # cart-7 as of version 2: {'pen': 2, 'ink': 1}
  # refused: cart-7: expected v3, found v4
  # read model, idempotent=False: {'cart-9': 10}
  # read model, idempotent=True: {'cart-9': 5}
  # read model that has only reached position 2: {'cart-7': 2} (stale, as CQRS reads can be)
  # allowed_lateness=0: windows=[(0, {'home': 1, 'cart': 1}), (10, {'home': 2, 'cart': 1}), (20, {'home': 1})] late=[(4, 'cart'), (3, 'home')]
  # allowed_lateness=8: windows=[(0, {'home': 1, 'cart': 2}), (10, {'home': 2, 'cart': 1}), (20, {'home': 1})] late=[(3, 'home')]
guided_exercise: >
  Run the program. In part 1, rebuild cart-7 as of version 4 and check the result includes the pad but not
  the cap. In part 2, change `redeliver_from=4` to `redeliver_from=1` and predict both read models before you
  run (the non-idempotent model now counts cart-9 twice and also replays cart-7's add and remove of pens, which
  cancel out). In part 3, add a click `(21, "cart")` at the very end of the list and predict, for both
  lateness settings, whether it is counted: window 20 is still open at the end of the input, so it is counted
  in both runs.
independent_exercise: >
  Make the projection survive a restart. Store `pens_in_carts` and `checkpoint` in one SQLite table pair and
  update both in one transaction for each event. Simulate a crash by raising an exception after the data
  update but before the commit for one event, then restart the consumer from the stored checkpoint and assert
  that the final counts equal a clean run. Then add a second projection, total quantity per SKU across all
  carts, built from position 1 of the same event store without touching the first one, to show why event
  sourcing makes new read models cheap.
quiz:
  - id: q.sdadv.9
    stem: Two requests both loaded cart-7 at version 3 and each tries to append an event with expected version 3. What should the event store do?
    options: ["Accept both, because events are append-only", "Accept the first and reject the second, which must reload and retry", "Reject both", "Merge the two events into one"]
    answer: 1
    explanation: The expected-version check is optimistic concurrency. Without it, the second writer's decision was made on stale state and could break a rule the first event changed.
  - id: q.sdadv.10
    stem: A consumer updates a read model and then crashes before saving its offset. On restart it gets the same events again. What gives you an exactly-once effect?
    options: ["A broker setting called exactly-once, with no change to the consumer", "Restarting faster", "Storing the last applied position in the same transaction as the read-model change, and skipping events at or below it", "Processing each event in a new thread"]
    answer: 2
    explanation: Delivery is at-least-once. An effect happens once only if the consumer makes duplicates harmless, here by keeping its checkpoint atomically with its data.
  - id: q.sdadv.11
    stem: Why can a page that reads from a CQRS read model show data older than what the user just wrote?
    options: ["The read model is updated asynchronously from the event log and may not have applied the newest events yet", "Event stores lose recent events", "CQRS forbids reading recent data", "The write side caches the old value"]
    answer: 0
    explanation: Read models lag their source. Show the command's result directly, wait for the read model to reach the event's position, or read the aggregate for that one page.
  - id: q.sdadv.12
    stem: A per-minute count uses event time with 30 seconds of allowed lateness. An event stamped 12:00:50 arrives when the largest event time seen is 12:01:40. What happens to it?
    options: ["It is counted in the 12:01 window", "It is counted in the 12:00 window, which is still open", "It replaces the newest event", "It is late - the watermark (12:01:10) has passed the end of its window (12:01:00)"]
    answer: 3
    explanation: The watermark is 12:01:40 minus 30 s, which is past 12:01:00, so the 12:00 window is already final. Send such events to a side output or a correction job instead of silently dropping them.
assignment: >
  Choose a feature you know, such as a bank account or a library loan system. List its commands and the
  events each one produces, name two read models different screens need, and say for each how stale it may be
  and how a user who just acted is shown their own change. Then say which part you would not event-source and
  why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Event sourcing and CQRS

In event sourcing, the stored truth is the list of things that happened (ItemAdded, ItemRemoved), not the
current row. Current state is a fold over the events, which gives a full audit trail, time travel and the
ability to build new views later. Each aggregate has its own stream and a version; an append states the
version it expects, so a writer who decided on stale state is refused and retries. CQRS (command query
responsibility segregation) separates the write model from read models that consumers build from the events,
shaped for each screen. The costs are real: read models lag, event schemas live forever and need versioning,
long streams need snapshots, and deleting personal data needs a plan such as crypto-shredding.

## The exactly-once myth

Networks and crashes make at-least-once delivery the realistic default, and at-most-once means losing data.
What systems advertise as exactly-once is an exactly-once effect: the consumer stores its position together
with its result in one transaction, or applies an idempotent change, so a redelivered event does nothing new.
Side effects outside your store, such as sending an email or calling a payment API, still need their own
idempotency keys. Ordering is usually guaranteed only within a partition or stream, so pick the partition key
(cart id, account id) to match the ordering you need.

## Windows, event time and lateness

Stream aggregations group events into windows: tumbling (fixed, non-overlapping), sliding or session
windows. Use event time, when the thing happened, rather than processing time, when it arrived, or a phone
that was offline will put its clicks in the wrong minute. A watermark estimates how far event time has
progressed; a window is emitted when the watermark passes its end. Allowed lateness trades latency for
completeness: a larger value waits longer before a result is final. Events later than that go to a side
output or a correction job.
