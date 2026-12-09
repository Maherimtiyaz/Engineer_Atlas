---
id: lesson.sd.replication-consistency-cap
title: Replication, consistency and the CAP trade-off
type: text
track: system-design
topics: [Distributed systems]
est_min: 50
objectives:
  - Explain leader-follower replication and why reads from a follower can return stale data.
  - Give users read-your-writes consistency by routing their reads based on how far a replica has caught up.
  - Use the quorum rule R + W > N to decide whether every read reaches the latest write, and check it in code.
  - State the CAP trade-off in plain terms - during a network partition a system must choose between refusing some requests and serving possibly stale or conflicting data.
prerequisites: [lesson.cs.dbms.acid, lesson.sd.replication-and-sharding]
real_world: >
  Almost every production database runs with copies: a leader that takes writes and followers (replicas)
  that take reads and stand by for failover. Copies give durability and read capacity, but they are updated
  a little later than the leader, so a user can save a change and then not see it on the next page. Choosing
  which reads may be stale, and what happens when replicas cannot talk to each other, is a design decision
  you will be asked to explain.
visual: |
  leader-follower (asynchronous replication)
     writes ──► ┌────────┐  log: [w1][w2][w3]   ┌────────────┐
                │ leader │ ───── later ───────► │ follower 1 │ applied up to w2  (lagging)
                └────────┘ ───── later ───────► │ follower 2 │ applied up to w3
                    ▲                           └────────────┘
     a user who just wrote w3 reads here ─┘  (or from a follower that has applied w3)

  quorum, N = 3 replicas:  write waits for W = 2, read asks R = 2
     replicas   [ A ] [ B ] [ C ]
     write set  [ A ] [ B ]
     read set         [ B ] [ C ]     R + W = 4 > 3, so the sets always share a replica

  partition:   [ A ]   ╳   [ B ] [ C ]
     CP: the minority side (A) refuses writes      AP: both sides accept, values diverge
visual_alt: >
  A leader appends writes w1 to w3 to its log and sends them later to two followers; follower 1 has only
  applied up to w2 and is lagging. A user who just wrote w3 should read from the leader or from a follower
  that has applied w3. Below, three replicas A, B and C with a write set of A and B and a read set of B and C;
  because R plus W is greater than N the two sets always share a replica. At the bottom a partition separates
  A from B and C: a consistent system makes A refuse writes, an available system lets both sides accept
  writes and their values diverge.
visual_caption: Copies add capacity and safety; they also add lag, and under a partition you must choose what to give up.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos on replication, consistency and the CAP theorem in this playlist."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same topics explained in Hindi."}
  - {resource: postgresql-tutorial, role: further, note: "Look up the documentation chapter on high availability and replication to see the options one real database offers."}
walkthrough: |
  from itertools import combinations


  # 1) Leader-follower replication with lag
  class Replica:
      def __init__(self):
          self.data, self.applied = {}, 0     # applied = how far through the leader's log we are


  class Leader(Replica):
      def __init__(self, followers):
          super().__init__()
          self.log, self.followers = [], followers

      def write(self, key, value):
          self.log.append((key, value))
          self.data[key] = value
          self.applied = len(self.log)
          return self.applied                 # the log position of this write

      def replicate(self):                    # asynchronous: runs later, not inside write()
          for f in self.followers:
              for key, value in self.log[f.applied:]:
                  f.data[key] = value
              f.applied = len(self.log)


  follower = Replica()
  leader = Leader([follower])
  pos = leader.write("profile:9", "new photo")
  print("read from follower before replication:", follower.data.get("profile:9"))
  assert follower.data.get("profile:9") is None          # stale read: replication lag


  def read_your_writes(key, my_last_write_pos):
      """Use the follower only if it has caught up to this user's own last write."""
      source = follower if follower.applied >= my_last_write_pos else leader
      return source.data.get(key)

  print("read-your-writes before replication:", read_your_writes("profile:9", pos))
  leader.replicate()
  print("read from follower after replication:", follower.data.get("profile:9"))
  assert read_your_writes("profile:9", pos) == "new photo"


  # 2) Quorums: N replicas, a write waits for W of them, a read asks R of them
  def always_overlap(n, w, r):
      """True if every possible write set of size w shares a replica with every read set of size r."""
      nodes = range(n)
      return all(set(ws) & set(rs) for ws in combinations(nodes, w) for rs in combinations(nodes, r))

  for n, w, r in [(3, 2, 2), (3, 1, 1), (3, 3, 1), (5, 3, 3), (5, 2, 3)]:
      print(f"N={n} W={w} R={r}: R+W>N is {r + w > n}, a read always reaches the latest write: {always_overlap(n, w, r)}")
      assert always_overlap(n, w, r) == (r + w > n)


  # 3) A network partition: replicas {A} | {B, C}. Each side receives a write.
  def during_partition(mode):
      sides = [{"A": "v1"}, {"B": "v1", "C": "v1"}]
      results = []
      for side, new in zip(sides, ["v2-from-A-side", "v2-from-BC-side"]):
          has_majority = len(side) >= 2           # 2 of 3 replicas
          if mode == "CP" and not has_majority:
              results.append("rejected")          # stay consistent, give up availability
              continue
          for node in side:
              side[node] = new
          results.append("accepted")
      values = {v for side in sides for v in side.values()}
      return results, values

  for mode in ("CP", "AP"):
      results, values = during_partition(mode)
      print(f"{mode}: writes {results}; distinct values across replicas: {sorted(values)}")
  cp, ap = during_partition("CP"), during_partition("AP")
  assert cp[0] == ["rejected", "accepted"] and ap[0] == ["accepted", "accepted"] and len(ap[1]) == 2

  # Output:
  # read from follower before replication: None
  # read-your-writes before replication: new photo
  # read from follower after replication: new photo
  # N=3 W=2 R=2: R+W>N is True, a read always reaches the latest write: True
  # N=3 W=1 R=1: R+W>N is False, a read always reaches the latest write: False
  # N=3 W=3 R=1: R+W>N is True, a read always reaches the latest write: True
  # N=5 W=3 R=3: R+W>N is True, a read always reaches the latest write: True
  # N=5 W=2 R=3: R+W>N is False, a read always reaches the latest write: False
  # CP: writes ['rejected', 'accepted']; distinct values across replicas: ['v1', 'v2-from-BC-side']
  # AP: writes ['accepted', 'accepted']; distinct values across replicas: ['v2-from-A-side', 'v2-from-BC-side']
