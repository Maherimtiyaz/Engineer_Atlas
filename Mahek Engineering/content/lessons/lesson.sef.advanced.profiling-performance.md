---
id: lesson.sef.advanced.profiling-performance
title: Profiling and performance - cProfile, timeit and tracemalloc
type: text
track: python
topics: [Advanced Python]
est_min: 60
objectives:
  - Find where a program spends its time with `python -m cProfile -s tottime`, and read ncalls, tottime and cumtime.
  - Confirm a suspected hotspot with `timeit` before changing code, and compare versions fairly (same input, repeated runs, best time).
  - Measure peak memory with `tracemalloc`, and cut it by streaming input instead of loading it all.
  - Keep a fast version correct by comparing its output with the slow version, and know when to stop optimising.
prerequisites: [lesson.sef.debugging.pdb-and-logging, lesson.sef.shell.processes-env-scripts]
real_world: >
  A report that took a second on test data takes minutes in production, or a worker is killed for using too
  much memory. Guessing at the cause wastes days and often makes the code worse. Engineers measure first:
  a profiler shows which function owns the time, a micro-benchmark proves the cause, and a memory tracer
  shows the peak. Most real slowdowns are a wrong data structure or repeated work, not slow Python.
visual: |
  measure ──► find ──► prove ──► fix ──► check ──► measure again
  time        cProfile  timeit    set()   cmp       bench / tracemalloc

  cProfile -s tottime (slow version, 100,000 lines)
    tottime   function
    ~4 s      unique_users_per_day   ◄── its OWN time: `user not in list` scans the list
    ~0.1 s    json loads / decode
  after the fix the order changes: parsing JSON is now the biggest cost
visual_alt: >
  A loop of six steps: measure with time, find the hotspot with cProfile, prove the cause with timeit, fix
  it, check the output is unchanged, and measure again with a benchmark or tracemalloc. Below, a cProfile
  table for the slow version shows about four seconds of tottime in unique_users_per_day itself, because a
  membership test on a list is not a function call, and only about a tenth of a second in JSON decoding.
  After the fix, JSON parsing becomes the largest cost.
visual_caption: Profile to find, benchmark to prove, compare outputs to stay correct, then measure again.
references:
  - {resource: python-tutorial, role: primary, note: "Read 'Performance Measurement' in chapter 10, 'Brief Tour of the Standard Library'."}
  - {resource: missing-semester, role: secondary, note: "The 2020 lecture 'Debugging and Profiling' covers profilers, timing and resource monitoring."}
