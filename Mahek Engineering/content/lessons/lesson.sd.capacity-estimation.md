---
id: lesson.sd.capacity-estimation
title: Back-of-envelope capacity estimation
type: text
track: system-design
topics: [Capacity estimation]
est_min: 45
objectives:
  - Turn daily users and actions into average and peak queries per second (QPS) for reads and writes.
  - Estimate storage over the retention period, including replicas, and network bandwidth in and out.
  - Write every input as a named assumption in code, so the estimate can be checked and changed.
prerequisites: [lesson.sd.requirements]
real_world: >
  Estimates decide whether one database is enough or the data must be split, whether images belong in object
  storage, and roughly how many servers to budget for. Teams do them in design reviews in a few minutes. They
  are not meant to be exact; they are meant to find which number is large enough to shape the design.
visual: |
  ASSUMPTIONS                         DERIVED (computed, not guessed)
  10M daily users ──┬─ x 0.5 posts ──► 5M writes/day  ──÷ 86,400──► ~58 write QPS  ──x3──► ~174 peak
                    └─ x 50 views  ──► 500M reads/day ──÷ 86,400──► ~5,787 read QPS ──x3──► ~17,361 peak

  avg post = 1 KB text + 20% x 500 KB image = 101 KB
     5M posts/day x 101 KB ──► 505 GB/day ──x 365 x 5 years x 3 copies──► ~2.8 PB
     5,787 reads/s x 101 KB ──► ~584 MB/s out (~4.7 Gbit/s)
visual_alt: >
  On the left are assumptions: 10 million daily users, half a post and 50 views per user per day. They become 5
  million writes and 500 million reads per day, about 58 write and 5,787 read queries per second on average and
  three times that at peak. An average post of 101 KB gives 505 GB of new data per day, about 2.8 PB over five
  years with three copies, and about 584 MB per second of outgoing traffic.
visual_caption: Each derived number comes from the assumptions on its left; change an assumption and the rest follow.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Look for the capacity estimation videos in the playlist and redo one of their estimates in Python."}
  - {resource: high-scalability, role: supplementary, note: "Architecture write-ups often quote real traffic numbers; compare them with your own estimates."}
walkthrough: |
  # Back-of-envelope estimate for a posting app, computed instead of guessed.
  import math
  from dataclasses import dataclass

  SECONDS_PER_DAY = 24 * 60 * 60          # 86,400; about 10^5 for mental maths


  @dataclass(frozen=True)
  class Assumptions:                       # every input is an assumption: write them down
      daily_active_users: int = 10_000_000
      posts_per_user_per_day: float = 0.5
      views_per_user_per_day: int = 50     # posts shown in feeds
      peak_to_average: float = 3.0
      text_bytes: int = 1_000              # text plus metadata per post
      image_share: float = 0.2             # 1 post in 5 has an image
      image_bytes: int = 500_000
      years_kept: int = 5
      copies: int = 3                      # replicas of every byte
      requests_per_server: int = 2_000     # what one app server handles (measure yours)


  def human_bytes(n: float) -> str:
      for unit in ("B", "KB", "MB", "GB", "TB", "PB"):
          if n < 1000:
              return f"{n:.1f} {unit}"
          n /= 1000
      return f"{n:.1f} EB"


  def estimate(a: Assumptions) -> dict[str, float]:
      writes_per_day = a.daily_active_users * a.posts_per_user_per_day
      reads_per_day = a.daily_active_users * a.views_per_user_per_day
      bytes_per_post = a.text_bytes + a.image_share * a.image_bytes   # average, not worst case
      out = {
          "write_qps": writes_per_day / SECONDS_PER_DAY,
          "read_qps": reads_per_day / SECONDS_PER_DAY,
          "bytes_per_post": bytes_per_post,
          "storage_per_day": writes_per_day * bytes_per_post,
      }
      out["peak_read_qps"] = out["read_qps"] * a.peak_to_average
      out["peak_write_qps"] = out["write_qps"] * a.peak_to_average
      out["storage_total"] = out["storage_per_day"] * 365 * a.years_kept * a.copies
      out["ingress_per_s"] = out["write_qps"] * bytes_per_post
      out["egress_per_s"] = out["read_qps"] * bytes_per_post
      out["servers_at_peak"] = math.ceil((out["peak_read_qps"] + out["peak_write_qps"]) / a.requests_per_server)
      return out


  a = Assumptions()
  e = estimate(a)
  print(f"write QPS {e['write_qps']:,.0f} avg, {e['peak_write_qps']:,.0f} peak")
  print(f"read QPS  {e['read_qps']:,.0f} avg, {e['peak_read_qps']:,.0f} peak")
  print(f"read:write ratio {e['read_qps'] / e['write_qps']:.0f}:1")
  print(f"average post {human_bytes(e['bytes_per_post'])}, new data per day {human_bytes(e['storage_per_day'])}")
  print(f"storage for {a.years_kept} years x {a.copies} copies: {human_bytes(e['storage_total'])}")
  print(f"bandwidth in {human_bytes(e['ingress_per_s'])}/s, out {human_bytes(e['egress_per_s'])}/s "
        f"({e['egress_per_s'] * 8 / 1e9:.1f} Gbit/s)")
  print(f"app servers at peak: {e['servers_at_peak']} (before headroom)")

  # What dominates? Halve image size and see which numbers move.
  smaller = estimate(Assumptions(image_bytes=250_000))
  print(f"with 250 KB images: storage {human_bytes(smaller['storage_total'])}, "
        f"egress {human_bytes(smaller['egress_per_s'])}/s")

  assert round(e["write_qps"]) == 58 and round(e["read_qps"]) == 5787
  assert 2.7e15 < e["storage_total"] < 2.8e15          # about 2.8 PB
  assert smaller["storage_total"] < e["storage_total"] / 1.9   # images are almost all of it
  assert e["servers_at_peak"] == 9
  print("all checks passed")

  # Output:
  # write QPS 58 avg, 174 peak
  # read QPS  5,787 avg, 17,361 peak
  # read:write ratio 100:1
  # average post 101.0 KB, new data per day 505.0 GB
  # storage for 5 years x 3 copies: 2.8 PB
  # bandwidth in 5.8 MB/s, out 584.5 MB/s (4.7 Gbit/s)
  # app servers at peak: 9 (before headroom)
  # with 250 KB images: storage 1.4 PB, egress 295.1 MB/s
  # all checks passed
