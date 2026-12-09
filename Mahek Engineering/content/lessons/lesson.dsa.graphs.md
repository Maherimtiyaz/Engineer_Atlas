---
id: lesson.dsa.graphs
title: Graphs with adjacency lists, BFS, DFS and topological order
type: text
track: dsa
topics: [Graphs]
est_min: 50
objectives:
  - Turn a list of edges into an adjacency list, for directed and undirected graphs.
  - Use DFS with a seen set to find connected components, and BFS with a queue to find distances in fewest edges.
  - Put the nodes of a directed graph in topological order, or report a cycle, and state the O(V + E) cost of each traversal.
prerequisites: [lesson.dsa.trees, lesson.dsa.stack-and-queues]
real_world: >
  Road maps, social networks, the links between web pages, the services that call each other in a backend
  and the packages a project depends on are all graphs. A package manager installs dependencies in
  topological order and refuses a dependency cycle; a social site suggests "people you may know" from the
  users two hops away; a network tool finds which machines can still reach each other after a cable fails.
visual: |
  edges: a-b  b-c  d-e   (f has none)      adjacency list
                                           a: [b]      d: [e]
     a ── b ── c      d ── e      f        b: [a, c]   e: [d]
                                           c: [b]      f: []
     DFS from a: stack [a] -> [b] -> [c]   => cluster {a, b, c}; then {d, e}; then {f}

  BFS from 0 (one ring per distance):       0 ── 1 ── 3 ── 4 ── 5
     queue: 0 | 1 2 | 3 | 4 | 5             └── 2 ──┘
     dist:  0 | 1 1 | 2 | 3 | 4

  topological order (an arrow points from a module to one it needs):
     cli ──> app ──> db ──> log      order: log, db, app, cli
               └─────────────^       every module comes after everything it needs
visual_alt: >
  First, six servers a to f with cables a-b, b-c and d-e, and the adjacency list that stores them: a lists b,
  b lists a and c, c lists b, d lists e, e lists d and f lists nothing. A DFS from a reaches b and then c, so
  a, b and c form one cluster; d and e form a second, and f is alone. Second, a graph where 0 joins 1 and 2,
  1 and 2 both join 3, 3 joins 4 and 4 joins 5. BFS from 0 takes nodes off the queue one distance at a time:
  0 at distance 0, then 1 and 2 at distance 1, then 3 at 2, 4 at 3 and 5 at 4. Third, modules where cli
  needs app, app needs db and log, and db needs log; a topological order is log, db, app, cli.