walkthrough: |
  # Run with Python 3.13 on Linux. Every time below varies by machine and by run; compare ratios, not absolutes.
  # 1. Make realistic input: 100,000 JSON log lines, 10,000 users, 7 days.
  $ cat > make_events.py <<'EOF'
  import json
  import random

  random.seed(7)
  with open("events.jsonl", "w") as f:
      for _ in range(100_000):
          day = random.randint(1, 7)
          ts = f"2026-12-0{day}T{random.randint(0, 23):02d}:{random.randint(0, 59):02d}:00+00:00"
          f.write(json.dumps({"ts": ts, "user": f"u{random.randint(1, 10_000)}", "path": "/notes"}) + "\n")
  EOF
  $ python3 make_events.py && wc -l events.jsonl
  100000 events.jsonl
  # 2. The slow version: unique users per day.
  $ cat > report.py <<'EOF'
  import json
  import sys
  from datetime import datetime


  def parse(line: str) -> dict:
      rec = json.loads(line)
      rec["ts"] = datetime.fromisoformat(rec["ts"])
      return rec


  def unique_users_per_day(lines) -> dict:
      seen: dict = {}
      for line in lines:
          rec = parse(line)
          users = seen.setdefault(rec["ts"].date().isoformat(), [])
          if rec["user"] not in users:  # a list: every check scans it
              users.append(rec["user"])
      return {day: len(users) for day, users in sorted(seen.items())}


  if __name__ == "__main__":
      with open(sys.argv[1]) as f:
          print(unique_users_per_day(f))
  EOF
  $ time python3 report.py events.jsonl > before.txt

  real	0m4.044s
  user	0m3.795s
  sys	0m0.004s
  # 3. Where does the time go? Sort by tottime: time spent in the function itself, not in what it calls.
  $ python3 -m cProfile -s tottime report.py events.jsonl | head -n 12
  {'2026-12-01': 7686, '2026-12-02': 7624, '2026-12-03': 7568, '2026-12-04': 7644, '2026-12-05': 7612, '2026-12-06': 7587, '2026-12-07': 7573}
           1558804 function calls (1558677 primitive calls) in 4.786 seconds

     Ordered by: internal time

     ncalls  tottime  percall  cumtime  percall filename:lineno(function)
          1    4.049    4.049    4.782    4.782 report.py:12(unique_users_per_day)
     100000    0.165    0.000    0.364    0.000 decoder.py:340(decode)
     100000    0.096    0.000    0.496    0.000 __init__.py:304(loads)
     100000    0.091    0.000    0.616    0.000 report.py:6(parse)
     100000    0.081    0.000    0.081    0.000 decoder.py:351(raw_decode)
     200000    0.067    0.000    0.067    0.000 {method 'match' of 're.Pattern' objects}
  # One function owns almost all the time, and it is its own time (tottime), not json or datetime.
  # cProfile only sees function calls: `x in some_list` is not a call, so its cost lands on the caller.
  # 4. Check the suspect with timeit before changing anything: membership in a list versus a set.
  $ python3 -m timeit -s "users = [f'u{i}' for i in range(7000)]" "'u6999' in users"
  5000 loops, best of 5: 54.4 usec per loop
  $ python3 -m timeit -s "users = {f'u{i}' for i in range(7000)}" "'u6999' in users"
  10000000 loops, best of 5: 25.4 nsec per loop
  # 5. Fix the hotspot: a set per day. Then profile again, because the next hotspot is now visible.
  $ cat > report_v2.py <<'EOF'
  import json
  import sys
  from datetime import datetime


  def parse(line: str) -> dict:
      rec = json.loads(line)
      rec["ts"] = datetime.fromisoformat(rec["ts"])
      return rec


  def unique_users_per_day(lines) -> dict:
      seen: dict = {}
      for line in lines:
          rec = parse(line)
          seen.setdefault(rec["ts"].date().isoformat(), set()).add(rec["user"])  # a set: O(1) membership
      return {day: len(users) for day, users in sorted(seen.items())}


  if __name__ == "__main__":
      with open(sys.argv[1]) as f:
          print(unique_users_per_day(f))
  EOF
  $ python3 report_v2.py events.jsonl > after.txt
  $ cmp before.txt after.txt && echo "same output"
  same output
  $ python3 -m cProfile -s tottime report_v2.py events.jsonl | head -n 12
  {'2026-12-01': 7686, '2026-12-02': 7624, '2026-12-03': 7568, '2026-12-04': 7644, '2026-12-05': 7612, '2026-12-06': 7587, '2026-12-07': 7573}
           1605510 function calls (1605383 primitive calls) in 0.891 seconds

     Ordered by: internal time

     ncalls  tottime  percall  cumtime  percall filename:lineno(function)
          1    0.166    0.166    0.884    0.884 report_v2.py:12(unique_users_per_day)
     100000    0.156    0.000    0.346    0.000 decoder.py:340(decode)
     100000    0.094    0.000    0.473    0.000 __init__.py:304(loads)
     100000    0.081    0.000    0.579    0.000 report_v2.py:6(parse)
     100000    0.076    0.000    0.076    0.000 decoder.py:351(raw_decode)
     200000    0.065    0.000    0.065    0.000 {method 'match' of 're.Pattern' objects}
  # Under cProfile this run took far longer than the same script without it: a deterministic profiler
  # pays a cost on every call, so call-heavy code looks slower than it is. Find with cProfile, measure with timeit.
  # 6. Parsing now dominates. We only need the day, and every ts starts with YYYY-MM-DD, so slice it.
  # Trade-off: slicing no longer validates the timestamp, so a malformed one is counted instead of raising.
  $ cat > report_v3.py <<'EOF'
  import json
  import sys
  from collections.abc import Iterable


  def unique_users_per_day(lines: Iterable[str]) -> dict[str, int]:
      seen: dict[str, set[str]] = {}
      for line in lines:
          rec = json.loads(line)
          seen.setdefault(rec["ts"][:10], set()).add(rec["user"])
      return {day: len(users) for day, users in sorted(seen.items())}


  if __name__ == "__main__":
      with open(sys.argv[1]) as f:
          print(unique_users_per_day(f))
  EOF
  $ python3 report_v3.py events.jsonl > after3.txt
  $ cmp before.txt after3.txt && echo "same output"
  same output
  # Single `time` runs are noisy. Time the three versions in one process: same input, best of 3 runs,
  # file reading excluded so only the function is measured.
  $ cat > bench.py <<'EOF'
  import timeit

  import report
  import report_v2
  import report_v3

  with open("events.jsonl") as f:
      lines = f.readlines()
  for mod in (report, report_v2, report_v3):
      best = min(timeit.repeat(lambda: mod.unique_users_per_day(lines), number=1, repeat=3))
      print(f"{mod.__name__:10} {best * 1000:8.0f} ms")
  EOF
  $ python3 bench.py
  report         4601 ms
  report_v2       209 ms
  report_v3       188 ms
  # 7. Memory: tracemalloc reports the peak of Python allocations while it is tracing.
  $ cat > mem.py <<'EOF'
  import tracemalloc

  from report_v3 import unique_users_per_day


  def peak_mb(fn) -> float:
      tracemalloc.start()
      fn()
      _, peak = tracemalloc.get_traced_memory()
      tracemalloc.stop()
      return peak / 1_000_000


  def all_at_once() -> dict[str, int]:
      with open("events.jsonl") as f:
          lines = f.readlines()  # the whole file as a list of strings
      return unique_users_per_day(lines)


  def streaming() -> dict[str, int]:
      with open("events.jsonl") as f:
          return unique_users_per_day(f)  # one line at a time


  assert all_at_once() == streaming()
  print(f"readlines(): peak {peak_mb(all_at_once):.1f} MB")
  print(f"streaming:   peak {peak_mb(streaming):.1f} MB")
  EOF
  $ python3 mem.py
  readlines(): peak 18.1 MB
  streaming:   peak 6.1 MB
