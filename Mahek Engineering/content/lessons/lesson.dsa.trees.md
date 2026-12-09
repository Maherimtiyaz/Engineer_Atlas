---
id: lesson.dsa.trees
title: Trees with DFS and BFS
type: text
track: dsa
topics: [Trees]
est_min: 50
objectives:
  - Write a recursive depth-first search (DFS) on a binary tree with a correct base case for the empty tree.
  - Choose between passing information down the tree (top-down) and returning it up (bottom-up).
  - Use breadth-first search (BFS) with a queue when the answer depends on distance from the root, and state the time and space cost of each traversal.
prerequisites: [lesson.dsa.arrays]
real_world: >
  File systems, HTML and JSON documents, organisation charts, compiler syntax trees and database B-tree
  indexes are all trees. Computing the size of a folder is a bottom-up DFS, checking which settings a nested
  config inherits is a top-down DFS, and finding the closest matching node in a hierarchy is a BFS. Most
  tree questions in interviews are one of these three shapes.
visual: |
  Example tree:

                8            DFS (pre-order) visits:  8 3 1 6 4 7 10 14 13
              /   \            goes deep down one branch, then backs up
             3     10
            / \      \       BFS visits level by level:
           1   6      14        level 1: 8
              / \    /          level 2: 3 10
             4   7  13          level 3: 1 6 14
                                level 4: 4 7 13

  top-down:  dfs(node, best_above)  ── the parent tells each child what the path knows
  bottom-up: total(node) = node.val + total(left) + total(right) ── children report to the parent
visual_alt: >
  A binary tree with root 8. Its children are 3 and 10; 3 has children 1 and 6; 6 has children 4 and 7; 10 has
  a right child 14, which has a left child 13. Depth-first search visits 8, 3, 1, 6, 4, 7, 10, 14, 13, going
  all the way down one branch before backing up. Breadth-first search visits the tree one level at a time:
  8; then 3 and 10; then 1, 6 and 14; then 4, 7 and 13. Below, a note says that top-down DFS passes
  information from parent to child, and bottom-up DFS returns information from children to parent.
