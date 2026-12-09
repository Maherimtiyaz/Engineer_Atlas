---
id: lesson.dsa.linked-lists
title: Linked lists
type: text
track: dsa
topics: [Linked lists]
est_min: 45
objectives:
  - Walk and change a singly linked list by moving node references, and say which links change at each step.
  - Use a dummy head node so that changes at the front of the list need no special case.
  - Use slow and fast pointers to find the middle of a list and to detect a cycle in O(1) extra space, and state why they work.
prerequisites: [lesson.dsa.two-pointers]
real_world: >
  Linked structures sit under many tools you use. An LRU cache, like the one behind `functools.lru_cache`,
  keeps its entries in a linked list so the least recently used one can be dropped in O(1). Operating systems
  keep free memory blocks and waiting tasks in linked lists, and `collections.deque` is built from linked blocks.
  Cycle detection with two pointers is also how some tools spot an endless loop in a chain of references.
visual: |
  Dummy head: remove every 7 from 7 -> 1 -> 7 -> 2

     dummy -> 7 -> 1 -> 7 -> 2 -> None
     prev        (7 matches: prev.next = prev.next.next)
     dummy ------> 1 -> 7 -> 2 -> None      the old head went without a special case

  Slow and fast: middle of 1 -> 2 -> 3 -> 4 -> 5

     step 0:  slow = 1   fast = 1
     step 1:  slow = 2   fast = 3
     step 2:  slow = 3   fast = 5      fast.next is None: stop, the middle is 3

  Cycle: 1 -> 2 -> 3 -> 4 --+
                ^           |
                +-----------+          inside the loop fast gains one node per step, so they meet
visual_alt: >
  Top: a list 7, 1, 7, 2 with a dummy node in front. Because the first 7 is the dummy's next node, removing it
  is the same operation as removing any other node: the dummy's link skips over it. Middle: slow moves one node
  per step and fast moves two; when fast reaches the last node, slow is at 3, the middle of five nodes. Bottom: a
  list whose last node, 4, points back to node 2, making a loop; once both pointers are in the loop, fast closes
  the gap by one node each step until they meet.