guided_exercise: >
  Run the script, then change one assumption at a time and note which outputs move: double the daily users,
  set image_share to 0, and set copies to 2. Which single assumption has the biggest effect on storage? On
  bandwidth? Write the answer as a comment at the top of the file.
independent_exercise: >
  Write an `Assumptions` dataclass and `estimate` function for a chat app: 50 million daily users, 40
  messages sent per user per day, 200 bytes per message, messages kept for 2 years with 3 copies, and a peak
  of 5 times the average. Print write QPS (average and peak), storage per day and in total, and add asserts
  for two of your numbers checked by hand.
quiz:
  - id: q.sdreq.5
    stem: 2 million users each make 10 requests per day. Roughly what is the average QPS?
    options: ["About 23", "About 230", "About 2,300", "About 23,000"]
    answer: 1
    explanation: 20 million requests divided by 86,400 seconds is about 231 per second. Rounding a day to 10^5 seconds gives 200, which is close enough.
  - id: q.sdreq.6
    stem: Why multiply average QPS by a peak factor?
    options: ["Traffic is not spread evenly; the system must survive the busiest hour, not the average one", "To add a safety margin for disk space", "Because QPS is always measured in minutes", "To count replicas"]
    answer: 0
    explanation: Daily traffic has busy hours and events. Size for the peak and keep the average for cost estimates.
  - id: q.sdreq.7
    stem: In the walkthrough, what makes up almost all the storage?
    options: ["Post text", "Metadata", "Images, even though only 1 post in 5 has one", "Replication logs"]
    answer: 2
    explanation: 20% of 500 KB is 100 KB per post on average, against 1 KB of text. Halving image size roughly halves total storage, which tells you where to optimise.
  - id: q.sdreq.8
    stem: Why write the assumptions as named values in code instead of doing the maths in your head?
    options: ["Python is more accurate than mental maths", "Others can see and challenge each assumption, and changing one updates every derived number", "Estimates must be exact", "Interviewers require Python"]
    answer: 1
    explanation: An estimate is only as good as its assumptions. Naming them makes them easy to question and to change.
assignment: >
  For the link-saving service from the previous lesson, write an estimate script with named assumptions.
  Print average and peak read and write QPS, storage for 5 years with replicas, and outgoing bandwidth. Add
  three sentences on which number most affects the design and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## From users to QPS

Start from daily active users and how many times each one reads and writes per day. Divide by the 86,400
seconds in a day to get average QPS; rounding a day to 100,000 seconds is fine for mental checks. Multiply by
a peak factor for the busiest period. Keep reads and writes separate: their ratio tells you whether caching
and read replicas will help.

## Storage and bandwidth

Storage per day is writes per day times the average size of one write. Multiply by how long you keep the data
and by the number of copies. Bandwidth out is reads per second times the size of what each read returns.
Use average sizes for totals and think separately about the largest objects, such as images or video, which
often belong in object storage behind a CDN.

## Use the numbers, then move on

An estimate is useful when it changes a decision: whether data fits on one machine, whether you need a cache,
how many servers to budget for. Round freely, state every assumption, and check the result for orders of
magnitude rather than exact digits. Then return to the design.