visual_caption: One adjacency list, three questions. DFS finds what is connected, BFS finds how far, and topological order finds what comes first.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the graphs group of the roadmap; try each problem before watching its solution video."}
  - {resource: visualgo-animations, role: secondary, note: "Use the graph traversal animations to watch DFS, BFS and topological sort step by step."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for graph traversals and topological sort for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use it for another explanation of data structures and recursion."}
walkthrough: |
  import itertools
  import random
  from collections import deque


  # A graph is a set of nodes and edges. Store it as an adjacency list: node -> list of neighbours.
  def build_undirected(nodes, edges):
      graph = {v: [] for v in nodes}
      for a, b in edges:
          graph[a].append(b)
          graph[b].append(a)                        # undirected: add the edge both ways
      return graph


  # DFS: group servers into clusters (connected components) on a network of cables.
  def clusters(nodes, edges):
      graph = build_undirected(nodes, edges)
      seen, groups = set(), []
      for start in nodes:
          if start in seen:
              continue
          seen.add(start)                           # mark when pushed, so nothing is pushed twice
          stack, group = [start], []
          while stack:
              v = stack.pop()
              group.append(v)
              for w in graph[v]:
                  if w not in seen:
                      seen.add(w)
                      stack.append(w)
          groups.append(sorted(group))
      return groups
  # O(V + E) time: every node is pushed once and every edge is looked at twice. O(V + E) space.


  def clusters_brute(nodes, edges):
      """Start with one group per node and keep merging groups joined by an edge: O(E * V) or worse."""
      groups = [{v} for v in nodes]
      changed = True
      while changed:
          changed = False
          for a, b in edges:
              ga = next(g for g in groups if a in g)
              gb = next(g for g in groups if b in g)
              if ga is not gb:
                  groups.remove(gb)
                  ga |= gb
                  changed = True
      return [sorted(g) for g in groups]


  # BFS: everyone within k hops of a user in a follower network, grouped by distance.
  def rings(nodes, edges, user, k):
      graph = build_undirected(nodes, edges)
      dist = {user: 0}
      q = deque([user])                             # invariant: distances in the queue never decrease
      while q:
          v = q.popleft()
          if dist[v] == k:
              continue                              # do not expand past k hops
          for w in graph[v]:
              if w not in dist:                     # the first time BFS reaches w is by a fewest-hops path
                  dist[w] = dist[v] + 1
                  q.append(w)
      out = [[] for _ in range(k + 1)]
      for v, d in dist.items():
          out[d].append(v)
      return [sorted(r) for r in out]
  # O(V + E) time, O(V + E) space.


  def rings_brute(nodes, edges, user, k):
      """Grow the reached set one hop at a time by scanning every edge: O(k * E)."""
      reached, out = {user}, [[user]]
      for _ in range(k):
          new = set()
          for a, b in edges:
              for x, y in ((a, b), (b, a)):
                  if x in reached and y not in reached:
                      new.add(y)
          reached |= new
          out.append(sorted(new))
      return out


  # Topological order: an order of build steps where every step comes after the steps it depends on.
  # deps[m] lists the modules m needs. DFS with three colours; a GREY neighbour means a cycle.
  def build_order(deps):
      WHITE, GREY, BLACK = 0, 1, 2                  # not started, on the current path, finished
      colour = {m: WHITE for m in deps}
      order, path = [], []

      def visit(m):
          colour[m] = GREY
          path.append(m)
          for need in deps[m]:
              if colour[need] == GREY:              # we came back to a module still being visited
                  raise ValueError("cycle: " + " -> ".join(map(str, path[path.index(need):] + [need])))
              if colour[need] == WHITE:
                  visit(need)
          path.pop()
          colour[m] = BLACK
          order.append(m)                           # a module is added only after everything it needs

      for m in deps:
          if colour[m] == WHITE:
              visit(m)
      return order
  # O(V + E) time, O(V) space for the colours and the call stack.


  def is_valid_order(deps, order):
      pos = {m: i for i, m in enumerate(order)}
      return len(order) == len(deps) and all(pos[n] < pos[m] for m in deps for n in deps[m])


  def has_order_brute(deps):
      """Try every ordering: O(V! * E). Only usable for a handful of modules."""
      return any(is_valid_order(deps, list(p)) for p in itertools.permutations(deps))


  # Worked example
  servers = ["a", "b", "c", "d", "e", "f"]
  cables = [("a", "b"), ("b", "c"), ("d", "e")]
  assert clusters(servers, cables) == [["a", "b", "c"], ["d", "e"], ["f"]]

  people = range(7)
  follows = [(0, 1), (0, 2), (1, 3), (2, 3), (3, 4), (4, 5)]
  assert rings(people, follows, 0, 2) == [[0], [1, 2], [3]]

  deps = {"app": ["db", "log"], "db": ["log"], "log": [], "cli": ["app"]}
  order = build_order(deps)
  assert order == ["log", "db", "app", "cli"] and is_valid_order(deps, order)
  try:
      build_order({"x": ["y"], "y": ["z"], "z": ["x"]})
      raise AssertionError("expected a cycle")
  except ValueError as e:
      assert str(e) == "cycle: x -> y -> z -> x"

  # Edge cases
  assert clusters([], []) == []                                    # empty graph
  assert clusters(["solo"], []) == [["solo"]]                      # one node, no edges
  assert clusters(["a", "b"], [("a", "b"), ("a", "b"), ("b", "a")]) == [["a", "b"]]   # duplicate edges
  assert rings(["u"], [], "u", 3) == [["u"], [], [], []]           # nobody else to reach
  assert rings(people, follows, 0, 0) == [[0]]
  assert build_order({}) == []
  assert build_order({"only": []}) == ["only"]
  try:
      build_order({"self": ["self"]})                              # a module that needs itself
      raise AssertionError("expected a cycle")
  except ValueError:
      pass


  def random_graph(n, m):
      nodes = list(range(n))
      edges = [(random.randrange(n), random.randrange(n)) for _ in range(m)] if n else []
      return nodes, edges


  for _ in range(500):                              # compare with the brute forces on random graphs
      nodes, edges = random_graph(random.randint(0, 9), random.randint(0, 12))
      assert sorted(clusters(nodes, edges)) == sorted(clusters_brute(nodes, edges))
      if nodes:
          k = random.randint(0, 4)
          assert rings(nodes, edges, 0, k) == rings_brute(nodes, edges, 0, k)
      deps = {v: sorted({b for a, b in edges if a == v}) for v in range(min(len(nodes), 6))}
      deps = {m: [n for n in need if n in deps] for m, need in deps.items()}
      try:
          assert is_valid_order(deps, build_order(deps))
          found = True
      except ValueError:
          found = False
      assert found == has_order_brute(deps)
  print("all graph checks passed")

  # Output:
  # all graph checks passed
guided_exercise: >
  Run the program. Then trace `rings(people, follows, 0, 2)` by hand: write the queue and the `dist` dictionary
  after each `popleft`, and check that the distances in the queue never go down and that node 4 is never added,
  because node 3 is at the limit of 2 hops. Next, copy `clusters` and move `seen.add` so that a node is marked
  when it is popped instead of when it is pushed (delete both `seen.add` lines and add `seen.add(v)` just after
  `v = stack.pop()`). Call it on the triangle `["a", "b", "c"]` with cables `a-b`, `b-c` and `a-c`: it returns
  `[['a', 'b', 'b', 'c']]`, with b counted twice, because b was pushed a second time before it was popped.
  Finally, make a chain of 5,000 modules where `m1` needs `m0`, `m2` needs `m1` and so on, list `m4999` first in
  the dictionary, and call `build_order`. It raises `RecursionError`, because Python's default recursion limit
  is 1,000 calls. Say in one sentence why listing `m0` first avoids the error.
independent_exercise: >
  Write `two_teams(nodes, rivalries)` that splits people into two teams so that no two rivals are on the same
  team, or returns None if that cannot be done. Build an adjacency list, then BFS from each person not yet
  placed, putting each neighbour on the opposite team; a rivalry inside one team means there is no answer. Test
  it with no people, one person, a duplicated rivalry, two separate groups, and a triangle of three rivals
  (which has no answer), and compare it with a brute force that tries every way to split up to 10 people. State
  its time and space complexity.
quiz:
  - id: q.dsa.graphs.1
    stem: A graph has V nodes and E edges, stored as an adjacency list. What do BFS and DFS cost?
    options: ["O(V + E) time and O(V + E) space, counting the adjacency list", "O(V * E) time and O(1) space", "O(V^2) time whatever the number of edges", "O(E log V) time and O(V) space"]
    answer: 0
    explanation: Each node is taken off the queue or stack once, and each adjacency list is read once, so the edges are looked at a constant number of times each. The seen set, the queue or stack and the list itself take O(V + E) space.
  - id: q.dsa.graphs.2
    stem: Why does BFS, and not DFS, find the fewest edges from a start node in an unweighted graph?
    options: ["BFS uses less memory than DFS", "BFS takes nodes off its queue in order of distance, so the first time it reaches a node is by a shortest path", "DFS cannot visit every node", "BFS sorts the edges by length first"]
    answer: 1
    explanation: The queue holds all nodes at distance d before any at distance d + 1. DFS may reach a node first along a long path and would have to correct it later.
  - id: q.dsa.graphs.3
    stem: In a graph traversal, when should a node be added to the seen set?
    options: ["When it is pushed onto the stack or queue", "Only when the traversal finishes", "Never; seen sets are only for trees", "When its last neighbour has been visited"]
    answer: 0
    explanation: Marking on push means no node is ever waiting in the stack or queue twice. Marking later lets the same node be added several times, which wastes work and can count it twice.
  - id: q.dsa.graphs.4
    stem: During a DFS for topological order, the next neighbour is GREY (started but not finished). What does that mean?
    options: ["The neighbour has already been placed in the order", "There is a cycle, so no topological order exists", "The graph is undirected", "The neighbour has no edges"]
    answer: 1
    explanation: GREY nodes are exactly the ones on the current path. An edge back to one of them closes a loop, and the nodes in a loop cannot all come after each other.
assignment: >
  Write `cheapest_hops(nodes, edges, start)` that returns the fewest edges from `start` to every node it can
  reach, using BFS, and `has_cycle(deps)` for a dictionary of dependencies, using the three-colour DFS. Add
  asserts for an empty graph, a single node, a node with an edge to itself, duplicate edges and a graph in two
  separate parts, and compare both with simple brute forces on 500 random graphs of up to 8 nodes.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a graph

The input names things and connections between them: people and friendships, cities and roads, tasks and
"must come before", cells and their neighbours in a grid. Write the connections as an adjacency list first,
a dictionary or list from each node to its neighbours; for an undirected edge add it in both directions. Then
read the question. "Connected", "reachable", "how many groups" or "regions" point to **DFS or BFS with a seen
set**. "Fewest steps", "shortest" or "minimum moves" with no weights point to **BFS**. "Order", "schedule",
"prerequisites", "dependencies" or "is there a cycle" in a directed graph point to **topological order**.

## The template and its invariant

Every traversal is the same loop: take a node from a container, then add each neighbour not yet seen and
mark it seen at once. With a stack (or recursion) it is DFS; with `collections.deque` and `popleft` it is BFS.
The invariant of the seen set is "every node enters the container at most once", which makes the time
O(V + E). The extra invariant of BFS is "nodes leave the queue in order of distance", so the first time it
reaches a node, it has found the fewest edges. Graphs can have several parts, so start a traversal from every
node that is not yet seen. For topological order, a DFS adds a node to the order only after everything it
needs, and a GREY node (on the current path) seen again means a cycle. Another way, often called Kahn's
algorithm, repeatedly removes nodes that have nothing left to wait for.

## Common mistakes

- Forgetting the seen set, so the traversal loops forever around a cycle.
- Marking a node when it is popped instead of when it is pushed, so it is queued and counted more than once.
- Adding an undirected edge in one direction only.
- Starting from node 0 only and missing the parts of the graph it cannot reach.
- Using DFS for "fewest steps": the first path DFS finds is not always the shortest.
- Deep recursion on a long chain: Python stops at about 1,000 nested calls, so use an explicit stack when paths can be long.

## Practise it

- Count islands: the graph is a grid, and each cell is joined to the cells next to it.
- Shortest path in an unweighted graph: the answer is a number of edges, and every edge counts the same.
- Can every course be finished?: the pairs are directed, and the question is whether they loop back on themselves.
