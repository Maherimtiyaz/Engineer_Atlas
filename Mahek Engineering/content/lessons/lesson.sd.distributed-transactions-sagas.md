---
id: lesson.sd.distributed-transactions-sagas
title: Distributed transactions - two-phase commit and sagas
type: text
track: system-design
topics: [Distributed systems, Transactions, Architecture trade-offs]
est_min: 60
objectives:
  - Explain two-phase commit (prepare, then commit or abort) and show why a coordinator crash after prepare leaves participants blocked while holding locks.
  - Design a saga as a list of local transactions, each with a compensation, and run the compensations in reverse when a step fails.
  - Make every saga step and compensation idempotent by keying it on the saga id, so retries and duplicate messages are harmless.
  - Pick between one database transaction, 2PC and a saga, and name what a saga gives up (isolation) and how to live with it.
prerequisites: [lesson.sd.message-queues-idempotency, lesson.sd.timeouts-retries-circuit-breakers]
real_world: >
  Placing an order often touches stock, payments and shipping, and in a service-oriented system those live
  in different databases owned by different teams. There is no single BEGIN and COMMIT that covers them. Teams
  either keep the data that must change together in one database, coordinate with two-phase commit, or, most
  often, run a saga - a sequence of local steps with an undo for each. The bugs that reach production are the
  in-between states: stock reserved but never released, a customer charged twice after a retry, or an order
  stuck because the coordinator died at the wrong moment.
visual: |
  two-phase commit                              saga (orchestrated)
  coordinator ── prepare? ──► orders   yes      reserve stock ──► charge card ──► ship   (pivot: no undo)
              ── prepare? ──► stock    yes          │                 │
              ── prepare? ──► payments yes          ▼ fails?          ▼ fails?
              ── COMMIT ────► all three          (nothing to undo)  release stock
                                                                     cancel order
  crash between the two phases:
  every participant is PREPARED, holds locks,   every step and undo is keyed by saga id:
  and must wait for the coordinator             a retry or a duplicate message does nothing new
visual_alt: >
  On the left, a coordinator asks orders, stock and payments to prepare; all vote yes and it sends commit to
  all three. If it crashes between the two phases, every participant is prepared, holds its locks and must
  wait. On the right, a saga reserves stock, charges the card and ships. If charging fails, the saga releases
  the stock and cancels the order. Shipping is the pivot step that cannot be undone. Every step and undo is
  keyed by the saga id, so retries and duplicates have no extra effect.
visual_caption: 2PC is atomic but can block; a saga never blocks but is visible halfway through and needs an undo for each step.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos in this playlist on distributed transactions, two-phase commit and sagas."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same ideas explained in Hindi."}
  - {resource: postgresql-tutorial, role: further, note: "From this tutorial, open the full PostgreSQL documentation and look up PREPARE TRANSACTION and the max_prepared_transactions setting."}
