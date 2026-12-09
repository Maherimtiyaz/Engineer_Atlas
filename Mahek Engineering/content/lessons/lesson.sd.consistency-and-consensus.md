---
id: lesson.sd.consistency-and-consensus
title: Consistency models and consensus with a toy Raft
type: text
track: system-design
topics: [Distributed systems, Reliability]
est_min: 65
objectives:
  - Tell linearisable, read-your-writes and eventual consistency apart by checking a history of reads and writes against real time.
  - Explain why a replicated system needs a majority (a quorum) to elect a leader and to commit, and why that stops two leaders from both committing.
  - Trace Raft's log replication at concept level - terms, votes, the log-matching check, commit by majority and the election restriction - in a runnable toy.
  - Choose when to rely on a consensus system (etcd, ZooKeeper, a Raft-based database) and when weaker consistency is the better trade.
prerequisites: [lesson.sd.replication-consistency-cap, lesson.sd.timeouts-retries-circuit-breakers]
real_world: >
  Kubernetes keeps all of its cluster state in etcd, which uses Raft. Leader election for job schedulers,
  distributed locks, configuration stores and the metadata layer of many databases sit on the same idea:
  a majority of nodes agree on one ordered log. When engineers get this wrong, the classic failure is "split
  brain" - two nodes each believe they are the leader and both accept writes. Knowing what a majority buys
  you, and what it costs in latency and availability, is how you judge these systems instead of trusting
  their marketing.
visual: |
  5 nodes, majority = 3            partition {n0,n1} | {n2,n3,n4}

   term 1: n0 leader               n0 (still thinks: leader, term 1)    n2 elected, term 2
   log  [x=1][x=2]  on all 5       log [x=1][x=2][x=3]  <- 2 copies     log [x=1][x=2][x=9] <- 3 copies
                                        not committed                         committed

   heal: n0 sends a heartbeat with term 1 -> refused, sees term 2 -> steps down
         n2 backs up until logs match, overwrites the uncommitted [x=3]
   all:  [x=1][x=2][x=9]            a node missing a committed entry cannot win a vote
visual_alt: >
  Five nodes start in term 1 with node 0 as leader and two committed entries on all nodes. A partition
  separates nodes 0 and 1 from nodes 2, 3 and 4. Node 0 still thinks it is leader and appends x=3, but only
  two nodes store it, so it is not committed. Nodes 2 to 4 elect node 2 in term 2, which commits x=9 on
  three nodes. When the partition heals, node 0's term-1 heartbeat is refused and it steps down, and node 2
  overwrites the uncommitted x=3 so every log ends with x=1, x=2, x=9. A node missing a committed entry
  cannot win an election.
visual_caption: Two leaders can exist for a moment, but only the one with a majority can commit.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos in this playlist on consistency, leader election and distributed consensus."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same distributed-systems ideas explained in Hindi."}
  - {resource: high-scalability, role: further, note: "Search the site for write-ups on etcd, ZooKeeper and leader election in production systems."}