visual_caption: A dummy node removes the special case at the head; two speeds find the middle and detect loops in O(1) space.
references:
  - {resource: neetcode-roadmap, role: primary, note: "The roadmap groups practice problems by pattern; work through its linked list group after this lesson."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for linked list for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use the videos on linked lists for more practice."}
  - {resource: visualgo-animations, role: secondary, note: "Use the linked list animation to watch links change as nodes are inserted and removed."}
walkthrough: |
  import random


  class Node:
      def __init__(self, val, next=None):
          self.val = val
          self.next = next


  def from_list(values):
      dummy = tail = Node(None)
      for v in values:
          tail.next = Node(v)
          tail = tail.next
      return dummy.next


  def to_list(head, limit=10_000):
      out = []
      while head and len(out) < limit:          # the limit stops an endless loop if a list has a cycle
          out.append(head.val)
          head = head.next
      return out


  # Dummy head: delete every node holding x. The dummy means the real head is not a special case.
  def remove_all(head, x):
      dummy = Node(None, head)
      prev = dummy                              # invariant: every node up to and including prev is kept
      while prev.next:
          if prev.next.val == x:
              prev.next = prev.next.next        # unlink it; prev stays, the new prev.next is unchecked
          else:
              prev = prev.next
      return dummy.next
  # O(n) time, O(1) extra space


  # Slow and fast: the middle node (the second middle when the length is even).
  def middle(head):
      slow = fast = head                        # invariant: fast has taken twice as many steps as slow
      while fast and fast.next:
          slow, fast = slow.next, fast.next.next
      return slow
  # O(n) time, O(1) space


  # Slow and fast again: does following .next ever come back to a node already visited?
  def has_cycle(head):
      slow = fast = head
      while fast and fast.next:
          slow, fast = slow.next, fast.next.next
          if slow is fast:                      # inside a loop, fast gains one node per step, so it must meet slow
              return True
      return False                              # fast fell off the end: there is no loop
  # O(n) time, O(1) space


  def middle_brute(head):
      nodes = []                                # copy every node into a Python list: O(n) extra space
      while head:
          nodes.append(head)
          head = head.next
      return nodes[len(nodes) // 2] if nodes else None


  def has_cycle_brute(head):
      seen = set()                              # remember every node: O(n) extra space
      while head:
          if id(head) in seen:
              return True
          seen.add(id(head))
          head = head.next
      return False


  assert to_list(remove_all(from_list([7, 1, 7, 2, 7]), 7)) == [1, 2]   # removes the head too
  assert to_list(remove_all(from_list([7, 7, 7]), 7)) == []             # duplicates: removes everything
  assert to_list(remove_all(from_list([]), 7)) == []                    # empty input
  assert to_list(remove_all(from_list([3]), 7)) == [3]                  # one element, nothing to remove

  assert middle(from_list([1, 2, 3, 4, 5])).val == 3
  assert middle(from_list([1, 2, 3, 4])).val == 3                       # even length: the second middle
  assert middle(from_list([9])).val == 9                                # one element
  assert middle(None) is None                                           # empty list

  a = from_list([1, 2, 3, 4])
  a.next.next.next.next = a.next                                        # 4 points back to 2
  assert has_cycle(a) and not has_cycle(from_list([1, 2, 3]))
  single = Node(1)
  single.next = single                                                  # one node pointing to itself
  assert has_cycle(single) and not has_cycle(None)

  for _ in range(2000):                                                 # compare with the brute forces
      vals = [random.randint(0, 3) for _ in range(random.randint(0, 12))]
      x = random.randint(0, 3)
      assert to_list(remove_all(from_list(vals), x)) == [v for v in vals if v != x]
      head = from_list(vals)
      assert middle(head) is middle_brute(head)
      if head and random.random() < 0.5:                                # add a loop from the tail to a random node
          nodes = []
          n = head
          while n:
              nodes.append(n)
              n = n.next
          nodes[-1].next = random.choice(nodes)
      assert has_cycle(head) == has_cycle_brute(head)
  print("all linked list checks passed")

  # Output:
  # all linked list checks passed
guided_exercise: >
  Run the program. Then trace `middle` on the list 1 -> 2 -> 3 -> 4 -> 5 -> 6 on paper, writing slow and fast
  after each step. You should stop after three steps with slow at 4 and fast at None. Next, change the loop in
  `middle` to `while fast.next:` and call it on an empty list and on 1 -> 2. Both raise `AttributeError`,
  because fast becomes None and None has no `.next`. Put the check back and say in one sentence what each half
  of `fast and fast.next` protects. Finally, rewrite `remove_all` without the dummy node and count how many extra
  cases you need to get the same asserts to pass.
independent_exercise: >
  Write `cycle_length(head)` that returns the number of nodes in the loop if the list has one, and 0 if it does
  not, using O(1) extra space (no set of visited nodes). Start from the point where slow and fast meet in
  `has_cycle`. Test it on a list with no loop, an empty list, one node pointing to itself, and lists where the
  tail points back to the first, a middle and the last node, and check each answer with a version that uses a
  dictionary of positions. State its time and space complexity.
quiz:
  - id: q.dsa.linked-lists.1
    stem: Why does `remove_all` start with a dummy node in front of the head?
    options: ["It makes the list faster to walk", "Removing the real head becomes the same operation as removing any other node, so no special case is needed", "Python requires a node before the head", "It stops the list from having a cycle"]
    answer: 1
    explanation: Every node, including the first, now has a node before it whose `next` can skip it. Return `dummy.next`, which may be a different node from the old head.
  - id: q.dsa.linked-lists.2
    stem: What are the time and extra space of `has_cycle` on a list of n nodes, compared with `has_cycle_brute`?
    options: ["Both are O(n) time and O(1) space", "has_cycle is O(n) time and O(1) space; the brute force is O(n) time and O(n) space for its set", "has_cycle is O(n^2) time; the brute force is O(n) time", "has_cycle is O(log n) time and O(1) space"]
    answer: 1
    explanation: Once slow enters the loop, fast closes the gap by one node per step, so they meet before slow has gone round the loop once. The walk is O(n), and only two references are kept. The brute force stores every node it has seen.
  - id: q.dsa.linked-lists.3
    stem: Why is the loop in `middle` written `while fast and fast.next:`?
    options: ["To skip the first node", "fast moves two nodes at a time, so both fast and the node after it must exist before the jump", "To make the loop run twice as many times", "It is the same as `while fast:`"]
    answer: 1
    explanation: Without both checks, `fast.next.next` fails with AttributeError on an empty list and on lists of even length.
  - id: q.dsa.linked-lists.4
    stem: Which task is a linked list better at than a Python list?
    options: ["Reading the item at position i", "Removing a node when you already hold a reference to the node before it", "Sorting the items", "Finding the length in O(1) without a counter"]
    answer: 1
    explanation: Unlinking is O(1) once you hold the node before it, with no shifting. Reaching position i, however, takes i steps.
assignment: >
  Write a `LinkedQueue` class with a head and a tail reference: `push(x)` adds at the tail and `pop()` removes
  from the head, both in O(1), plus `__len__` and `__iter__`. Make sure the tail is reset when the last item is
  popped. Test it against `collections.deque` with 10,000 random operations and state the time and space of every
  method.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for linked-list techniques

The first signal is plain: the input is a linked list, with nodes that have `.val` and `.next`, and you are asked
to rearrange, remove, insert or combine nodes, often with O(1) extra space and without copying values into a
Python list. Other signals are a question about a position measured from the end, the middle of the list, or
whether following links ever loops back. Outside interview questions, reach for a linked structure when items are
often inserted or removed in the middle of a sequence while you already hold a reference to the spot.

## The template and its invariant

Draw the boxes and arrows first, then write code. Three tools cover most problems. A **dummy node** in front of
the head (`dummy = Node(None, head)`) gives every real node a node before it; keep `prev` on the last node you
have finished with, and return `dummy.next` at the end. **Slow and fast pointers** move at different speeds or
start a fixed distance apart; the invariant is the relation between them, such as "fast has taken twice as many
steps as slow". **Careful relinking**: before you overwrite a `.next`, save any node you still need, because a
node nothing points to is gone. Each of these walks the list once: O(n) time and O(1) extra space.

## Common mistakes

- Losing the rest of the list by changing `node.next` before saving the node it pointed to.
- Following `.next` on None. Check `node` (and `node.next` when you jump twice) before you move.
- Returning the old head after the head was removed or moved. Return `dummy.next` or the new head.
- Comparing nodes with `==` when you mean "the same node". Use `is` for identity.
- Testing only lists of length three or more. Always try the empty list, one node and two nodes.

## Practise it

- Reverse a linked list: draw three nodes and see which links must change, and in what order.
- Merge two sorted linked lists: think about how to start the result list before you know which node comes first.
- Remove the n-th node from the end: look at the statement's request for a single pass.
