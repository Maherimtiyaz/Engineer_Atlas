---
id: lesson.sd.replication-and-sharding
title: Replication and sharding basics
type: text
track: system-design
topics: [Database selection, Horizontal scaling]
est_min: 50
objectives:
  - Explain leader-follower replication and why reads from a follower can be stale.
  - Give a user read-your-writes consistency by routing their reads to the leader for a short time after they write.
  - Split data across shards with a stable hash of the key, and measure how many keys move when a shard is added.
  - Recognise the hot-spot problem of range sharding on an ever-growing id.
prerequisites: [lesson.sd.choosing-a-datastore, lesson.cs.dbms.isolation-levels]
real_world: >
  Replication is how databases survive a machine failure and serve more reads; most production relational
  databases run with at least one replica. Sharding is how data grows past one machine's disk or write rate.
  Both add new failure modes - stale reads and data that must move between machines - so teams add them when
  the estimates say they are needed, not before.
visual: |
  REPLICATION (copies of all data)           SHARDING (each machine holds part of the data)

    writes ──► LEADER ──log──► FOLLOWER 1      key "user:7" ──► md5 ──► number % 4 ──► shard 2
                  │   ──log──► FOLLOWER 2
    reads  ──► followers (may lag)             ┌────────┐┌────────┐┌────────┐┌────────┐
    my reads just after my write ──► leader    │shard 0 ││shard 1 ││shard 2 ││shard 3 │
                                               └────────┘└────────┘└────────┘└────────┘
                                               add shard 4: % 5 sends ~80% of keys elsewhere
visual_alt: >
  Left, replication. All writes go to a leader, which sends its log to two followers. Reads go to followers,
  which may lag behind, except a user's reads just after their own write, which go to the leader. Right,
  sharding. A key is hashed with md5 and the number taken modulo 4 picks one of four shards. Adding a fifth
  shard and taking the hash modulo 5 sends about 80 percent of keys to a different shard.
visual_caption: Replication copies everything for safety and reads; sharding splits data for size and writes.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Find the videos on database replication and sharding in the playlist."}
  - {resource: yt-chai-system-design, role: supplementary, note: "Scaling databases explained in Hindi."}
  - {resource: postgresql-tutorial, role: supplementary, note: "Optional - the PostgreSQL documentation this tutorial belongs to also covers replication; search its contents when you need depth."}
