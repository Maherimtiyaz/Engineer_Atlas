---
id: lesson.dsa.tries-union-find
title: Tries and union-find
type: text
track: dsa
topics: [Trees, Graphs]
est_min: 60
objectives:
  - Build a trie of words and use it to answer prefix questions (autocomplete, count of words with a prefix) in time that depends on the prefix, not on how many words are stored.
  - Implement union-find with path compression and union by rank, iteratively and over any hashable keys, and explain why each trick is needed.
  - Choose between a trie, a hash set, union-find and a BFS by the question being asked, and cross-check each against a brute force on random input.
prerequisites: [lesson.dsa.trees, lesson.dsa.graphs, lesson.dsa.hashing]
real_world: >
  Search boxes, shell completion and IDE symbol lookup answer "what starts with this?" thousands of times a
  second, and routers match addresses by longest prefix, which is a trie walk over bits. Union-find answers
  "are these two things in the same group yet?" while connections keep arriving: Kruskal's minimum spanning
  tree, network partition checks after each new link, merging user accounts that share an email address, and
  grouping pixels or log lines into clusters.
visual: |
  Trie of: delete, deploy, describe, diff               complete("dep") walks d -> e -> p,
                                                        then lists the words below that node
     (root)
       d
       ├── e
       │   ├── l ─ e ─ t ─ e $        delete
       │   ├── p ─ l ─ o ─ y $        deploy      <- "$" marks the end of a word
       │   └── s ─ c ─ r ─ i ─ b ─ e $ describe
       └── i ─ f ─ f $                diff

  Union-find: find(e) before and after path compression

     before          after find(e)
       a               a
       │            ┌─┬┴┬─┐
       b            b c d e         every node on the path now points at the root,
       │                            so the next find on any of them takes one step
       c
       │
       d
       │
       e
visual_alt: >
  Top: a trie holding delete, deploy, describe and diff. All four share the node for "d"; the first three
  share "de" and then branch into "l", "p" and "s"; diff branches at "i". A "$" after the last letter marks
  the end of a word. Autocomplete for "dep" walks d, e, p and then lists every word below that node. Bottom:
  a union-find tree that is a chain a, b, c, d, e with a as the root. After find(e), path compression makes b,
  c, d and e all point straight at a, so the tree is one level deep.
