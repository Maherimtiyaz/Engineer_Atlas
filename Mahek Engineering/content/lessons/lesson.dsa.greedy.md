---
id: lesson.dsa.greedy
title: Greedy algorithms and why a greedy choice is safe
type: text
track: dsa
topics: [Greedy algorithms]
est_min: 45
objectives:
  - Recognise problems where one locally best choice at each step leads to a best overall answer.
  - Argue that a greedy choice is safe with an exchange argument, and break an unsafe rule with a small counterexample.
  - Check a greedy algorithm against a brute force on small random inputs, and state its time and space cost (usually a sort plus one pass).
prerequisites: [lesson.dsa.arrays]
real_world: >
  Schedulers that run the shortest job first, file compressors that build Huffman codes, routing software
  that finds shortest paths with Dijkstra's algorithm and network planners that connect sites with the cheapest
  cables (a minimum spanning tree) all make a greedy choice at each step. Greedy code is short and fast, but it is only correct when there is an argument
  that the choice can never hurt. Without that argument, a greedy answer may simply be wrong.
visual: |
  jobs (minutes): 5  2  9          order      waits          total wait
                                   5, 2, 9    0 + 5 + 7        12
                                   2, 5, 9    0 + 2 + 7         9   <- shortest first
  exchange argument:
    ... [ L ][ S ] ...     L = 5, S = 2
    ... [ S ][ L ] ...     S starts 5 earlier, L starts 2 later: total drops by 5 - 2 = 3
    jobs outside the pair do not move, so any order with a longer job before a shorter one can be improved

  unsafe rule (whole items, bag holds 50 kg, best value per kg first):
    (60, 10 kg) + (100, 20 kg) = 160     but    (100, 20 kg) + (120, 30 kg) = 220
visual_alt: >
  Three print jobs of 5, 2 and 9 minutes. In the order 5, 2, 9 the waits are 0, 5 and 7, a total of 12. In the
  order 2, 5, 9 (shortest first) the waits are 0, 2 and 7, a total of 9. Below, the exchange argument: when a
  longer job L of 5 minutes runs just before a shorter job S of 2, swapping them makes S start 5 minutes earlier
  and L 2 minutes later, so the total falls by 3, and no other job moves. Last, an unsafe greedy rule: with a bag
  that holds 50 kg, taking the item with the best value per kg first gives items worth 60 and 100, a total of
  160, but the items worth 100 and 120 also fit and give 220.