walkthrough: |
  # Two-phase commit vs a saga with compensations. Run: python3 txn.py
  from dataclasses import dataclass, field


  # ===== Part 1: two-phase commit (2PC) =====
  class Participant:
      def __init__(self, name: str, will_vote_yes: bool = True) -> None:
          self.name, self.will_vote_yes = name, will_vote_yes
          self.state = "idle"                  # idle -> prepared -> committed | aborted
          self.locked = False                  # a prepared participant holds its locks

      def prepare(self) -> bool:
          if not self.will_vote_yes:
              self.state = "aborted"
              return False
          self.state, self.locked = "prepared", True   # promise: I can commit, even after a crash
          return True

      def finish(self, decision: str) -> None:
          self.state, self.locked = decision, False


  def two_phase_commit(parts: list[Participant], crash_after_prepare: bool = False) -> str:
      votes = [p.prepare() for p in parts]            # phase 1: everyone votes
      decision = "committed" if all(votes) else "aborted"
      if crash_after_prepare:
          return "coordinator crashed"                # the decision never reaches anyone
      for p in parts:                                 # phase 2: tell everyone the decision
          if p.state == "prepared":
              p.finish(decision)
      return decision


  for label, parts, crash in [
      ("all vote yes", [Participant("orders"), Participant("stock"), Participant("payments")], False),
      ("payments votes no", [Participant("orders"), Participant("stock"), Participant("payments", False)], False),
      ("coordinator crashes", [Participant("orders"), Participant("stock"), Participant("payments")], True),
  ]:
      result = two_phase_commit(parts, crash)
      states = {p.name: (p.state, "locked" if p.locked else "free") for p in parts}
      print(f"2PC {label:20} -> {result:19} {states}")
  # In the last case every participant is 'prepared' and still holds its locks. It may not
  # commit (someone might have voted no) and may not abort (everyone might have committed),
  # so it waits for the coordinator to come back. That wait is 2PC's blocking problem.


  # ===== Part 2: a saga - local transactions plus compensations =====
  @dataclass
  class Services:
      """Three services, each with its own data. Every step and every compensation
      takes the saga id, records what it did under that id, and so is idempotent."""
      stock: dict[str, int] = field(default_factory=lambda: {"book": 3})
      reservations: dict[str, int] = field(default_factory=dict)      # saga id -> qty
      charges: dict[str, int] = field(default_factory=dict)           # saga id -> cents
      refunds: set[str] = field(default_factory=set)
      shipments: set[str] = field(default_factory=set)
      calls: list[str] = field(default_factory=list)
      card_declined: bool = False

      def reserve(self, sid: str, qty: int) -> None:
          self.calls.append(f"reserve {sid}")
          if sid in self.reservations:                  # duplicate request: already done
              return
          if self.stock["book"] < qty:
              raise RuntimeError("out of stock")
          self.stock["book"] -= qty
          self.reservations[sid] = qty

      def release(self, sid: str, qty: int) -> None:     # compensation for reserve
          self.calls.append(f"release {sid}")
          if self.reservations.pop(sid, None) is not None:
              self.stock["book"] += qty

      def charge(self, sid: str, cents: int) -> None:
          self.calls.append(f"charge {sid}")
          if sid in self.charges:
              return
          if self.card_declined:
              raise RuntimeError("card declined")
          self.charges[sid] = cents

      def refund(self, sid: str, cents: int) -> None:    # compensation for charge
          self.calls.append(f"refund {sid}")
          if sid in self.charges and sid not in self.refunds:
              self.refunds.add(sid)

      def ship(self, sid: str) -> None:
          self.calls.append(f"ship {sid}")
          self.shipments.add(sid)


  class SagaLog:
      """Stands in for a durable table: which steps of which saga have finished."""
      def __init__(self) -> None:
          self.done: dict[str, list[str]] = {}
          self.status: dict[str, str] = {}


  class Crash(Exception):
      pass


  def run_order_saga(svc: Services, log: SagaLog, sid: str, qty: int, cents: int, crash_after: str | None = None) -> str:
      steps = [
          ("reserve", lambda: svc.reserve(sid, qty), lambda: svc.release(sid, qty)),
          ("charge", lambda: svc.charge(sid, cents), lambda: svc.refund(sid, cents)),
          ("ship", lambda: svc.ship(sid), None),         # the pivot: no undo after shipping
      ]
      done = log.done.setdefault(sid, [])
      log.status[sid] = "running"
      for name, action, _ in steps:
          if name in done:
              continue                                   # finished before a crash; skip
          try:
              action()
          except RuntimeError as err:
              # Undo the finished steps in reverse order, then record the outcome.
              for undo_name, _, compensate in reversed(steps):
                  if undo_name in done and compensate:
                      compensate()
              log.status[sid] = f"compensated ({err})"
              return log.status[sid]
          done.append(name)                              # in real life: same DB transaction as the step's effect, or after it
          if name == crash_after:
              raise Crash(f"orchestrator died after {name}")
      log.status[sid] = "completed"
      return "completed"


  svc, log = Services(), SagaLog()
  print("saga s1:", run_order_saga(svc, log, "s1", 1, 1500))

  svc.card_declined = True
  print("saga s2:", run_order_saga(svc, log, "s2", 1, 1500))
  print("   stock after s2:", svc.stock["book"], "| s2 reserved:", "s2" in svc.reservations)
  svc.card_declined = False

  try:
      run_order_saga(svc, log, "s3", 1, 1500, crash_after="reserve")
  except Crash as e:
      print("saga s3:", e, "| status:", log.status["s3"])
  # A restarted orchestrator finds s3 'running' and runs it again from its log.
  # Even if the log had missed 'reserve', reserve('s3') would do nothing the second time.
  print("saga s3 resumed:", run_order_saga(svc, log, "s3", 1, 1500))
  svc.reserve("s3", 1)                                   # a duplicate message from the network
  print("final stock:", svc.stock["book"], "| reservations:", svc.reservations,
        "| charges:", svc.charges, "| shipped:", sorted(svc.shipments))
  assert svc.stock["book"] == 1 and set(svc.reservations) == {"s1", "s3"}
  assert "s2" not in svc.charges and sorted(svc.shipments) == ["s1", "s3"]

  # Output:
  # 2PC all vote yes         -> committed           {'orders': ('committed', 'free'), 'stock': ('committed', 'free'), 'payments': ('committed', 'free')}
  # 2PC payments votes no    -> aborted             {'orders': ('aborted', 'free'), 'stock': ('aborted', 'free'), 'payments': ('aborted', 'free')}
  # 2PC coordinator crashes  -> coordinator crashed {'orders': ('prepared', 'locked'), 'stock': ('prepared', 'locked'), 'payments': ('prepared', 'locked')}
  # saga s1: completed
  # saga s2: compensated (card declined)
  #    stock after s2: 2 | s2 reserved: False
  # saga s3: orchestrator died after reserve | status: running
  # saga s3 resumed: completed
  # final stock: 1 | reservations: {'s1': 1, 's3': 1} | charges: {'s1': 1500, 's3': 1500} | shipped: ['s1', 's3']