visual_caption: A trie shares prefixes, so a lookup costs the length of the prefix. Union-find flattens its trees as it goes, so finds stay almost constant time.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the tries group and the graph problems that can be solved with union-find; try each before watching the solution."}
  - {resource: visualgo-animations, role: secondary, note: "Use the union-find (disjoint set) animation to watch union by rank and path compression step by step."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for trie and disjoint set for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use it for another explanation of trees and graphs."}
walkthrough: |
  import random
  from collections import deque


  # Trie: autocomplete for a command palette. Each node is one character of a shared prefix.
  class Trie:
      __slots__ = ("root",)

      def __init__(self) -> None:
          self.root: dict = {}                      # a node is a dict: char -> child node, plus "$" -> count

      def insert(self, word: str) -> None:
          node = self.root
          for ch in word:
              node = node.setdefault(ch, {})
          node["$"] = node.get("$", 0) + 1          # "$" marks the end of a word; the count keeps duplicates

      def _walk(self, prefix: str) -> dict | None:
          node = self.root
          for ch in prefix:
              node = node.get(ch)
              if node is None:
                  return None
          return node

      def complete(self, prefix: str, limit: int) -> list[str]:
          """Up to `limit` distinct stored words that start with prefix, in sorted order."""
          node = self._walk(prefix)
          if node is None or limit <= 0:
              return []
          out: list[str] = []
          stack = [(node, prefix)]                  # explicit stack: no recursion limit on long words
          while stack and len(out) < limit:
              node, word = stack.pop()
              if "$" in node:
                  out.append(word)
              for ch in sorted((c for c in node if c != "$"), reverse=True):
                  stack.append((node[ch], word + ch))   # reverse push, so the smallest letter pops first
          return out
  # insert: O(L) for a word of length L. complete: O(P) to find the prefix node, then
  # O(visited nodes * alphabet log alphabet) for the sort; it stops as soon as it has `limit` words.


  def complete_brute(words: list[str], prefix: str, limit: int) -> list[str]:
      return sorted({w for w in words if w.startswith(prefix)})[:max(limit, 0)]   # O(N * L + N log N)


  # Union-find (disjoint set union) over any hashable keys, with path compression and union by rank.
  class DisjointSet:
      def __init__(self) -> None:
          self.parent: dict = {}
          self.rank: dict = {}                      # an upper bound on the height of each root's tree
          self.groups = 0

      def add(self, x) -> None:
          if x not in self.parent:
              self.parent[x] = x
              self.rank[x] = 0
              self.groups += 1

      def find(self, x):
          root = x
          while self.parent[root] != root:          # first pass: walk up to the root
              root = self.parent[root]
          while self.parent[x] != root:             # second pass: point every node on the path at the root
              self.parent[x], x = root, self.parent[x]
          return root

      def union(self, a, b) -> bool:
          """Join the groups of a and b. Return False if they were already in one group."""
          ra, rb = self.find(a), self.find(b)
          if ra == rb:
              return False
          if self.rank[ra] < self.rank[rb]:
              ra, rb = rb, ra
          self.parent[rb] = ra                      # hang the shorter tree under the taller one
          if self.rank[ra] == self.rank[rb]:
              self.rank[ra] += 1
          self.groups -= 1
          return True
  # With both tricks, any sequence of m operations on n items costs O(m * alpha(n)), where alpha is the
  # inverse Ackermann function: at most 4 for any n that fits in a computer. O(n) space.


  # Worked example: cables are added to a data centre one at a time. After each one, report how many
  # separate clusters there are, and collect the cables that joined two machines already connected.
  def cluster_counts(machines: list[str], cables: list[tuple[str, str]]) -> tuple[list[int], list[tuple[str, str]]]:
      ds = DisjointSet()
      for m in machines:
          ds.add(m)
      counts, redundant = [], []
      for a, b in cables:
          if not ds.union(a, b):
              redundant.append((a, b))
          counts.append(ds.groups)
      return counts, redundant


  def cluster_counts_brute(machines, cables):
      """Re-run BFS over every cable so far after each new cable: O(E * (V + E))."""
      counts, redundant = [], []
      for i, (a, b) in enumerate(cables):
          graph = {m: [] for m in machines}
          for x, y in cables[:i]:
              graph[x].append(y)
              graph[y].append(x)
          seen, q = {a}, deque([a])                 # was b already reachable from a before this cable?
          while q:
              v = q.popleft()
              for w in graph[v]:
                  if w not in seen:
                      seen.add(w)
                      q.append(w)
          if b in seen:
              redundant.append((a, b))
          graph[a].append(b)
          graph[b].append(a)
          seen, groups = set(), 0
          for m in machines:
              if m not in seen:
                  groups += 1
                  seen.add(m)
                  q = deque([m])
                  while q:
                      v = q.popleft()
                      for w in graph[v]:
                          if w not in seen:
                              seen.add(w)
                              q.append(w)
          counts.append(groups)
      return counts, redundant


  t = Trie()
  for w in ["deploy", "deploy-staging", "describe", "delete", "diff", "deploy"]:
      t.insert(w)
  assert t.complete("de", 3) == ["delete", "deploy", "deploy-staging"]
  assert t.complete("dep", 10) == ["deploy", "deploy-staging"]
  assert t.complete("x", 5) == []                      # no word with this prefix
  assert t.complete("", 2) == ["delete", "deploy"]     # empty prefix: everything, smallest first
  assert t.complete("de", 0) == []

  counts, redundant = cluster_counts(["a", "b", "c", "d", "e"], [("a", "b"), ("c", "d"), ("b", "a"), ("b", "c"), ("a", "d")])
  assert counts == [4, 3, 3, 2, 2] and redundant == [("b", "a"), ("a", "d")]
  assert cluster_counts([], []) == ([], [])
  assert cluster_counts(["solo"], [("solo", "solo")]) == ([1], [("solo", "solo")])   # a cable to itself

  # A chain built in the worst order for a naive union (always hang the old root under the new one).
  n = 100_000
  ds = DisjointSet()
  for i in range(n):
      ds.add(i)
  for i in range(1, n):
      ds.union(i, i - 1)
  assert ds.groups == 1 and len({ds.find(i) for i in range(n)}) == 1

  for _ in range(300):                                 # compare with the brute forces on random input
      words = ["".join(random.choice("ab") for _ in range(random.randint(0, 5))) for _ in range(random.randint(0, 12))]
      t = Trie()
      for w in words:
          t.insert(w)
      p = "".join(random.choice("ab") for _ in range(random.randint(0, 3)))
      k = random.randint(0, 6)
      assert t.complete(p, k) == complete_brute(words, p, k), (words, p, k)
      ms = [str(i) for i in range(random.randint(1, 8))]
      cs = [(random.choice(ms), random.choice(ms)) for _ in range(random.randint(0, 12))]
      assert cluster_counts(ms, cs) == cluster_counts_brute(ms, cs), (ms, cs)
  print("all trie and union-find checks passed")

  # Output:
  # all trie and union-find checks passed
guided_exercise: >
  Run the program. Then trace `t.complete("de", 3)` by hand: write the stack after each pop and say why
  "delete" comes out before "deploy" (the children are pushed in reverse order, so the smallest letter is popped
  first). Next, see why both union-find tricks matter. Copy `DisjointSet` as `SlowSet`; in its `union`, delete
  the rank comparison and the rank update so it always runs `self.parent[rb] = ra`; in its `find`, delete the
  second `while` loop. Add n items, call `union(i, i - 1)` for i from 1 to n - 1, then measure the height (the
  steps from item 0 up to its root) and time a `find` on every item with `time.perf_counter`. Do it for n =
  5,000 and n = 10,000 with both classes. `SlowSet` builds a chain of height n - 1 and its finds take about
  four times as long when n doubles (when we ran it, about 0.7 s and then 2.7 s; your times will differ), while
  `DisjointSet` has height 1 and finishes in milliseconds. Explain the factor of four in one sentence.
independent_exercise: >
  Write `merge_accounts(accounts)`, where each account is a list of email addresses that belong to one person,
  and two accounts belong to the same person if they share any address. Return the merged groups, each as a
  sorted list of addresses, sorted by their first address. Use `DisjointSet` over the addresses (union every
  address of an account with the first one), then group by `find`. Test it with no accounts, an account with one
  address, the same address repeated inside an account, and three accounts that are only connected through a
  chain (A shares with B, and B with C). Compare it with a brute force that keeps merging any two groups that
  share an address until nothing changes, on 500 random inputs, and state the time and space complexity of both.
quiz:
  - id: q.dsaadv.1
    stem: A trie holds N words of average length L. What does it cost to check whether any stored word starts with a prefix of length P?
    options: ["O(N * L), because every word must be read", "O(log N), like a binary search", "O(P), because the walk follows one child per character of the prefix", "O(N * P)"]
    answer: 2
    explanation: The trie shares prefixes, so the walk never looks at words that branch away. The cost depends on the prefix, not on N.
  - id: q.dsaadv.2
    stem: "A common short `find` is recursive: `if parent[x] != x: parent[x] = find(parent[x])`. Why can it crash on a union-find that uses path compression but not union by rank?"
    options: ["The loop gives a different root", "Recursion is not allowed inside a class", "The recursive version does no path compression", "Without union by rank a path can be thousands of nodes long before a find flattens it, and Python stops at about 1,000 nested calls"]
    answer: 3
    explanation: Both versions compress the path, but the recursive one needs one call per node on the path, and a chain of 5,000 items raises RecursionError. The two-pass loop in the lesson cannot hit that limit.
  - id: q.dsaadv.3
    stem: Cables arrive one at a time and after each you must say whether two given machines are connected yet. Why is union-find a better fit than running BFS each time?
    options: ["Each union and find is almost O(1) amortised, while a BFS per question costs O(V + E) and repeats the same work", "BFS cannot handle undirected graphs", "Union-find also gives the shortest path between the machines", "BFS needs the cables sorted first"]
    answer: 0
    explanation: Union-find keeps the answer up to date as edges arrive. It cannot give distances or paths, and it cannot remove an edge, which is when BFS or another structure is needed.
  - id: q.dsaadv.4
    stem: "In `union`, what does union by rank decide?"
    options: ["Which of the two items is deleted", "Which root goes under which, so the shorter tree hangs under the taller one and heights grow only when two equal trees join", "The order in which unions are carried out", "Whether path compression runs"]
    answer: 1
    explanation: Hanging the shorter tree under the taller keeps every tree O(log n) high even without compression. Together with compression the amortised cost is O(alpha(n)).
assignment: >
  Implement Kruskal's minimum spanning tree: `cheapest_network(n, links)` takes n machines and a list of
  `(cost, a, b)` links and returns the total cost of the cheapest set of links that connects every machine, or
  None if they cannot all be connected. Sort the links and use `DisjointSet` to skip any link whose ends are
  already connected. Add asserts for no machines, one machine, a link from a machine to itself, two links between
  the same pair and a graph in two parts, and compare it with a brute force that tries every subset of links on
  300 random graphs of up to 6 machines and 8 links. State the complexity of both.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a trie or union-find

Reach for a **trie** when the question is about prefixes of many strings: autocomplete, "does any stored word
start with this?", counting words with a prefix, or searching a grid for many words at once (a trie lets the
search stop as soon as the letters so far are not the start of any word). A plain set answers "is this exact
word stored?" just as fast, so use a set when prefixes do not matter. Reach for **union-find** when connections
only ever get added and the question is "are these in the same group?" or "how many groups are there?":
clusters that grow, a cable that closes a loop, Kruskal's algorithm, or merging records that share a key.

## The templates and their invariants

A trie node maps each next character to a child, plus an end-of-word marker. Its invariant is that the path
from the root to a node spells exactly the prefix that node stands for. Insert and lookup cost the length of
the word. Union-find keeps a parent pointer for each item; each group is a tree, and its root names the group.
Path compression points every node on a find path straight at the root, and union by rank hangs the shorter tree
under the taller one. With both, m operations on n items cost O(m * alpha(n)), and alpha(n) is at most 4 for any
n you will meet. Write `find` as a loop, use a dictionary so keys can be strings, and keep a group counter that
`union` lowers only when two different roots join.

## Trade-offs and failure modes

- A trie made of Python dicts uses far more memory than a set of the same words, because every node is its own dict. For big vocabularies, store only the prefixes you need, or use a sorted list with `bisect` for prefix ranges.
- Forgetting the end-of-word marker makes "dep" look like a stored word because "deploy" passes through it.
- Union-find cannot split groups. If connections can be removed, recompute, process the changes in reverse as additions, or use a different structure.
- Without union by rank or path compression, a bad order of unions builds a chain, and every find becomes O(n).
- Union-find answers "same group?", not "how far?" or "which path?". For those, use BFS or Dijkstra.
