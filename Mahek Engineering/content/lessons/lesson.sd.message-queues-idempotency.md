---
id: lesson.sd.message-queues-idempotency
title: Message queues, at-least-once delivery and idempotent consumers
type: text
track: system-design
topics: [Message queues]
est_min: 50
objectives:
  - Explain why a queue decouples a producer from a consumer and smooths out bursts of work.
  - Explain at-least-once delivery, and why a consumer that crashes before it acknowledges a message will see it again.
  - Write an idempotent consumer that records processed message ids, so a redelivered message has no second effect.
  - Use a retry limit and a dead-letter queue so one bad message cannot block or loop forever.
prerequisites: [lesson.backend.auth-jobs.background-jobs]
real_world: >
  Payments, emails, order processing, video encoding and webhooks are all commonly handled through queues:
  the web request records the work and returns, and workers do it at their own pace. Most queue systems
  promise at-least-once delivery, not exactly-once, because a worker can crash after doing the work but
  before saying so. Charging a card twice because a message was delivered twice is a real and expensive bug.
visual: |
  producer ──publish──► ┌─────────── queue ───────────┐ ──receive──► consumer
  (web app)             │ ready: [m1][m2][m3][m4]     │               │
                        │ in flight: m2 (attempt 1)   │ ◄────ack──────┤ done
                        └─────────────────────────────┘               │
                              │ no ack before the                     │ crash after the
                              │ visibility timeout                    │ effect, before ack
                              ▼                                       ▼
                        m2 goes back to ready ──► delivered again: the consumer
                                                   must notice "m2 already done"
                        after 3 failed attempts ──► dead-letter queue (for a human)
visual_alt: >
  A producer publishes messages into a queue. A consumer receives a message, which becomes in flight, and
  acknowledges it when done. If the consumer crashes before the acknowledgement, the visibility timeout
  passes and the message returns to the ready list and is delivered again, so the consumer must detect that
  it was already processed. A message that fails three times moves to a dead-letter queue.
visual_caption: At-least-once delivery means duplicates are normal; the consumer makes them harmless.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos on message queues and asynchronous processing in this playlist."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same topic in Hindi; pick the queue videos."}
  - {resource: redis-learn, role: further, note: "Redis lists and streams are a common way to build small queues."}
walkthrough: |
  from collections import deque


  class Queue:
      """At-least-once delivery: a message stays 'in flight' until acked; if not acked it comes back."""
      def __init__(self, max_attempts=3):
          self.ready, self.in_flight, self.dead = deque(), {}, []
          self.max_attempts = max_attempts

      def publish(self, msg_id, body):
          self.ready.append({"id": msg_id, "body": body, "attempts": 0})

      def receive(self):
          if not self.ready:
              return None
          msg = self.ready.popleft()
          msg["attempts"] += 1
          self.in_flight[msg["id"]] = msg
          return msg

      def ack(self, msg_id):
          del self.in_flight[msg_id]

      def visibility_timeout(self):
          """Every unacked message is redelivered, or parked in the dead-letter list after max_attempts."""
          for msg in list(self.in_flight.values()):
              del self.in_flight[msg["id"]]
              (self.dead if msg["attempts"] >= self.max_attempts else self.ready).append(msg)


  def run(queue, handler, crash_after_effect=()):
      """Drain the queue. For ids in crash_after_effect, the worker dies once after the effect, before the ack."""
      crashed = set()
      while queue.ready or queue.in_flight:
          msg = queue.receive()
          if msg is None:
              queue.visibility_timeout()
              continue
          try:
              handler(msg)
          except ValueError:
              continue                        # not acked: it will be retried
          if msg["id"] in crash_after_effect and msg["id"] not in crashed:
              crashed.add(msg["id"])
              continue                        # the effect happened, but the ack was lost
          queue.ack(msg["id"])


  def make_naive(balances):
      def handle(msg):
          account, amount = msg["body"]
          if amount <= 0:
              raise ValueError("bad amount")
          balances[account] = balances.get(account, 0) + amount
      return handle


  def make_idempotent(balances, processed):
      def handle(msg):
          if msg["id"] in processed:          # seen before: do nothing, just let it be acked
              return
          account, amount = msg["body"]
          if amount <= 0:
              raise ValueError("bad amount")
          # In a real system these two writes go in ONE database transaction.
          balances[account] = balances.get(account, 0) + amount
          processed.add(msg["id"])
      return handle


  def publish_all(q):
      q.publish("m1", ("acct-1", 100))
      q.publish("m2", ("acct-1", 50))
      q.publish("m3", ("acct-2", -5))         # a poison message: fails every time
      q.publish("m4", ("acct-2", 70))


  q, naive = Queue(), {}
  publish_all(q)
  run(q, make_naive(naive), crash_after_effect={"m2"})
  print("naive:", naive, "dead:", [m["id"] for m in q.dead])

  q, safe, processed = Queue(), {}, set()
  publish_all(q)
  run(q, make_idempotent(safe, processed), crash_after_effect={"m2"})
  print("idempotent:", safe, "dead:", [(m["id"], m["attempts"]) for m in q.dead])

  assert naive == {"acct-1": 200, "acct-2": 70}      # m2 was applied twice
  assert safe == {"acct-1": 150, "acct-2": 70}       # each message applied exactly once
  assert [m["id"] for m in q.dead] == ["m3"] and q.dead[0]["attempts"] == 3

  # Output:
  # naive: {'acct-1': 200, 'acct-2': 70} dead: ['m3']
  # idempotent: {'acct-1': 150, 'acct-2': 70} dead: [('m3', 3)]