walkthrough: |
  # Consistency models and a toy Raft log. Run: python3 raft_toy.py
  from dataclasses import dataclass
  from itertools import permutations


  # ===== Part 1: is a history linearisable? =====
  @dataclass(frozen=True)
  class Op:
      client: str
      kind: str        # "write" or "read"
      value: int       # value written, or value the read returned
      start: float     # when the client sent the request
      end: float       # when the client got the reply


  def linearisable(history: list[Op], initial: int = 0) -> bool:
      """Brute force: is there one order of the operations that respects real time
      (an op that ended before another started comes first) and register rules
      (every read returns the latest write before it)?  Fine for a handful of ops."""
      for order in permutations(history):
          pos = {op: i for i, op in enumerate(order)}
          if any(a.end < b.start and pos[a] > pos[b] for a in history for b in history):
              continue
          value, ok = initial, True
          for op in order:
              if op.kind == "write":
                  value = op.value
              elif op.value != value:
                  ok = False
                  break
          if ok:
              return True
      return False


  # A replica that lags: B reads from it after A's write has already returned.
  stale = [Op("A", "write", 1, 0.0, 1.0), Op("B", "read", 0, 2.0, 3.0)]
  # B's read overlaps the write, so returning the old value is allowed.
  overlap = [Op("A", "write", 1, 0.0, 1.0), Op("B", "read", 0, 0.5, 1.5)]
  # Once one reader has seen 1, a later reader must not see 0 again.
  flicker = [Op("A", "write", 1, 0.0, 5.0), Op("B", "read", 1, 1.0, 2.0), Op("C", "read", 0, 3.0, 4.0)]
  for name, h in [("stale", stale), ("overlap", overlap), ("flicker", flicker)]:
      print(f"{name:8} linearisable: {linearisable(h)}")
  assert not linearisable(stale) and linearisable(overlap) and not linearisable(flicker)


  # ===== Part 2: a toy Raft (election + log replication, no timers or disk) =====
  @dataclass(frozen=True)
  class Entry:
      term: int
      command: str


  class Node:
      def __init__(self, nid: int) -> None:
          self.id, self.term, self.voted_for = nid, 0, None
          self.log: list[Entry] = []
          self.commit = 0                     # entries [0, commit) are committed
          self.role = "follower"

      def last(self) -> tuple[int, int]:
          return (self.log[-1].term if self.log else 0, len(self.log))

      def on_request_vote(self, term: int, cand: int, cand_last: tuple[int, int]) -> bool:
          if term > self.term:
              self.term, self.voted_for, self.role = term, None, "follower"
          up_to_date = cand_last >= self.last()          # election restriction
          if term == self.term and self.voted_for in (None, cand) and up_to_date:
              self.voted_for = cand
              return True
          return False

      def on_append(self, term, prev_len, prev_term, entries, leader_commit) -> tuple[bool, int]:
          if term < self.term:
              return False, self.term                    # a stale leader is refused
          self.term, self.role = term, "follower"
          if prev_len > len(self.log) or (prev_len and self.log[prev_len - 1].term != prev_term):
              return False, self.term                    # logs disagree: leader backs up one entry
          # Toy simplification: the leader always sends everything after prev_len,
          # so replacing the tail is safe here. Real Raft only cuts at the first conflict.
          self.log = self.log[:prev_len] + entries
          self.commit = max(self.commit, min(leader_commit, len(self.log)))
          return True, self.term


  class Cluster:
      def __init__(self, n: int) -> None:
          self.nodes = [Node(i) for i in range(n)]
          self.down: set[int] = set()
          self.groups: list[set[int]] | None = None      # None = no partition

      def can_talk(self, a: int, b: int) -> bool:
          if a in self.down or b in self.down:
              return False
          return self.groups is None or any(a in g and b in g for g in self.groups)

      def majority(self) -> int:
          return len(self.nodes) // 2 + 1

      def elect(self, cid: int) -> bool:
          c = self.nodes[cid]
          c.term, c.role, c.voted_for = c.term + 1, "candidate", cid
          votes = 1 + sum(o.on_request_vote(c.term, cid, c.last())
                          for o in self.nodes if o is not c and self.can_talk(cid, o.id))
          if votes >= self.majority():
              c.role = "leader"
              c.next_len = {o.id: len(c.log) for o in self.nodes}
              c.match = {o.id: 0 for o in self.nodes}
          return c.role == "leader"

      def replicate(self, lid: int) -> None:
          L = self.nodes[lid]
          if L.role != "leader":
              return
          L.match[lid] = len(L.log)
          for o in self.nodes:
              if o is L or not self.can_talk(lid, o.id):
                  continue
              while True:
                  n = L.next_len[o.id]
                  prev_term = L.log[n - 1].term if n else 0
                  ok, their_term = o.on_append(L.term, n, prev_term, L.log[n:], L.commit)
                  if their_term > L.term:                # someone has a newer term: step down
                      L.term, L.role = their_term, "follower"
                      return
                  if ok:
                      L.next_len[o.id] = L.match[o.id] = len(L.log)
                      break
                  L.next_len[o.id] = n - 1
          # Commit the longest prefix stored on a majority, but only by counting an
          # entry from the leader's own term (Raft's rule for safe commits).
          for n in range(len(L.log), L.commit, -1):
              if L.log[n - 1].term == L.term and sum(m >= n for m in L.match.values()) >= self.majority():
                  L.commit = n
                  break

      def propose(self, lid: int, command: str) -> bool:
          L = self.nodes[lid]
          if L.role != "leader":
              return False                               # clients must find the leader
          L.log.append(Entry(L.term, command))
          self.replicate(lid)
          self.replicate(lid)                            # second round tells followers the new commit
          return L.role == "leader" and L.commit == len(L.log)

      def show(self, label: str) -> None:
          print(label)
          for nd in self.nodes:
              cmds = [f"{e.command}@t{e.term}" for e in nd.log]
              print(f"  n{nd.id} {nd.role:9} term={nd.term} commit={nd.commit} log={cmds}")


  def state_machine(node: Node) -> dict[str, str]:
      kv: dict[str, str] = {}
      for e in node.log[: node.commit]:                  # apply committed entries only
          key, value = e.command.split("=")
          kv[key] = value
      return kv


  c = Cluster(5)
  assert c.elect(0)
  assert c.propose(0, "x=1") and c.propose(0, "x=2")
  c.show("1) n0 leads term 1; two commands committed on all five")

  c.groups = [{0, 1}, {2, 3, 4}]                         # network partition
  print("2) partition {0,1} | {2,3,4}")
  print("   old leader n0 commits x=3?", c.propose(0, "x=3"))      # only 2 of 5 copies
  print("   n2 wins an election in the majority?", c.elect(2))
  print("   new leader n2 commits x=9?", c.propose(2, "x=9"))
  c.show("   state during the partition")

  c.groups = None                                        # heal
  print("3) healed; n0 still thinks it leads term", c.nodes[0].term)
  c.replicate(0)                                         # its heartbeat meets a higher term
  print("   after one heartbeat n0 is", c.nodes[0].role, "in term", c.nodes[0].term)
  c.replicate(2)
  c.replicate(2)
  c.show("   after n2 replicates: the uncommitted x=3 is gone")

  c.down = {4}
  assert c.propose(2, "y=5")                             # 4 of 5 nodes are enough
  c.down = set()
  print("4) n4 missed y=5; can it become leader?", c.elect(4))
  assert all(state_machine(nd) == {"x": "9", "y": "5"} for nd in c.nodes if nd.id != 4)
  print("   committed state on n0..n3:", state_machine(c.nodes[0]))

  # Output:
  # stale    linearisable: False
  # overlap  linearisable: True
  # flicker  linearisable: False
  # 1) n0 leads term 1; two commands committed on all five
  #   n0 leader    term=1 commit=2 log=['x=1@t1', 'x=2@t1']
  #   n1 follower  term=1 commit=2 log=['x=1@t1', 'x=2@t1']
  #   n2 follower  term=1 commit=2 log=['x=1@t1', 'x=2@t1']
  #   n3 follower  term=1 commit=2 log=['x=1@t1', 'x=2@t1']
  #   n4 follower  term=1 commit=2 log=['x=1@t1', 'x=2@t1']
  # 2) partition {0,1} | {2,3,4}
  #    old leader n0 commits x=3? False
  #    n2 wins an election in the majority? True
  #    new leader n2 commits x=9? True
  #    state during the partition
  #   n0 leader    term=1 commit=2 log=['x=1@t1', 'x=2@t1', 'x=3@t1']
  #   n1 follower  term=1 commit=2 log=['x=1@t1', 'x=2@t1', 'x=3@t1']
  #   n2 leader    term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  #   n3 follower  term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  #   n4 follower  term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  # 3) healed; n0 still thinks it leads term 1
  #    after one heartbeat n0 is follower in term 2
  #    after n2 replicates: the uncommitted x=3 is gone
  #   n0 follower  term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  #   n1 follower  term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  #   n2 leader    term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  #   n3 follower  term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  #   n4 follower  term=2 commit=3 log=['x=1@t1', 'x=2@t1', 'x=9@t2']
  # 4) n4 missed y=5; can it become leader? False
  #    committed state on n0..n3: {'x': '9', 'y': '5'}
