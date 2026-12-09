---
id: lesson.dsa.two-pointers
title: Two pointers
type: text
track: dsa
topics: [Two pointers]
est_min: 40
objectives:
  - Recognise problems where two indices moving through a sequence replace a nested loop.
  - Write the two main shapes of the pattern, opposite ends and slow and fast, and state the invariant each one keeps.
  - Explain why each pointer only moves forward, so the whole scan is O(n).
prerequisites: [lesson.dsa.arrays]
real_world: >
  Merging sorted runs is the heart of merge sort and of the sort-merge join that databases use to join two
  large sorted tables. Tools that compare two versions of a file, deduplicate sorted logs, or squeeze extra
  spaces out of a buffer in place all walk two positions through the data at once. The same idea turns many
  interview problems from O(n^2) into O(n).
visual: |
  Opposite ends (squares of a sorted list, filled from the back):

     nums:  [-4, -1,  0,  3, 10]
              ▲                ▲
            left             right      |-4| < |10|  -> write 100, right moves in
     out:   [ _,  _,  _,  _, 100]
                             ▲ write

  Slow and fast (dedupe a sorted list in place):

     nums:  [1, 1, 2, 3, 3, 3]
                ▲  ▲
             slow  fast                 nums[:slow] = values kept so far, each once
visual_alt: >
  Top: a sorted list with a left pointer at the first item and a right pointer at the last. The larger absolute
  value is at the right end, so its square, 100, is written into the last free slot of the output and the right
  pointer moves inward. Bottom: a sorted list with a slow pointer marking the end of the deduplicated part and a
  fast pointer scanning ahead; everything before slow holds each value once.
visual_caption: Each pointer only moves one way, so together they visit each item at most once.
references:
  - {resource: neetcode-roadmap, role: primary, note: "The roadmap groups practice problems by pattern; work through its two pointers group after this lesson."}
  - {resource: takeuforward-guides, role: secondary, note: "Pattern-wise articles; search the site for two pointers for more worked examples."}
  - {resource: yt-chai-dsa, role: secondary, note: "Hindi DSA playlist; use the videos on arrays for more practice with index-based thinking."}
  - {resource: visualgo-animations, role: secondary, note: "Watch the merge step of merge sort to see two pointers moving through two sorted halves."}
walkthrough: |
  import random


  # Opposite ends: squares of a sorted list, returned sorted.
  # The largest square is always at one of the two ends, so fill the answer from the back.
  def sorted_squares(nums: list[int]) -> list[int]:
      out = [0] * len(nums)
      left, right = 0, len(nums) - 1
      for write in range(len(nums) - 1, -1, -1):   # invariant: out[write+1:] holds the largest squares, sorted
          if abs(nums[left]) > abs(nums[right]):
              out[write] = nums[left] * nums[left]
              left += 1
          else:
              out[write] = nums[right] * nums[right]
              right -= 1
      return out
  # O(n) time, O(n) space for the output (O(1) extra)


  def sorted_squares_brute(nums: list[int]) -> list[int]:
      return sorted(x * x for x in nums)              # O(n log n) time


  # Same direction (slow and fast): remove duplicates from a sorted list in place.
  def dedupe_sorted(nums: list[int]) -> int:
      slow = 0                                        # invariant: nums[:slow] holds each value seen so far once
      for fast in range(len(nums)):
          if slow == 0 or nums[fast] != nums[slow - 1]:
              nums[slow] = nums[fast]
              slow += 1
      return slow                                     # the first `slow` items are the answer
  # O(n) time, O(1) extra space


  def dedupe_brute(nums: list[int]) -> int:
      unique = sorted(set(nums))                      # builds a new list: O(n) extra space
      nums[:len(unique)] = unique
      return len(unique)


  assert sorted_squares([-4, -1, 0, 3, 10]) == [0, 1, 9, 16, 100]
  assert sorted_squares([]) == []                     # empty input
  assert sorted_squares([-5]) == [25]                 # one element
  assert sorted_squares([-2, -2, 2, 2]) == [4, 4, 4, 4]   # duplicates
  assert sorted_squares([-3, -2, -1]) == [1, 4, 9]    # all negative

  for case, want in [([1, 1, 2, 3, 3, 3], [1, 2, 3]), ([], []), ([7], [7]), ([2, 2, 2], [2])]:
      k = dedupe_sorted(case)
      assert case[:k] == want, (case, k, want)

  for _ in range(1000):                               # compare with the brute force on random input
      data = sorted(random.randint(-20, 20) for _ in range(random.randint(0, 15)))
      assert sorted_squares(data) == sorted_squares_brute(data)
      a, b = data[:], data[:]
      ka, kb = dedupe_sorted(a), dedupe_brute(b)
      assert a[:ka] == b[:kb]
  print("all two-pointer checks passed")

  # Output:
  # all two-pointer checks passed