guided_exercise: >
  Run the program and follow message m2 by hand: it is applied, the worker "crashes", the visibility
  timeout returns it, and it is delivered a second time. In the naive run that second delivery adds 50 again;
  in the idempotent run it is skipped. Then add "m1" to `crash_after_effect` and predict both totals before
  you run it. Finally set `max_attempts=5` and check that m3 now reaches the dead-letter list after 5 tries.
independent_exercise: >
  Make the effect and the record of processed ids one unit, as a database would. Store both in one dict
  `state = {"balances": {...}, "processed": set()}`, build the new state in a copy, and swap it in only when
  the whole handler succeeds. Then inject a crash between the balance update and `processed.add` in the
  version from the walkthrough, show with an assert that the money is applied twice, and show that your
  copy-and-swap version applies it once.
quiz:
  - id: q.sdscale.5
    stem: A queue promises at-least-once delivery. What must the consumer assume?
    options: ["Every message arrives exactly once", "A message can arrive more than once, so processing it twice must be harmless", "Messages always arrive in the order they were sent, with no gaps", "Messages are never lost, so no acknowledgement is needed"]
    answer: 1
    explanation: A crash between doing the work and acknowledging it causes a redelivery. Duplicates are part of the contract.
  - id: q.sdscale.6
    stem: Which handler is idempotent?
    options: ["balance += amount", "send_email(to, body)", "If message id is in processed, return; else apply the change and record the id in the same transaction", "Append the amount to a list of payments"]
    answer: 2
    explanation: Recording the id together with the effect turns the second delivery into a no-op.
  - id: q.sdscale.7
    stem: One message always raises an error because its data is invalid. Without a retry limit, what happens?
    options: ["It is dropped silently", "It is retried forever and keeps using worker time, and may hold up messages behind it", "The queue fixes the data", "The producer is notified and resends it"]
    answer: 1
    explanation: A retry limit and a dead-letter queue move the poison message aside so a person can inspect it.
  - id: q.sdscale.8
    stem: Why put a queue between a sign-up endpoint and the email provider?
    options: ["To make emails arrive faster", "So the request returns quickly and sign-ups still succeed while the provider is slow or down; the worker catches up later", "Because email providers require it", "To avoid storing the user"]
    answer: 1
    explanation: The queue decouples the two. A burst or an outage downstream becomes a backlog, not a failed request.
assignment: >
  Give your bookmarks API an "import from URL list" job: the endpoint publishes one message per URL with a
  stable id, and a worker fetches each title. Make the worker idempotent with a processed-ids table, give it
  a retry limit and a failed list, and write a test that delivers the same message twice and checks only one
  bookmark is created.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Why queues

A queue lets one part of a system hand work to another without waiting for it. The producer only needs the
queue to be up, not the consumer. Bursts become a backlog that workers drain at a steady rate, and you scale
by adding workers. The cost is that the work happens later, so the API must be designed for that: return
"accepted" with a job id, not the final result.

## Delivery guarantees

A message is delivered, processed, then acknowledged. If the worker crashes before the acknowledgement, the
queue cannot know whether the work happened, so after a visibility timeout it delivers the message again.
That is at-least-once delivery. The alternative, acknowledging before the work, is at-most-once: a crash
loses the message. Exactly-once delivery across a network is not something you can rely on; what you can
build is exactly-once effect, by making the consumer idempotent.

## Idempotent consumers and dead letters

Give every message a stable id chosen by the producer. The consumer records the ids it has processed, in the
same transaction as the change it makes, and skips any id it has seen. Natural idempotency also works: "set
status to shipped" is safe to repeat, "add 50" is not. Cap the number of attempts; after the last one, move
the message to a dead-letter queue and alert, so a single bad message cannot loop forever.