guided_exercise: >
  Run the walkthrough. Then double the input: change make_events.py to write 200,000 lines with users up to
  20,000 into events2.jsonl. Before running, predict how much slower report.py gets. Each day's list doubles
  and the number of lookups doubles, so about four times is a fair guess; on the machine used here it went
  from about 4 s to about 23 s, while report_v3.py went from about 0.2 s to about 0.4 s. Then remove the
  `assert` line from mem.py, wrap the `print(...)` of the readlines version in a loop over 3 runs, and check
  that the peak stays the same each time: tracemalloc measures what is allocated while it traces, not what
  the process has ever used.
independent_exercise: >
  A job runner drains a queue with `while queue: job = queue.pop(0)` on a list. Write `drain_list(n)` and
  `drain_deque(n)` (the second uses `collections.deque` and `popleft()`), profile `drain_list(100_000)` with
  cProfile and find the line in the table that owns the time, then time both with `timeit.repeat(...,
  number=1, repeat=3)` at n = 50,000 and n = 100,000. Write down your numbers and the ratio. On the machine
  used here the list took about 0.2 s and 0.85 s and the deque about 2 ms and 5 ms: the list version grows
  with n squared because every pop(0) shifts all the remaining items.
quiz:
  - id: q.sefadv.5
    stem: "In a cProfile table, `process_rows` has tottime 3.9 s and cumtime 4.6 s, and nothing else is above 0.2 s. What does that tell you?"
    options:
      - "The slow part is code inside process_rows itself, such as a loop or an operator, not a function it calls"
      - "process_rows calls a slow library function"
      - "The profiler is broken"
      - "The program spent 3.9 s waiting for the disk"
    answer: 0
    explanation: tottime is time in the function's own code. Operations that are not function calls, such as `x in some_list`, are charged to the function that runs them.
  - id: q.sefadv.6
    stem: "Under cProfile a script takes 0.8 s, and without it 0.25 s. What is the right conclusion?"
    options:
      - "The script is really 0.8 s and the earlier timing was wrong"
      - "cProfile is useless for this script"
      - "cProfile adds a cost to every call, so use it to see where time goes and use timeit or plain timings to measure how long"
      - "The script has a memory leak"
    answer: 2
    explanation: A deterministic profiler records every call and return, which inflates call-heavy code. Its proportions are a guide; its totals are not the real run time.
  - id: q.sefadv.7
    stem: "You replace `datetime.fromisoformat(ts).date()` with `ts[:10]` and a benchmark shows 150 ms instead of 200 ms. What is the main trade-off?"
    options:
      - "Slicing is slower for long strings"
      - "Slicing no longer validates the timestamp, so a malformed value is counted instead of raising an error"
      - "Slicing changes the date to UTC"
      - "There is no trade-off; always slice"
    answer: 1
    explanation: The parser rejected bad input; the slice trusts it. A modest, noisy gain may not be worth losing that check, so decide with the numbers and the data's guarantees in front of you.
  - id: q.sefadv.8
    stem: Which change lowers peak memory when a function only needs to look at each line of a large file once?
    options:
      - "Call f.readlines() and then process the list"
      - "Convert the file to JSON first"
      - "Run tracemalloc during the job"
      - "Pass the open file object, which yields one line at a time, instead of a list of all lines"
    answer: 3
    explanation: Iterating the file keeps one line in memory at a time. In the walkthrough the peak fell from 18.1 MB to 6.1 MB for the same result.