walkthrough: |
  # Replication lag and read-your-writes, then hash sharding and what resharding costs.
  import hashlib
  from collections import Counter


  class Replica:
      def __init__(self):
          self.data: dict[str, str] = {}


  class LeaderFollower:
      """One leader takes writes; followers copy its log later (asynchronous replication)."""

      def __init__(self, followers: int):
          self.leader = Replica()
          self.followers = [Replica() for _ in range(followers)]
          self.log: list[tuple[str, str]] = []
          self.applied = [0] * followers          # how far each follower has read the log
          self.last_write_at: dict[str, int] = {} # user -> clock time of their last write
          self.clock = 0

      def write(self, user: str, key: str, value: str) -> None:
          self.clock += 1
          self.leader.data[key] = value
          self.log.append((key, value))
          self.last_write_at[user] = self.clock

      def replicate(self, follower: int) -> None:  # runs "later", in the background
          for key, value in self.log[self.applied[follower]:]:
              self.followers[follower].data[key] = value
          self.applied[follower] = len(self.log)

      def read(self, user: str, key: str, follower: int, sticky_window: int = 0) -> str | None:
          self.clock += 1
          recent = self.clock - self.last_write_at.get(user, -10**9) <= sticky_window
          source = self.leader if recent else self.followers[follower]
          return source.data.get(key)


  db = LeaderFollower(followers=2)
  db.write("u1", "profile:u1", "bio v2")
  stale = db.read("u1", "profile:u1", follower=0)                      # follower has not caught up
  fresh = db.read("u1", "profile:u1", follower=0, sticky_window=5)    # recent writer reads the leader
  db.replicate(0)
  caught_up = db.read("u1", "profile:u1", follower=0)
  print("follower before catching up:", stale, "| read-your-writes:", fresh, "| after:", caught_up)


  # --- Sharding: pick a shard from a stable hash of the key
  def stable_hash(key: str) -> int:
      """hashlib, not hash(): Python's hash() of a str changes between processes."""
      return int.from_bytes(hashlib.md5(key.encode()).digest()[:8], "big")


  def shard_for(key: str, shards: int) -> int:
      return stable_hash(key) % shards


  keys = [f"user:{i}" for i in range(100_000)]
  spread = Counter(shard_for(k, 4) for k in keys)
  print("keys per shard (4 shards):", [spread[s] for s in range(4)])

  moved = sum(shard_for(k, 4) != shard_for(k, 5) for k in keys)
  print(f"adding a 5th shard moves {moved / len(keys):.1%} of keys")

  # Range sharding on a growing id sends every new write to the last shard (a hot spot)
  RANGE_SIZE = 25_000
  new_writes = Counter(min(i // RANGE_SIZE, 3) for i in range(100_000, 101_000))
  print("shard for 1,000 new sequential ids (range sharding):", dict(new_writes))

  assert stale is None and fresh == "bio v2" and caught_up == "bio v2"
  assert max(spread.values()) - min(spread.values()) < 0.02 * len(keys)   # close to even
  assert 0.78 < moved / len(keys) < 0.82
  assert new_writes == Counter({3: 1000})
  print("all checks passed")

  # Output:
  # follower before catching up: None | read-your-writes: bio v2 | after: bio v2
  # keys per shard (4 shards): [24921, 24851, 25194, 25034]
  # adding a 5th shard moves 79.9% of keys
  # shard for 1,000 new sequential ids (range sharding): {3: 1000}
  # all checks passed
guided_exercise: >
  Run the script. Change the read so the user reads from follower 1 (which never calls `replicate`) with a
  sticky window of 0 and then 5, and explain both results. Then print how many keys move when going from 4 to
  8 shards instead of 4 to 5. Why is doubling cheaper than adding one shard with modulo hashing?
independent_exercise: >
  Write `route(key, shard_count)` and a `migrate(old_count, new_count, keys)` function that returns, for each
  key that must move, its old and new shard. Use it to plan growth from 4 to 6 shards for 50,000 keys and
  print how many keys each shard sends and receives. Add asserts that no key is lost and that every key ends
  on `route(key, new_count)`.
quiz:
  - id: q.sdapi.9
    stem: A user updates their profile and immediately reloads, but sees the old profile. The app reads from followers. What is the likely cause?
    options: ["The write failed", "Replication lag - the follower has not applied the write yet", "The index is missing", "The leader is down"]
    answer: 1
    explanation: With asynchronous replication followers trail the leader. Read-your-writes routing or reading from the leader for that user fixes it.
  - id: q.sdapi.10
    stem: Why use `hashlib` instead of Python's built-in `hash()` to choose a shard?
    options: ["hashlib is faster", "The built-in hash of a string changes between Python processes, so different servers would disagree on the shard", "hash() only works on integers", "hashlib produces smaller numbers"]
    answer: 1
    explanation: Python randomises string hashing per process. Routing must give the same answer on every machine, every time.
  - id: q.sdapi.11
    stem: With `shard = hash(key) % N`, what happens when N goes from 4 to 5?
    options: ["About 20% of keys move", "About 80% of keys move to a different shard", "No keys move", "Only new keys are affected"]
    answer: 1
    explanation: A key stays only if its hash gives the same remainder for 4 and 5, which is 4 values in every 20. Consistent hashing, covered later, reduces this movement.
  - id: q.sdapi.12
    stem: Orders are range-sharded by id (1-25,000 on shard 0, and so on) and ids keep increasing. What goes wrong?
    options: ["Reads become impossible", "All new writes land on the last shard, which becomes a hot spot", "Shards fill evenly", "Ids repeat across shards"]
    answer: 1
    explanation: Range sharding on a growing key sends every new row to one place. Hash the key or pick a key that spreads writes.
assignment: >
  Add a scaling section to the link-saving service design. From your estimates, say whether you need read
  replicas, sharding, both or neither for the next two years, and why. If you shard, name the shard key and
  show with a short script that it spreads 100,000 sample keys evenly.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Replication

A replica is a full copy of the data on another machine. In leader-follower replication all writes go to the
leader, which streams its changes to the followers. Followers can serve reads and can take over if the leader
fails. With asynchronous replication the leader does not wait for followers, so writes are fast but a
follower can be behind: a read there may return old data, and a leader crash can lose the newest writes.
Synchronous replication waits for at least one follower, trading write latency for safety.

## Consistency you can promise

Many features are fine with slightly stale reads, such as a like count. Some are not, such as seeing your own
profile change. Read-your-writes is a common middle ground: after a user writes, send that user's reads to the
leader for a short window, as the walkthrough does, or until the follower has caught up.

## Sharding

Sharding splits the rows across machines by a shard key, so each machine stores and writes only its part.
Choose a key that spreads load and keeps the common queries on one shard, such as user id for per-user data.
Hash the key with a stable hash. Plain modulo hashing moves most keys whenever the shard count changes, and
range sharding on an increasing key creates a hot spot. Queries that span shards, and transactions across
them, become hard, which is why sharding is a step to take when the numbers demand it.
