---
id: lesson.sd.load-balancing-horizontal-scaling
title: Load balancing, stateless services and consistent hashing
type: text
track: system-design
topics: [Load balancing, Horizontal scaling]
est_min: 50
objectives:
  - Compare scaling up (a bigger machine) with scaling out (more machines behind a load balancer).
  - Explain why horizontally scaled app servers must be stateless, and where session state goes instead.
  - Show with code why hash mod N reshuffles most keys when a node is added, and how a consistent hashing ring moves only a small share.
  - Explain what virtual nodes do for an even spread of keys.
prerequisites: [lesson.cs.networks.load-balancers]
real_world: >
  Web tiers are usually scaled by running several identical copies of the app behind a load balancer and
  adding copies when traffic grows. That only works if any copy can serve any request. Caches and data
  stores that are split across many nodes have a different problem: they must decide which node owns each
  key, and adding a node should not move almost every key, which would empty a cache cluster at once.
visual: |
  scaling out the web tier
                      clients
                         │
                 ┌───────▼────────┐   round robin / least connections,
                 │ load balancer  │   health checks remove a dead server
                 └──┬─────┬─────┬─┘
                    ▼     ▼     ▼
                  app A  app B  app C      stateless: no session in memory
                    └─────┼─────┘
                          ▼
              shared state: database, Redis sessions, cache cluster

  consistent hashing ring (cache cluster)
            n0 ● ─── key k ● ──► owned by the next node clockwise: n1
           /                  \
       n3 ●                    ● n1      add n3: only keys between n0's and n3's
           \                  /          points move, and they move to n3
            n2 ● ──────────── ●  (each node really has ~100 virtual points)
visual_alt: >
  Clients reach a load balancer that spreads requests over three identical, stateless app servers, which
  keep shared state in a database and Redis. Below, a ring of hash values with nodes n0 to n3 placed on it;
  a key belongs to the first node found clockwise from the key's hash. Adding node n3 only moves the keys
  that now fall just before it, and in practice each node is placed at about a hundred points on the ring.
visual_caption: Stateless servers make the web tier easy to scale out; consistent hashing makes the data tier tolerate change.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos on load balancing, horizontal scaling and consistent hashing in this playlist."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same topics explained in Hindi."}
  - {resource: high-scalability, role: further, note: "Browse architecture write-ups to see how real systems split their web and data tiers."}
walkthrough: |
  import bisect
  import hashlib
  from itertools import cycle


  def h(text):
      """A stable hash (Python's built-in hash() changes between runs for strings)."""
      return int(hashlib.md5(text.encode()).hexdigest()[:8], 16)


  # 1) Stateful vs stateless servers behind a round-robin load balancer
  class Server:
      def __init__(self, name, session_store=None):
          self.name = name
          self.sessions = session_store if session_store is not None else {}  # own memory, or shared

      def handle(self, session_id, action):
          if action == "login":
              self.sessions[session_id] = "user-7"
              return "ok"
          return "ok" if session_id in self.sessions else "401 not logged in"


  def three_requests(servers):
      rr = cycle(servers)                     # round robin: each request goes to the next server
      return [next(rr).handle("s1", a) for a in ("login", "cart", "checkout")]

  stateful = three_requests([Server("A"), Server("B"), Server("C")])
  shared = {}                                 # stands in for Redis or a database
  stateless = three_requests([Server(n, shared) for n in "ABC"])
  print("sessions in server memory:", stateful)
  print("sessions in a shared store:", stateless)
  assert stateful == ["ok", "401 not logged in", "401 not logged in"] and stateless == ["ok"] * 3


  # 2) Which node owns a key: hash mod N versus a consistent hashing ring
  class Ring:
      def __init__(self, nodes, vnodes=100):
          self.vnodes, self._points, self._owner = vnodes, [], {}
          for n in nodes:
              self.add(n)

      def add(self, node):
          for i in range(self.vnodes):        # each node sits at many points on the ring
              p = h(f"{node}#{i}")
              bisect.insort(self._points, p)
              self._owner[p] = node

      def node_for(self, key):
          i = bisect.bisect(self._points, h(key)) % len(self._points)   # first point clockwise
          return self._owner[self._points[i]]


  keys = [f"user:{i}" for i in range(10_000)]

  def moved(before, after):
      return sum(before[k] != after[k] for k in keys) / len(keys)

  mod3 = {k: f"n{h(k) % 3}" for k in keys}
  mod4 = {k: f"n{h(k) % 4}" for k in keys}
  ring = Ring(["n0", "n1", "n2"])
  ring3 = {k: ring.node_for(k) for k in keys}
  ring.add("n3")
  ring4 = {k: ring.node_for(k) for k in keys}

  print(f"add a 4th node, hash mod N: {moved(mod3, mod4):.1%} of keys move")
  print(f"add a 4th node, ring:       {moved(ring3, ring4):.1%} of keys move")
  counts = {n: list(ring4.values()).count(n) for n in ["n0", "n1", "n2", "n3"]}
  print("keys per node on the ring:", counts)
  assert moved(ring3, ring4) < 0.35 < 0.6 < moved(mod3, mod4)
  assert all(ring4[k] == "n3" for k in keys if ring3[k] != ring4[k])  # keys only move TO the new node

  # Output:
  # sessions in server memory: ['ok', '401 not logged in', '401 not logged in']
  # sessions in a shared store: ['ok', 'ok', 'ok']
  # add a 4th node, hash mod N: 73.9% of keys move
  # add a 4th node, ring:       25.5% of keys move
  # keys per node on the ring: {'n0': 2465, 'n1': 2491, 'n2': 2496, 'n3': 2548}