assignment: >
  Pick a slow script or endpoint of your own (or generate data for one). Record the baseline with a repeatable
  benchmark, profile it, prove the cause with timeit, fix it, show the output is unchanged, and write a short
  before/after note with the numbers, the machine they came from, and any trade-off the fix introduced.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Measure before you change anything

Start with a timing of the real job on realistic data, because a hotspot at 1,000 rows may not be the one at
1,000,000. `python -m cProfile -s tottime script.py` lists functions by the time spent in their own code;
sort by `cumtime` instead to see which high-level call contains the cost. cProfile only sees function calls,
so a slow operator or loop shows up as tottime of the function that contains it, and it adds overhead to every
call: in the walkthrough the fixed version took roughly three times longer under the profiler. For long-running
services, sampling profilers that attach to a running process are the usual next tool; they are not covered
here.

## Prove the cause, then fix the structure

`python -m timeit -s "setup" "statement"` runs a small statement many times and reports the best of several
repeats, which removes most noise. Here it showed list membership at about 55 microseconds and set membership
at about 20 to 25 nanoseconds for 7,000 users, and the whole report went from about 4 s to about 0.2 s (the exact
figures vary by machine and run). The biggest wins usually come from a better data structure or from not
repeating work. After each fix, compare the output with the old version (`cmp`, or an assert in a test) and
profile again, because the next hotspot only becomes visible once the first is gone.

## Memory and when to stop

`tracemalloc.start()` traces Python allocations, `get_traced_memory()` returns the current and peak sizes, and
`take_snapshot().statistics("lineno")` shows which lines allocated most. It slows the program while tracing,
and it counts only memory allocated through Python, not the whole process. Streaming input instead of loading
it whole is the most common fix. Stop when the job meets its target: the last change in the walkthrough saved
a few tens of milliseconds, the gain varied between runs, and it gave up input validation.
