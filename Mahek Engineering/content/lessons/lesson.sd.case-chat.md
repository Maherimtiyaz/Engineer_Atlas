---
id: lesson.sd.case-chat
title: Case study - a chat service with ordered delivery
type: text
track: system-design
topics: [Architecture trade-offs, Distributed systems, Load balancing]
est_min: 55
objectives:
  - Design a chat service from requirements and computed estimates through API, data model and high-level design.
  - Keep messages in one order per conversation with a sequence number assigned by the conversation's single owner.
  - Make delivery safe over an unreliable channel - retried sends deduplicated by a client id, and receivers that drop duplicates, reorder and sync after gaps.
prerequisites: [lesson.sd.case-news-feed, lesson.sd.load-balancing-horizontal-scaling]
real_world: >
  Messaging apps, customer support chat, multiplayer game lobbies and in-app notifications all push messages
  to connected devices. Users notice at once when messages arrive out of order, twice, or not at all. Networks
  drop and repeat packets and phones go offline in tunnels, so the design has to assume delivery is unreliable
  and make the result correct anyway.
visual: |
  phone A ══ WebSocket ══► gateway 17 ──► chat service, owner of conversation c42
                                            │  1 dedupe by client_msg_id
                                            │  2 seq = next number for c42
                                            │  3 store (c42, seq) then ack A
                                            ▼
                                messages table (partition key: conversation_id)
                                            │
                       ┌────────────────────┴─────────────────┐
                       ▼                                       ▼
        gateway 3 ══► phone B (online)              B offline: push notification;
        shows seq 1,2,3 in order,                   on reconnect: GET ?after_seq=last_shown
        drops repeats, waits on gaps
visual_alt: >
  Phone A sends a message over a WebSocket to gateway server 17, which forwards it to the chat service
  instance that owns conversation c42. That owner drops the message if its client message id was already seen,
  gives it the next sequence number for the conversation, stores it in a messages table partitioned by
  conversation id, and then acknowledges phone A. The message is pushed through gateway 3 to phone B, which
  shows messages in sequence order, ignores repeats and waits when there is a gap. If B is offline it gets a
  push notification and, on reconnecting, fetches every message after the last sequence number it showed.
visual_caption: One owner per conversation gives one order; sequence numbers let every device check that order for itself.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Find the chat or messaging app design video in the playlist and note how it handles users who are offline."}
  - {resource: yt-chai-system-design, role: alternative, note: "System design case studies explained in Hindi."}
  - {resource: high-scalability, role: further, note: "Look for write-ups on messaging systems and how they hold many open connections per server."}
walkthrough: |
  # Chat case study: estimates, then per-conversation ordering over a network that duplicates and reorders.
  # 1 Requirements: one-to-one and small group chats; messages arrive in the same order for everyone in a
  #   conversation; no message lost or shown twice; offline users get messages when they reconnect.
  # 3 API: WebSocket send {"conversation_id", "client_msg_id", "text"} -> ack {"seq"};
  #   server push {"conversation_id", "seq", "sender", "text"}; GET /conversations/{id}/messages?after_seq=N
  # 4 Data model: messages(conversation_id, seq, sender_id, client_msg_id, text, sent_at),
  #   primary key (conversation_id, seq); a unique key on (conversation_id, client_msg_id)
  import math
  import random

  # Estimates (every input is an assumption)
  DAILY_USERS = 50_000_000
  MESSAGES_PER_USER_PER_DAY = 40
  BYTES_PER_MESSAGE = 200
  PEAK_FACTOR = 3
  ONLINE_AT_PEAK = 0.2                   # share of daily users connected at the busiest moment
  CONNECTIONS_PER_GATEWAY = 50_000       # open WebSocket connections one server holds (measure yours)

  msg_qps = DAILY_USERS * MESSAGES_PER_USER_PER_DAY / 86_400
  storage_per_day_gb = DAILY_USERS * MESSAGES_PER_USER_PER_DAY * BYTES_PER_MESSAGE / 1e9
  connections = DAILY_USERS * ONLINE_AT_PEAK
  gateways = math.ceil(connections / CONNECTIONS_PER_GATEWAY)
  print(f"messages {msg_qps:,.0f}/s avg, {msg_qps * PEAK_FACTOR:,.0f}/s peak; {storage_per_day_gb:,.0f} GB/day")
  print(f"{connections:,.0f} open connections at peak -> {gateways} gateway servers")


  class ConversationLog:
      """Owns one conversation. All sends for it go to one owner (partition by conversation id),
      so a single counter gives every message its place in the order."""

      def __init__(self):
          self.next_seq = 1
          self.messages: list[dict] = []
          self.seen_client_ids: dict[str, int] = {}

      def append(self, client_msg_id: str, sender: str, text: str) -> int:
          if client_msg_id in self.seen_client_ids:        # sender retried after a lost ack
              return self.seen_client_ids[client_msg_id]
          seq = self.next_seq
          self.next_seq += 1
          self.messages.append({"seq": seq, "sender": sender, "text": text})
          self.seen_client_ids[client_msg_id] = seq
          return seq

      def since(self, after_seq: int) -> list[dict]:
          return [m for m in self.messages if m["seq"] > after_seq]


  class Receiver:
      """A recipient's device: shows messages in seq order, once each, and asks to sync after a gap."""

      def __init__(self):
          self.last_shown = 0
          self.buffer: dict[int, dict] = {}
          self.shown: list[int] = []

      def on_message(self, m: dict) -> None:
          if m["seq"] <= self.last_shown or m["seq"] in self.buffer:
              return                                       # duplicate: already shown or waiting
          self.buffer[m["seq"]] = m
          while self.last_shown + 1 in self.buffer:        # show everything that is now in order
              self.last_shown += 1
              self.shown.append(self.buffer.pop(self.last_shown)["seq"])

      def sync(self, log: ConversationLog) -> None:        # on reconnect or a long gap: fetch what is missing
          for m in log.since(self.last_shown):
              self.on_message(m)


  rng = random.Random(42)
  log = ConversationLog()
  for i in range(1, 21):
      log.append(f"c-{i}", "ana", f"message {i}")
      if i % 5 == 0:
          assert log.append(f"c-{i}", "ana", f"message {i}") == i   # a retried send gets the same seq
  assert log.next_seq == 21                                          # retries did not create new messages

  # The push channel duplicates some messages, drops some, and reorders the rest.
  wire = []
  for m in log.messages:
      if rng.random() < 0.15:
          continue                                         # lost on the way
      wire.append(m)
      if rng.random() < 0.2:
          wire.append(m)                                   # delivered twice
  rng.shuffle(wire)

  bob = Receiver()
  for m in wire:
      bob.on_message(m)
  print(f"{len(wire)} deliveries; shown in order before sync: {len(bob.shown)}, waiting: {len(bob.buffer)}")
  assert len(bob.shown) < 20                               # gaps: some messages were lost on the wire
  bob.sync(log)
  print("after sync:", bob.shown == list(range(1, 21)), "| shown", len(bob.shown))

  assert round(msg_qps) == 23_148 and round(storage_per_day_gb) == 400 and gateways == 200
  assert bob.shown == list(range(1, 21)) and not bob.buffer
  print("all checks passed")

  # Output:
  # messages 23,148/s avg, 69,444/s peak; 400 GB/day
  # 10,000,000 open connections at peak -> 200 gateway servers
  # 20 deliveries; shown in order before sync: 6, waiting: 10
  # after sync: True | shown 20
  # all checks passed