guided_exercise: >
  Run the program. In part 2, change `vnodes=100` to `vnodes=1`, comment out the first assert, and run
  again: keys still move only to the new node, but how many depends on luck (half of them in our run), and
  the keys-per-node counts become very uneven, because four random points cut the ring into unequal arcs.
  Try 10 and 500 and note how the spread evens out. Then remove a node instead of
  adding one (build a ring with n0 to n3, then a ring with n0 to n2) and check that only n3's keys move.
independent_exercise: >
  Add a `remove(node)` method to `Ring` and a `least_connections(servers)` function that picks the server
  with the fewest open requests (keep a dict of counts that goes up when a request starts and down when it
  ends). Write asserts that removing a node moves only that node's keys, and that a slow server with many
  open requests stops receiving new ones under least connections but not under round robin.
quiz:
  - id: q.sdscale.9
    stem: Three app servers sit behind a round-robin load balancer. Each keeps logged-in sessions in its own memory. What goes wrong?
    options: ["Nothing; round robin keeps users on one server", "A user's next request often lands on a server that has no record of their session", "The load balancer stores the sessions, so memory runs out", "Requests become slower but stay correct"]
    answer: 1
    explanation: Move session state to a shared store (or a signed token) so every server can handle every request.
  - id: q.sdscale.10
    stem: A cache cluster places keys with `hash(key) % N`. N goes from 3 to 4. Roughly what share of keys now map to a different node?
    options: ["About 1 in 4", "About 3 in 4", "None", "Exactly half"]
    answer: 1
    explanation: Changing N changes the remainder for most keys. The walkthrough measured about 74%.
  - id: q.sdscale.11
    stem: Why does a consistent hashing ring give each physical node many virtual nodes?
    options: ["To store more copies of each key", "So each node owns many small arcs, which evens out how many keys each node gets", "To make lookups O(1)", "Because a ring needs at least 100 points to work"]
    answer: 1
    explanation: With one point per node the arcs are uneven by chance. Many points per node average that out.
  - id: q.sdscale.12
    stem: Which is a reason to scale out instead of up?
    options: ["One machine has a size limit, and many machines survive the loss of one", "Scaling out never needs a load balancer", "Scaling out removes the need for a database", "It always costs less per request"]
    answer: 0
    explanation: A bigger machine has a ceiling and is a single point of failure. Scaling out adds capacity and redundancy, at the cost of more moving parts.
assignment: >
  Run two copies of your bookmarks API on different ports behind a small round-robin proxy (or nginx), log
  in through one and make the next request through the other. Fix any state kept in process memory by moving
  it to the database or Redis, and write down which state you moved and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Up or out

Scaling up means a bigger machine: simple, but it has a ceiling and it is still one machine. Scaling out
means more machines doing the same job behind a load balancer. The load balancer spreads requests (round
robin, least connections, or a hash of something in the request) and uses health checks to stop sending
traffic to a server that is down. See the networks lesson on load balancers for layer 4 versus layer 7.

## Stateless servers

Scaling out is easy only if any server can handle any request. Keep no per-user state in a server's memory
or local disk: sessions go to Redis or the database, or into a signed token the client sends back, and
uploads go to shared storage. Then a server can be added, removed or restarted at any time. Sticky sessions,
where the load balancer pins a user to one server, are a workaround that makes failover and even load
harder.

## Partitioning data: consistent hashing

State has to live somewhere, and when it is too big for one node it is split by key. `hash(key) % N` is even
but moves most keys whenever N changes. A consistent hashing ring places nodes at points on a circle of hash
values and gives each key to the next node clockwise, so adding a node moves only about 1/N of the keys, all
to the new node. Many virtual points per node keep the shares even. Distributed caches and several
distributed databases use this idea or a close relative.