guided_exercise: >
  Run the program. Then trace `sorted_squares([-7, -3, 2, 3, 11])` by hand on paper: for each step write down
  left, right, which square is written and where. Check your final list against the program (it should be
  [4, 9, 9, 49, 121]). Next, delete `slow == 0 or` from `dedupe_sorted` and call it on [2, 2, 2]. It now returns
  0, because with slow at 0 the check reads `nums[-1]`, the last item, which equals the first. Put the guard back
  and say in one sentence which part of the invariant the guard protects.
independent_exercise: >
  Write `is_subsequence(s, t)` that returns True if the letters of `s` appear in `t` in the same order, not
  necessarily next to each other ("ace" is a subsequence of "abcde", "aec" is not). Use one pointer in each
  string and no slicing. Test it with an empty `s`, an empty `t`, and repeated letters, and state its time and
  space complexity.
quiz:
  - id: q.dsa.two-pointers.1
    stem: In the opposite-ends shape on a sorted list, why is it safe to move a pointer inward after one comparison?
    options: ["Because the list is short", "Because the comparison proves the item under that pointer cannot be part of any better answer, so it can be discarded", "Because Python lists are sorted automatically", "It is not safe; the brute force is needed"]
    answer: 1
    explanation: Every move must discard an item for a reason. Sortedness gives that reason, which is why most opposite-ends problems sort first or are given sorted input.
  - id: q.dsa.two-pointers.2
    stem: What are the time and extra space of `dedupe_sorted` on a list of n items?
    options: ["O(n^2) time, O(1) space", "O(n log n) time, O(n) space", "O(n) time, O(1) extra space", "O(n) time, O(n) extra space"]
    answer: 2
    explanation: The fast pointer visits each item once and the slow pointer never passes it, and the list is changed in place.
  - id: q.dsa.two-pointers.3
    stem: In the slow and fast shape, what does the slow pointer mark?
    options: ["The item being compared next", "The end of the part of the list that already holds the answer", "The middle of the list", "The last duplicate found"]
    answer: 1
    explanation: Everything before slow is finished and correct; fast scans ahead for the next item worth keeping.
  - id: q.dsa.two-pointers.4
    stem: Which signal in a problem statement points most strongly to two pointers?
    options: ["The input is a tree", "The input is sorted, or order does not matter so it can be sorted, and you compare pairs of items", "You must count how often each value occurs", "You need the shortest path between two places"]
    answer: 1
    explanation: Sorted input lets one comparison rule out a whole side. Counting points to hashing, and paths point to graphs.
assignment: >
  Write `merge_sorted(a, b)` that merges two sorted lists of numbers into one sorted list with two pointers and
  without calling `sorted`. Add asserts for empty lists, lists of different lengths and equal values in both
  lists, and compare it with `sorted(a + b)` on 1,000 random pairs of lists.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## When to reach for two pointers

Look for a sequence (a list or a string) where the obvious answer compares every pair of items with two nested
loops. Strong signals: the input is sorted, or sorting it does not change the answer; the question talks about a
pair, both ends, or reading the same from both sides; or it asks you to change a list in place with O(1) extra
space. If you need to know whether a value was seen before anywhere in the input, hashing usually fits better.

## The template and its invariant

There are two common shapes. **Opposite ends**: `left = 0`, `right = n - 1`, loop `while left < right`, and at
each step use one comparison to decide which pointer moves inward. **Slow and fast**: `fast` scans every item,
and `slow` marks where the next kept item goes. Before writing code, say the invariant out loud: for opposite
ends, "no answer uses an item outside `left..right` that is better than the best already recorded"; for slow and
fast, "`nums[:slow]` is the finished answer for `nums[:fast]`". Each pointer moves only one way, at most n steps,
so the scan is O(n) time and O(1) extra space.

## Common mistakes

- Moving a pointer without a reason. Every move must be justified by the comparison and the sorted order.
- Using `<=` instead of `<` in the loop condition, so both pointers land on the same item and it is used twice.
- Forgetting to skip equal neighbours when the answer must not repeat a value.
- Reading `nums[slow - 1]` when slow is 0, which in Python quietly reads the last item instead of failing.
- Sorting when the problem needs the original positions; keep (value, index) pairs if you sort.

## Practise it

- Valid palindrome: a string compared from both ends, where some characters must be ignored.
- Container with the most water: a pair of positions whose score depends on both their distance apart and their values.
- Three numbers that sum to zero: triples instead of pairs, where the same triple must not appear twice in the answer.