guided_exercise: >
  Run the script. Raise the loss rate from 0.15 to 0.5 and the duplicate rate to 0.5 and run again: the final
  order must still be 1 to 20. Then remove the `if client_msg_id in self.seen_client_ids` check and see which
  assert fails and why. Finally change ONLINE_AT_PEAK to 0.05 and CONNECTIONS_PER_GATEWAY to 100,000 and note
  how many gateways you need.
independent_exercise: >
  Add read receipts. Each receiver reports `read_up_to(seq)` for a conversation, and `ConversationLog`
  remembers the highest value per member. Write `unread_count(member)` and asserts showing that reports which
  arrive late or out of order (a lower seq after a higher one) never move the read position backwards.
quiz:
  - id: q.sdcase.9
    stem: Why does every message in a conversation go through that conversation's single owner?
    options: ["It is cheaper", "One owner can number the messages 1, 2, 3 with a plain counter, so everyone sees the same order", "WebSockets require it", "So messages can be deleted"]
    answer: 1
    explanation: Two servers numbering the same conversation would need to coordinate. Partitioning by conversation id gives each conversation one writer; different conversations are still spread across many servers.
  - id: q.sdcase.10
    stem: A phone sends a message, the server stores it, but the ack is lost and the phone sends again. What stops a duplicate?
    options: ["The WebSocket protocol", "The server remembers the client_msg_id and returns the original seq instead of storing a second copy", "The receiver deletes it", "Nothing; duplicates are fine in chat"]
    answer: 1
    explanation: A client-generated id makes the send idempotent, the same idea as an idempotency key on an HTTP API.
  - id: q.sdcase.11
    stem: The receiver has shown messages up to seq 6 and then gets seq 9. What should it do?
    options: ["Show 9 immediately", "Hold 9 and wait for 7 and 8; if they do not arrive soon, fetch messages after 6", "Drop 9", "Ask the sender to resend everything"]
    answer: 1
    explanation: The gap shows that messages are missing. Buffering keeps the order; syncing after the last shown seq fills the gap.
  - id: q.sdcase.12
    stem: Under the walkthrough's assumptions, 10 million connections are open at peak. What decides the number of gateway servers?
    options: ["Messages per second only", "How many open connections one gateway can hold (assumed 50,000), giving 200 servers", "The size of the messages table", "The number of conversations"]
    answer: 1
    explanation: Gateways are limited by open connections and their memory, not only by message rate. Measure what one server holds before sizing the fleet.
assignment: >
  Write a one-page design for group chats of up to 1,000 members. Cover requirements, an estimate script
  (how many deliveries does one message cause?), the API, the data model, an ASCII diagram, and two trade-offs,
  such as fan-out on write per member versus members pulling the conversation, with your choice.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Requirements, API and data

Users send messages in one-to-one and small group conversations. Everyone in a conversation sees the same
order, no message is lost or shown twice, and offline users catch up when they reconnect. Devices keep a
WebSocket open to a gateway for sending and receiving, and use a plain HTTP call to fetch history after a
sequence number. Messages are stored by (conversation_id, seq), so one conversation's history is one range.

## High-level design

Gateways hold the open connections and forward messages to the chat service. Each conversation has one owner
(conversations are partitioned by id, for example with consistent hashing), which deduplicates by
client_msg_id, assigns the next seq, stores the message and acks the sender. It then pushes the message to
the members' gateways; offline members get a push notification instead. A shared registry records which
gateway each online user is connected to.

## Bottlenecks and trade-offs

Gateways are sized by open connections, not by message rate. One owner per conversation gives a simple order
but makes a very busy group a hot spot. The design delivers at least once and lets devices remove duplicates,
which is simpler and safer than trying to deliver exactly once. Ordering is per conversation only; there is
no global order across conversations, and none is needed.