visual_caption: DFS follows one branch to the bottom before trying the next; BFS sweeps the tree one level at a time.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the trees group of the roadmap; try each problem before watching its solution video."}
  - {resource: visualgo-animations, role: secondary, note: "Use the binary search tree animations to watch traversals step by step."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for binary tree traversals for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use it for another explanation of recursion and data structures."}
walkthrough: |
  import random
  from collections import deque


  class TreeNode:
      def __init__(self, val=0, left=None, right=None):
          self.val = val
          self.left = left
          self.right = right


  def build(values):
      """Build a tree from a level-order list with None for missing children."""
      if not values or values[0] is None:
          return None
      root = TreeNode(values[0])
      q, i = deque([root]), 1
      while q and i < len(values):
          node = q.popleft()
          for side in ("left", "right"):
              if i < len(values) and values[i] is not None:
                  child = TreeNode(values[i])
                  setattr(node, side, child)
                  q.append(child)
              i += 1
      return root


  # DFS, top-down: pass what the path so far knows into each call.
  # A node is "visible" if no node above it on the path from the root has a larger value.
  def count_visible(root) -> int:
      def dfs(node, best_above):
          if node is None:                          # base case: an empty subtree adds nothing
              return 0
          here = 1 if node.val >= best_above else 0
          best = max(best_above, node.val)          # what this node's children are told
          return here + dfs(node.left, best) + dfs(node.right, best)
      return dfs(root, float("-inf"))
  # O(n) time: each node is visited once. O(h) space for the call stack (h = height).


  def count_visible_brute(root) -> int:
      """For every node, rebuild its path from the root and check it: O(n * h) time."""
      paths, stack = [], [(root, [])] if root else []
      while stack:
          node, above = stack.pop()
          paths.append((node.val, above))
          for child in (node.left, node.right):
              if child:
                  stack.append((child, above + [node.val]))
      return sum(1 for val, above in paths if all(val >= a for a in above))


  # DFS, bottom-up: each call returns a fact about its subtree and the parent combines them.
  # Return the largest sum of any whole subtree (a node plus everything below it).
  def max_subtree_sum(root) -> float:
      best = float("-inf")

      def total(node):
          nonlocal best
          if node is None:
              return 0
          s = node.val + total(node.left) + total(node.right)   # children first, then this node
          best = max(best, s)
          return s

      total(root)
      return best
  # O(n) time, O(h) space.


  # BFS: visit nodes in order of distance from the root with a queue.
  # Depth of the shallowest leaf: BFS can stop at the first leaf it meets.
  def min_leaf_depth(root) -> int:
      if root is None:
          return 0
      q = deque([(root, 1)])                        # invariant: depths in the queue never decrease
      while q:
          node, depth = q.popleft()
          if node.left is None and node.right is None:
              return depth                          # first leaf dequeued is the shallowest
          for child in (node.left, node.right):
              if child:
                  q.append((child, depth + 1))
      raise AssertionError("unreachable: a non-empty tree has a leaf")
  # O(n) time in the worst case, O(w) space where w is the widest level.


  def min_leaf_depth_dfs(root) -> int:
      """Recursive version for comparison: it always visits every node."""
      if root is None:
          return 0
      if root.left is None and root.right is None:
          return 1
      depths = [min_leaf_depth_dfs(c) for c in (root.left, root.right) if c]
      return 1 + min(depths)


  t = build([8, 3, 10, 1, 6, None, 14, None, None, 4, 7, 13])
  assert count_visible(t) == 3                      # 8, 10, 14
  assert max_subtree_sum(t) == 66                   # the whole tree
  assert min_leaf_depth(t) == 3                     # leaf 1 at depth 3

  assert count_visible(None) == 0                   # empty tree
  assert min_leaf_depth(None) == 0
  assert count_visible(build([5])) == 1             # one node
  assert max_subtree_sum(build([-5])) == -5
  assert min_leaf_depth(build([5])) == 1
  assert count_visible(build([2, 2, 2])) == 3       # duplicates: equal counts as visible
  assert max_subtree_sum(build([-1, 4, -9])) == 4   # best subtree is a single child
  assert min_leaf_depth(build([1, 2, None, 3])) == 3   # a chain: the only leaf is at the bottom


  def random_tree(n):
      values = [random.randint(-5, 5) for _ in range(n)]
      values = [v if random.random() > 0.2 else None for v in values]
      return build(values)


  for _ in range(1000):                             # compare with the brute force on random trees
      r = random_tree(random.randint(0, 20))
      assert count_visible(r) == count_visible_brute(r)
      assert min_leaf_depth(r) == min_leaf_depth_dfs(r)
  print("all tree checks passed")

  # Output:
  # all tree checks passed
guided_exercise: >
  Run the program. Then trace `count_visible` on the example tree by hand: draw the tree, and next to each node
  write the `best_above` value it receives and whether it counts. You should mark exactly 8, 10 and 14. Next,
  trace `min_leaf_depth` and write down the queue after each `popleft`; check that the depths in the queue never
  go down, and that it returns before it ever reaches node 13. Finally, build a chain of 5,000 nodes (each new
  node the left child of the previous one) and call `count_visible` and `min_leaf_depth` on it. The recursive
  one raises `RecursionError`, because Python's default recursion limit is about 1,000 calls, while the BFS
  returns 5000. Say in one sentence what the height h of a chain is, and why that makes O(h) space matter.
independent_exercise: >
  Write `has_path_sum(root, target)` that returns True if some path from the root down to a leaf has values
  adding up to `target`. Decide first whether it is top-down or bottom-up, and write the base cases for an empty
  tree and for a leaf before anything else. Test it with an empty tree, a single node, negative values, and a
  tree where an inner node (not a leaf) reaches the target, which must not count. State its time and space
  complexity.
quiz:
  - id: q.dsa.trees.1
    stem: A recursive DFS visits every node of a binary tree with n nodes and height h once. What are its time and extra space?
    options: ["O(n) time, O(h) space for the call stack", "O(n log n) time, O(1) space", "O(h) time, O(n) space", "O(n^2) time, O(n) space"]
    answer: 0
    explanation: Each node is handled once, and at any moment the call stack holds one call per node on the current path, which is at most h. In a balanced tree h is about log n; in a chain h is n.
  - id: q.dsa.trees.2
    stem: You need the depth of the shallowest leaf in a very large, very deep tree. Why is BFS a good fit?
    options: ["BFS uses no memory", "BFS meets nodes in order of depth, so it can stop at the first leaf it dequeues", "DFS cannot find leaves", "BFS sorts the nodes by value"]
    answer: 1
    explanation: A queue gives nodes in order of distance from the root. DFS would have to explore every branch before it knew which leaf was shallowest.
  - id: q.dsa.trees.3
    stem: Which problem is most naturally solved bottom-up, with each call returning a value to its parent?
    options: ["Count nodes whose value is at least every value above them", "Find the total size of every folder in a directory tree", "Print each node's distance from the root", "Label every node with the name of its root"]
    answer: 1
    explanation: A folder's size is only known once the sizes of everything inside it are known, so children report up. The other three need information from above, which is top-down.
  - id: q.dsa.trees.4
    stem: What should a recursive tree function almost always check first?
    options: ["Whether the node's value is positive", "Whether the node is None (the empty subtree)", "Whether the tree is balanced", "Whether the left child is bigger than the right child"]
    answer: 1
    explanation: Every recursive call eventually reaches an empty child. Handling None first keeps the rest of the function simple and makes the empty tree work as input.
assignment: >
  Write `tree_width(root)` that returns the largest number of nodes on any single level of a binary tree, using
  BFS, and `count_leaves(root)` using DFS. Add asserts for an empty tree, one node, a chain and a full tree of
  three levels, and compare `count_leaves` with a version that collects every node into a list first, on 1,000
  random trees built with the `build` helper.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for tree DFS or BFS

The input is a tree (each node has children and no cycles), or a structure that behaves like one: nested
folders, nested JSON, a family tree. If the answer for a node depends on what is above it on the path, such as a
running maximum, a running sum or an allowed range, use **top-down DFS**. If it depends on what is below it,
such as a size, a height, a sum or "does this subtree contain X", use **bottom-up DFS**. If the statement talks
about levels, rows, distance from the root, "closest" or "shallowest", use **BFS**.

## The template and its invariant

DFS is a recursive function: handle `None` first, then do the work for this node and recurse into `node.left`
and `node.right`. Top-down passes extra arguments into the calls; bottom-up uses the values the calls return.
The invariant is "each call returns the correct answer for its own subtree, given what it was told". Trust it for
the children and only reason about one node. BFS uses `collections.deque`: start with the root, `popleft` a
node, then append its children. The invariant is "nodes leave the queue in order of depth". Both visit each node
once, so they take O(n) time. DFS needs O(h) space for the call stack, where h is the height; BFS needs O(w),
where w is the widest level.

## Common mistakes

- Forgetting the `None` base case, so the function crashes on a missing child or an empty tree.
- Treating "a node with one child" as a leaf. A leaf has no children at all.
- Checking a node only against its parent when the rule is about every node above it on the path.
- Using `list.pop(0)` as a queue, which is O(n) per pop; use `deque.popleft()`.
- Deep recursion on a tall, thin tree: Python stops at about 1,000 nested calls, so use an explicit stack or BFS when the height can be large.

## Practise it

- Maximum depth of a binary tree: a single number that describes the whole tree, built from its parts.
- Mirror a binary tree: a change that has to happen at every node, not only at the root.
- Level-order traversal: the output keeps the levels of the tree separate from each other.
- Is it a binary search tree?: a rule about every node and all of the nodes above it, not only its parent.