guided_exercise: >
  Run the program and read part 1 first. Add a fourth history to the list - A writes 1 from 0 to 1, B writes
  2 from 2 to 3, C reads 1 from 4 to 5 - and predict whether it is linearisable before you run it (it is not:
  B's write finished before C started, so C must see 2). In part 2, change the partition to {0, 1, 2} | {3, 4},
  and change `elect(2)` and `propose(2, "x=9")` to use node 3. Predict the three answers before you run it:
  the old leader keeps a majority and commits x=3, while node 3 cannot win an election and so cannot commit
  anything. Finally build a 4-node cluster, commit one command, partition it 2 | 2 and check that neither
  side can commit or elect a leader, which is why clusters use an odd number of nodes.
independent_exercise: >
  Add a `read(lid, key)` method to `Cluster` that returns a value only if it is safe to call linearisable.
  The leader must first confirm it is still leader by getting a heartbeat reply from a majority in its
  current term (call `replicate` and check it is still leader and that a majority answered), and must have
  committed at least one entry from its own term. Write asserts showing that in the partition scenario the
  old leader n0 refuses to answer a read, while n2 answers with x=9. Then explain in two sentences why
  serving reads from the old leader's local state would break linearisability.
quiz:
  - id: q.sdadv.1
    stem: Client A's write of x=1 returns at time 1. Client B starts a read at time 2 and gets x=0. Which consistency model does this history break?
    options: ["Eventual consistency", "Linearisability", "Both, because the value differs", "Neither, because B is a different client"]
    answer: 1
    explanation: Linearisability says that once a write has returned, every later read sees it. Eventual consistency allows stale reads as long as replicas converge in the end.
  - id: q.sdadv.2
    stem: A 5-node Raft cluster is split into groups of 2 and 3. The old leader is in the group of 2. What happens to a write sent to it?
    options: ["It is appended but never committed, and is overwritten after the partition heals", "It is committed, because the old leader is still leader", "It is committed on both sides and merged later", "The old leader crashes"]
    answer: 0
    explanation: Commit needs a majority (3 of 5). The group of 3 elects a new leader in a higher term, and its log wins when the network heals.
  - id: q.sdadv.3
    stem: Why does a node refuse to vote for a candidate whose log is behind its own?
    options: ["To save network traffic", "Votes are first come, first served", "So that any elected leader already holds every committed entry, and committed data is never overwritten", "Because the candidate's term is too low"]
    answer: 2
    explanation: This is the election restriction. A committed entry is on a majority, any winning candidate needs votes from a majority, so the two groups overlap and at least one voter refuses a candidate missing the entry.
  - id: q.sdadv.4
    stem: Your team wants a leader-election service that survives the loss of any 2 nodes. What is the smallest cluster that does this?
    options: ["3 nodes", "4 nodes", "6 nodes", "5 nodes"]
    answer: 3
    explanation: With 5 nodes the majority is 3, so 2 can fail and 3 still agree. Four nodes need 3 for a majority and survive only 1 failure, and 6 nodes need 4 and also survive only 2.
assignment: >
  Write a one-page design note for a job scheduler that must run each nightly job exactly once even with
  three scheduler instances. Say where leadership comes from (a lease in a consensus store such as etcd, or a
  PostgreSQL advisory lock), what happens when the leader pauses for longer than its lease (for example a long
  garbage-collection pause), and how a fencing token - a number that grows with each new lease and that the
  job's target checks - stops an old leader from doing damage.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Consistency models

A consistency model is a promise about which values reads may return. Linearisable (strong) consistency
means the system behaves as one copy: once a write has returned, every read that starts later sees it, and
once any reader has seen a new value no later reader sees an older one. It is the easiest model to program
against and the most expensive, because every operation must coordinate with a majority or a single leader.
Weaker models trade that away for latency and availability: read-your-writes only promises a user sees their
own changes, and eventual consistency only promises that replicas agree once writes stop. The walkthrough's
checker makes the definition concrete: a history is linearisable if some single order of the operations
respects real time and register rules.

## Consensus with a majority

Consensus means a group of nodes agreeing on one value, or in practice one ordered log of commands. Raft
splits it into leader election and log replication. Time is divided into terms; a candidate asks for votes
and needs a majority, and each node votes once per term. The leader appends commands to its log and sends
them with the index and term of the previous entry, so a follower whose log does not match refuses and the
leader backs up until the logs agree. An entry is committed when a majority stores it. Because any two
majorities overlap, a stale leader in a minority can append but never commit. The toy leaves out timers,
disk writes, heartbeat-based leases and membership changes, which real implementations must handle.

## Trade-offs in practice

Every commit costs at least one round trip to a majority, so consensus systems keep their data small (keys,
leases, configuration, metadata) and put bulk data elsewhere. A cluster of 2f+1 nodes survives f failures,
and a minority side of a partition is unavailable by design. Do not build consensus yourself: use etcd,
ZooKeeper or a database that has it built in, and use it for the narrow part that needs agreement, such as
who the leader is. Leases alone are not safe when a process can pause, so pair them with fencing tokens that
the protected resource checks.
