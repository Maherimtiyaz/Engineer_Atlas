"""
1.2 Data structures, day 2: linked lists, stacks and queues.

Part 1 builds a tiny linked-list queue by hand so you can see the nodes.
Part 2 times three ways to use a queue (add at the back, take from the front):
  - Python list with pop(0)      -> every item shifts, O(n) per pop
  - collections.deque.popleft()  -> O(1), built for this
  - our LinkedQueue.dequeue()    -> O(1), but slower constant (pure Python)
Run:  python3 queues.py
"""
import time
from collections import deque


class Node:
    def __init__(self, value):
        self.value = value
        self.next = None          # the arrow to the next node


class LinkedQueue:
    """FIFO queue on a singly linked list: add at tail, remove at head."""

    def __init__(self):
        self.head = None          # front: where we remove
        self.tail = None          # back: where we add
        self.size = 0

    def enqueue(self, value):     # O(1)
        node = Node(value)
        if self.tail is None:     # empty queue
            self.head = self.tail = node
        else:
            self.tail.next = node
            self.tail = node
        self.size += 1

    def dequeue(self):            # O(1)
        if self.head is None:
            raise IndexError("dequeue from empty queue")
        node = self.head
        self.head = node.next
        if self.head is None:     # queue became empty
            self.tail = None
        self.size -= 1
        return node.value

    def __len__(self):
        return self.size

    def __iter__(self):           # walk the arrows: O(n)
        cur = self.head
        while cur:
            yield cur.value
            cur = cur.next


def demo():
    q = LinkedQueue()
    for x in ["a", "b", "c"]:
        q.enqueue(x)
    print("queue:", " -> ".join(q), "| size", len(q))
    print("dequeue:", q.dequeue())
    print("queue:", " -> ".join(q), "| size", len(q))

    stack = []                    # a Python list is already a good stack
    for x in [1, 2, 3]:
        stack.append(x)           # push, O(1)
    print("stack pop:", stack.pop(), "(last in, first out)")


def drain_list(n):
    q = list(range(n))
    t = time.perf_counter()
    while q:
        q.pop(0)
    return time.perf_counter() - t


def drain_deque(n):
    q = deque(range(n))
    t = time.perf_counter()
    while q:
        q.popleft()
    return time.perf_counter() - t


def drain_linked(n):
    q = LinkedQueue()
    for i in range(n):
        q.enqueue(i)
    t = time.perf_counter()
    while len(q):
        q.dequeue()
    return time.perf_counter() - t


SIZES = [10_000, 50_000, 100_000, 200_000]

if __name__ == "__main__":
    demo()
    print()
    print(f"{'items':>9} {'list.pop(0)':>13} {'deque.popleft':>14} {'LinkedQueue':>12}")
    for n in SIZES:
        a, b, c = drain_list(n), drain_deque(n), drain_linked(n)
        print(f"{n:>9,} {a*1000:>11.1f}ms {b*1000:>12.1f}ms {c*1000:>10.1f}ms")
    print("\nDouble n: list time roughly x4 (O(n) per pop, O(n^2) total);")
    print("deque and LinkedQueue roughly x2 (O(1) per pop, O(n) total).")