visual_caption: A greedy rule is only as good as the argument behind it. Swapping a bad pair proves shortest-first; one counterexample sinks value-per-kg.
references:
  - {resource: neetcode-roadmap, role: primary, note: "Work through the greedy group of the roadmap; try each problem before watching its solution video."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for greedy algorithms for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use it for another explanation of the data structures and sorting that greedy code relies on."}
walkthrough: |
  import itertools
  import random


  # Greedy: make the choice that looks best right now, never undo it, and prove that this choice is safe.
  # Worked example: one printer, many print jobs, each with a duration in minutes. Jobs run one after another.
  # A job's waiting time is how long it waits before it starts. Find the order with the least total waiting time.
  def least_total_wait(durations):
      total, clock = 0, 0
      for d in sorted(durations):                   # greedy choice: always run the shortest job left next
          total += clock                            # this job waited until now
          clock += d
      return total
  # O(n log n) time for the sort, O(n) space for the sorted copy.


  def total_wait(order):
      total, clock = 0, 0
      for d in order:
          total += clock
          clock += d
      return total


  def least_total_wait_brute(durations):
      """Try every order: O(n! * n). 8 jobs have 40,320 orders; 20 jobs have about 2.4 * 10**18."""
      return min((total_wait(p) for p in itertools.permutations(durations)), default=0)


  # Why the greedy choice is safe (an exchange argument):
  # take any order where a longer job L runs just before a shorter job S. Swap them.
  # Jobs before and after the pair wait exactly as long as before. S now starts L minutes earlier,
  # L now starts S minutes later, so the total changes by S - L < 0. Every order with such a pair can be improved,
  # so a best order has no such pair: it is sorted by duration. The greedy choice is safe.
  def swap_gain(order, i):
      swapped = order[:i] + [order[i + 1], order[i]] + order[i + 2:]
      return total_wait(order) - total_wait(swapped)


  assert swap_gain([5, 2, 9], 0) == 5 - 2           # swapping 5 and 2 lowers the total by exactly 3


  # A greedy rule that is NOT safe: fill a bag that holds 50 kg, taking whole items only,
  # always picking the item with the most value per kg first.
  def bag_greedy(items, capacity):
      value = 0
      for v, w in sorted(items, key=lambda it: it[0] / it[1], reverse=True):
          if w <= capacity:
              value += v
              capacity -= w
      return value


  items = [(60, 10), (100, 20), (120, 30)]          # (value, weight): 6, 5 and 4 per kg
  assert bag_greedy(items, 50) == 160               # greedy takes 10 kg + 20 kg, then 30 kg does not fit
  assert 100 + 120 == 220 and 20 + 30 <= 50         # but the 20 kg and 30 kg items fit together and are worth more


  assert least_total_wait([3, 1, 2]) == 4           # order 1, 2, 3: waits 0 + 1 + 3
  assert least_total_wait([]) == 0                  # no jobs
  assert least_total_wait([7]) == 0                 # one job never waits
  assert least_total_wait([2, 2, 2]) == 6           # duplicates: 0 + 2 + 4

  for _ in range(500):                              # the greedy matches the brute force on random inputs
      jobs = [random.randint(0, 9) for _ in range(random.randint(0, 7))]
      assert least_total_wait(jobs) == least_total_wait_brute(jobs)
      order = jobs[:]
      random.shuffle(order)
      for i in range(len(order) - 1):               # the exchange argument, checked: swapping a
          # neighbouring pair lowers the total by exactly (first duration - second duration)
          assert swap_gain(order, i) == order[i] - order[i + 1]
  print("all greedy checks passed")

  # Output:
  # all greedy checks passed
guided_exercise: >
  Run the program. Then work out the exchange argument by hand for the jobs 4, 1 and 3: list all six orders with
  their total waits, and check that the shortest-first order (1, 3, 4) has the smallest total, 5, and the
  longest-first order (4, 3, 1) has the largest, 11. Next, change `sorted(durations)` to
  `sorted(durations, reverse=True)` and run again: the comparison with the brute force fails within the first
  few random inputs. Put it back. Finally, try another tempting rule for the bag: take the item with the highest
  value first. With a bag that holds 10 kg and the items (10, 10 kg), (6, 5 kg) and (6, 5 kg), that rule gets 10,
  while the two small items together get 12. Write one sentence on why a single counterexample is enough to
  reject a greedy rule, but no number of passing examples proves one.
independent_exercise: >
  Each job has a duration and a deadline, and one machine runs them one after another starting at time 0. A
  job's lateness is how far it finishes after its deadline (0 if it is on time). Write
  `least_max_lateness(jobs)` that returns the smallest possible largest lateness. Try ordering by earliest
  deadline, write the exchange argument for it in a comment (what happens when you swap a neighbouring pair whose
  deadlines are out of order?), and compare your function with a brute force over every order on 500 random
  inputs of up to 7 jobs. Include no jobs, one job, and jobs with equal deadlines. State its time and space
  complexity.
quiz:
  - id: q.dsa.greedy.1
    stem: A greedy algorithm sorts n items and then makes one pass over them. What are its time and extra space?
    options: ["O(n log n) time for the sort, and O(n) extra space for the sorted copy", "O(n) time and O(1) space", "O(n^2) time and O(n^2) space", "O(2^n) time, since every choice is tried"]
    answer: 0
    explanation: The pass is O(n), so the sort dominates. `sorted()` makes a new list of n items; the pass itself usually needs only a few variables.
  - id: q.dsa.greedy.2
    stem: What does an exchange argument show?
    options: ["That the greedy algorithm runs fast", "That any answer which differs from the greedy choice can be changed, one swap at a time, into one at least as good that agrees with it", "That every input has a unique answer", "That the brute force is wrong"]
    answer: 1
    explanation: If swapping towards the greedy choice never makes things worse, some best answer makes the greedy choice, so making it is safe.
  - id: q.dsa.greedy.3
    stem: Your greedy rule passes 20 hand-made examples. What is the best next step?
    options: ["Ship it; 20 examples are enough", "Compare it with a brute force on many small random inputs, and look for an argument that the choice is safe", "Add more hand-made examples until it reaches 100", "Rewrite it with recursion"]
    answer: 1
    explanation: Hand-made examples tend to share the author's blind spots. A brute-force comparison finds counterexamples quickly, and a proof explains why none exist.
  - id: q.dsa.greedy.4
    stem: Whole items go into a bag that holds 50 kg. The items are (value 60, 10 kg), (100, 20 kg) and (120, 30 kg). What does "best value per kg first" get, and what is the best possible?
    options: ["160, and the best is 220", "220, and the best is 220", "280, and the best is 280", "180, and the best is 220"]
    answer: 0
    explanation: The rule takes 60 and 100, after which the 30 kg item no longer fits. Taking the 20 kg and 30 kg items instead gives 220, so the rule is not safe for whole items.
assignment: >
  Write `fewest_meeting_rooms(meetings)` that returns how many rooms are needed so that no two meetings in the
  same room overlap (a meeting that ends at 10 and one that starts at 10 can share a room). Use a greedy idea:
  process meetings by start time and reuse a room whose meeting has already ended. Write the argument for why
  that choice is safe in a comment, add asserts for no meetings, one meeting, identical meetings and meetings that
  only touch, and compare it with a brute force on 500 random small inputs.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for a greedy algorithm

The statement asks for the most, the fewest, the earliest or the cheapest, and there is a natural order in
which to make decisions: by deadline, by size, by ratio, by position along a line. Typical phrases are
"minimum number of", "maximum number of non-...", "can you reach", "schedule", or "order so that". A greedy
algorithm is worth trying when, after making one choice, what is left is a smaller problem of the same kind and
the choice never needs to be taken back. If later choices could make you regret an earlier one, think of
backtracking or dynamic programming instead.

## The template and its invariant

Usually: sort the input by the key the greedy rule needs, then make one pass, keeping a few running values (a
clock, a count, the last item taken) and taking or skipping each item. The invariant is "the
choices made so far can be extended to a best answer". To argue it, use an **exchange argument**: take any best
answer that disagrees with the greedy choice, swap in the greedy choice, and show the result is no worse. Then
check your reasoning: compare the greedy code with a brute force on many small random inputs. One failing input
is enough to reject a rule; no number of passing ones proves it, which is why the argument matters. The cost is
usually O(n log n) for the sort plus O(n) for the pass.

## Common mistakes

- Choosing a rule because it worked on the examples in the statement, with no argument that it is safe.
- Sorting by a key that sounds right but has no exchange argument behind it, such as value per kg for whole items.
- Ignoring ties and touching boundaries: decide whether equal values or an end equal to a start count as a clash.
- Using greedy where a choice can block a better choice later; a small counterexample shows it, and then another pattern is needed.
- Forgetting the empty input and the single item.

## Practise it

- Can you reach the end?: each value is the longest jump allowed from that spot, and shorter jumps are allowed too.
- Fewest intervals to remove: intervals that only touch at an end point do not count as overlapping.
- Gas station loop: the road is a circle, the tank starts empty, and the answer may be that no start works.