guided_exercise: >
  Run the program. In part 1, add a fourth case where the coordinator crashes and `payments` votes no, and
  print the states: orders and stock are prepared and locked even though the right answer is abort, and they
  cannot know it. Then write `recover(parts)` that a restarted coordinator runs from its own durable decision
  log: if a decision was written, resend it; if not, abort. In part 2, call `run_order_saga` for "s4" with
  `qty=5` (more than the stock left) and check that it is compensated and nothing was charged. Then call
  `svc.release("s1", 1)` twice and check that stock goes up only once.
independent_exercise: >
  Handle the out-of-order case. In a choreographed saga a "cancel" message for a saga can arrive before its
  "reserve" message. Change `release` so that, when no reservation exists yet, it records the saga id in a
  `cancelled` set, and change `reserve` to do nothing for a cancelled saga id. Write asserts showing that
  release-then-reserve for the same saga id leaves stock unchanged, and that reserve-then-release still
  returns the stock. Then add a time limit: a saga still 'running' after 15 minutes of a fake clock is
  compensated by a sweeper function, and show it with a test.
quiz:
  - id: q.sdadv.5
    stem: In two-phase commit, a participant has voted yes and then loses contact with the coordinator. What may it do?
    options: ["Commit, because it voted yes", "Abort after a timeout, because it has not heard back", "Nothing safe on its own; it must keep its locks and wait to learn the decision", "Ask the other participants to vote again"]
    answer: 2
    explanation: Another participant may have voted no (so the answer is abort) or the coordinator may already have told others to commit. A prepared participant cannot decide alone, which is why 2PC blocks.
  - id: q.sdadv.6
    stem: A saga reserves stock, then the card charge fails. What should happen?
    options: ["The stock reservation is released by its compensation, and the order is marked failed", "Nothing, the reservation expires by itself in every system", "The saga retries the charge forever", "The stock database rolls back automatically"]
    answer: 0
    explanation: Each local step has already committed in its own database. Undoing it is the saga's job, through an explicit compensating step.
  - id: q.sdadv.7
    stem: The orchestrator crashes after `reserve("s3")` succeeded but before it recorded that step. On restart it calls `reserve("s3")` again. What makes this safe?
    options: ["The network drops duplicate requests", "Reserve is keyed by the saga id and does nothing if a reservation for s3 already exists", "The second call is always faster", "The stock service locks the table"]
    answer: 1
    explanation: Steps are retried after crashes and duplicates arrive from queues, so every step and every compensation must be idempotent.
  - id: q.sdadv.8
    stem: Two concurrent sagas each see 1 book in stock. Saga A reserves it and later fails at payment; in between, saga B was told "out of stock". Which property of sagas does this show?
    options: ["Atomicity is lost", "Durability is lost", "Sagas are always slower than 2PC", "Lack of isolation - other transactions see intermediate states"]
    answer: 3
    explanation: Every saga step commits on its own, so others see the reservation before it is undone. Designs live with this through semantic locks such as a 'pending' state, or by ordering steps so the risky one goes first.
assignment: >
  Design the checkout of a ticket-booking site that uses three services: seats, payments and email. Write the
  saga as a table of steps with, for each, the action, its compensation (or why none is needed), its
  idempotency key and what the user sees while it is in progress. Mark the pivot step. Explain why you would
  not use two-phase commit across a third-party payment provider.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Two-phase commit

When one business change spans several databases, a coordinator can make it atomic in two phases. First it
asks every participant to prepare: write everything needed to commit to disk, keep the locks, and vote yes or
no. If all vote yes, it writes the decision and tells everyone to commit; otherwise everyone aborts. The cost
is blocking: a participant that voted yes cannot decide alone, so if the coordinator dies, rows stay locked
until it returns. Every commit also waits for the slowest participant. PostgreSQL supports the participant
side with PREPARE TRANSACTION, but it is turned off by default (max_prepared_transactions is 0, and running
it on a default install fails with "prepared transactions are disabled").

## Sagas

A saga replaces one big transaction with a sequence of local transactions, each committed in its own
service, plus a compensation for each step that semantically undoes it (release the seats, refund the
charge). An orchestrator, or events in a choreographed saga, drive the steps and record progress durably, so
a restart continues where it stopped. Put steps that cannot be undone (shipping, sending an email) last, after
the pivot. Since steps are retried and messages are duplicated, every action and compensation must be
idempotent, keyed by the saga id, and a compensation must cope with arriving before its action.

## Choosing

First try to keep data that must change atomically in one database and one transaction: it is the simplest
and strongest option. Use 2PC inside one trusted system where blocking is acceptable and every participant
supports it. Use a saga across services and third-party APIs, and accept that others can see intermediate
states; design those states for users (an order "pending payment"), and use semantic locks when two sagas
must not interleave. Retries with idempotency keys and the transactional outbox from the earlier lessons
are the building blocks either way.