guided_exercise: >
  Run the program. In part 1, add a second follower and call `replicate()` only for the first one (write a
  `replicate_one(f)` method); check that a read from the second follower is still stale. In part 2, add the
  cases N=5 W=5 R=1 and N=5 W=1 R=5 and say in one sentence what each costs: the first makes every write wait
  for all five replicas, the second makes every read ask all five. In part 3, change the partition so A and B
  are on one side and C on the other, and predict the CP result before you run it.
independent_exercise: >
  Model quorum reads with versions. Give each of 3 replicas a `(version, value)`. `write(value, w)` increases
  the version and updates `w` replicas chosen at random; `read(r)` asks `r` random replicas and returns the
  value with the highest version. Run 1,000 random writes and reads with a fixed seed and assert that with
  W=2, R=2 every read returns the latest value, and count how many reads are stale with W=1, R=1.
quiz:
  - id: q.sdrel.5
    stem: A user updates their profile photo and the next page, read from a follower, shows the old one. What is happening?
    options: ["The write was lost", "Replication lag - the follower has not applied the write yet", "The cache is too large", "The leader rejected the write"]
    answer: 1
    explanation: Asynchronous followers apply the leader's log a little later. Route this user's reads to the leader, or to a follower that has caught up.
  - id: q.sdrel.6
    stem: With N = 3 replicas, which setting guarantees that every read set includes at least one replica that has the latest write?
    options: ["W = 1, R = 1", "W = 1, R = 2", "W = 2, R = 2", "W = 2, R = 1"]
    answer: 2
    explanation: Only W = 2, R = 2 has R + W = 4 > 3. The walkthrough checks every combination.
  - id: q.sdrel.7
    stem: In plain terms, what does the CAP trade-off say?
    options: ["A database can be fast, cheap or correct - pick two", "When replicas cannot reach each other, the system must either refuse some requests (stay consistent) or answer them with possibly stale or conflicting data (stay available)", "Every distributed system loses data", "Consistency, availability and partitions can all be guaranteed with enough replicas"]
    answer: 1
    explanation: Partitions happen, so the real choice is what to do during one. When the network is healthy you can have both.
  - id: q.sdrel.8
    stem: Which data is the strongest case for choosing consistency over availability during a partition?
    options: ["A like counter on a post", "An account balance that must not be spent twice", "A list of recently viewed items", "A user's display theme"]
    answer: 1
    explanation: Double spending is worse than a short error. The other three can tolerate brief staleness or a later merge.
assignment: >
  Write a one-page design note for your bookmarks API with one leader database and one read replica. List
  each endpoint, say whether it reads from the leader or the replica and why, and describe how you give a
  user read-your-writes after they create a bookmark. Say what the API does if the replica falls far behind.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Replication

A leader takes every write and records it in a log. Followers copy the log and apply it in order. With
asynchronous replication the leader confirms a write before the followers have it, which is fast, but a
follower can be seconds behind, and a leader that dies can lose its last writes. Synchronous replication waits
for a follower before confirming, which is safer and slower. Many setups wait for one follower and let the
rest catch up.

## Consistency you can offer

Strong consistency means every read sees the latest write; reading from the leader gives that for one
database. Weaker guarantees are often enough. Read-your-writes: a user always sees their own changes, done by
reading from the leader for a short time after a write, or from a replica known to have caught up. Eventual
consistency: if writes stop, all replicas end up equal. In leaderless systems, quorums do the same job: if a
write waits for W replicas and a read asks R, then R + W > N means the two groups always overlap.

## CAP in plain terms

A network partition is when some replicas cannot reach others. During one, a system can stay consistent by
refusing requests on the side without a majority, or stay available by answering on both sides and fixing
the conflicts later, for example by keeping the last write and losing the other, or by merging. Choose per
piece of data: money and stock counts lean towards consistency, likes and view counts towards availability.
Without a partition there is still a smaller trade-off between consistency and latency.
