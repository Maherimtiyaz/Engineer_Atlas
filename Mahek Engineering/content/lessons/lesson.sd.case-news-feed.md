---
id: lesson.sd.case-news-feed
title: Case study - a news feed and fan-out
type: text
track: system-design
topics: [Architecture trade-offs, Message queues, Caching]
est_min: 55
objectives:
  - Design a home feed from requirements and computed estimates through API, data model and high-level design.
  - Compare fan-out on write (push) and fan-out on read (pull) with a cost model written in Python.
  - Explain the hybrid design that pushes ordinary posts and pulls celebrity posts, and what it gives up.
prerequisites: [lesson.sd.case-url-shortener, lesson.sd.message-queues-idempotency]
real_world: >
  Social apps, professional networks and many in-app activity screens show a feed built from the accounts a
  user follows. The hard part is not storing posts; it is deciding when to do the work of assembling each
  person's feed. Doing it when a post is written and doing it when a feed is read have very different costs,
  and accounts with millions of followers break the simple answer.
visual: |
  WRITE PATH (push for ordinary accounts)
  POST /posts ──► post service ──► posts table
                       │
                       └──► queue ──► fan-out workers ──► timeline cache: user -> [post ids, newest first]
                                     (skip celebrities)

  READ PATH
  GET /feed ──► feed service ──┬──► timeline cache (pushed posts)        ─┐
                               └──► recent posts of followed celebrities ─┴──► merge by time ──► page of 20

  cost per day (assumed load):  push 25,400 M writes | pull 40,000 M reads | hybrid 400 M writes + 2,200 M reads
visual_alt: >
  On the write path, a new post is saved in the posts table and a job goes on a queue. Fan-out workers copy the
  post id into each follower's timeline in a cache, but skip accounts that count as celebrities. On the read
  path, the feed service reads the user's precomputed timeline and the recent posts of the celebrities they
  follow, merges them by time and returns a page. Under the assumed load, pushing everything costs 25,400
  million timeline writes a day, pulling everything costs 40,000 million reads a day, and the hybrid costs 400
  million writes and 2,200 million reads.
visual_caption: Push does the work once per follower at write time; pull does it once per followee at read time; the hybrid picks per author.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Find the news feed (or social timeline) design video in the playlist and listen for how it treats accounts with many followers."}
  - {resource: redis-learn, role: supplementary, note: "Read how Redis lists and sorted sets work; either can hold a per-user list of recent post ids."}
  - {resource: yt-chai-system-design, role: alternative, note: "System design case studies explained in Hindi."}
walkthrough: |
  # News feed case study: what fan-out on write and fan-out on read cost, and a small hybrid feed.
  # 1 Requirements: post; follow; home feed of followed accounts, newest first; feed load p99 < 200 ms;
  #   a new post may take a few seconds to appear (eventual consistency is acceptable).
  # 3 API: POST /posts {"text": ...} -> 201   GET /feed?cursor=...&limit=20 -> {"posts": [...], "next_cursor": ...}
  # 4 Data model: posts(post_id, author_id, created_at, text), follows(follower_id, followee_id),
  #   timelines: per-user list of recent post ids in a cache (rebuildable from posts + follows)
  import heapq
  from collections import defaultdict, deque
  from dataclasses import dataclass

  # Cost model (every input is an assumption)
  DAILY_USERS = 10_000_000
  POSTS_PER_USER_PER_DAY = 0.2
  FEED_LOADS_PER_USER_PER_DAY = 20
  AVG_FOLLOWEES = 200                     # accounts each user follows
  NORMAL_FOLLOWERS = 200                  # followers of an ordinary account
  CELEBRITIES = 1_000                     # accounts with huge followings
  CELEBRITY_FOLLOWERS = 5_000_000
  CELEBRITY_POSTS_PER_DAY = 5
  CELEBS_FOLLOWED_PER_USER = 10           # of the 200 followees, how many are celebrities

  normal_posts = DAILY_USERS * POSTS_PER_USER_PER_DAY
  celeb_posts = CELEBRITIES * CELEBRITY_POSTS_PER_DAY
  feed_loads = DAILY_USERS * FEED_LOADS_PER_USER_PER_DAY

  # Push (fan-out on write): every post is written into every follower's timeline.
  push_writes = normal_posts * NORMAL_FOLLOWERS + celeb_posts * CELEBRITY_FOLLOWERS
  push_reads = feed_loads * 1                         # read one precomputed timeline
  # Pull (fan-out on read): every feed load queries every followee's recent posts.
  pull_writes = normal_posts + celeb_posts
  pull_reads = feed_loads * AVG_FOLLOWEES
  # Hybrid: push for ordinary accounts, pull only the few celebrities at read time.
  hybrid_writes = normal_posts * NORMAL_FOLLOWERS + celeb_posts
  hybrid_reads = feed_loads * (1 + CELEBS_FOLLOWED_PER_USER)

  for name, w, r in [("push", push_writes, push_reads), ("pull", pull_writes, pull_reads),
                     ("hybrid", hybrid_writes, hybrid_reads)]:
      print(f"{name:6} writes/day {w / 1e6:9,.0f} M   reads/day {r / 1e6:7,.0f} M")
  print(f"celebrity share of push writes: {celeb_posts * CELEBRITY_FOLLOWERS / push_writes:.0%}")


  # A small hybrid feed service
  @dataclass(frozen=True, order=True)
  class Post:
      ts: int
      author: str
      text: str


  class FeedService:
      def __init__(self, celebrity_threshold: int, timeline_len: int = 100):
          self.threshold = celebrity_threshold
          self.followers: dict[str, set[str]] = defaultdict(set)
          self.following: dict[str, set[str]] = defaultdict(set)
          self.posts: dict[str, list[Post]] = defaultdict(list)          # each author's own posts
          self.timelines: dict[str, deque[Post]] = defaultdict(lambda: deque(maxlen=timeline_len))
          self.fanout_writes = 0

      def follow(self, user: str, author: str) -> None:
          self.followers[author].add(user)
          self.following[user].add(author)

      def is_celebrity(self, author: str) -> bool:
          return len(self.followers[author]) >= self.threshold

      def post(self, author: str, ts: int, text: str) -> None:
          p = Post(ts, author, text)
          self.posts[author].append(p)
          if not self.is_celebrity(author):              # push: in production a queue worker does this
              for f in self.followers[author]:
                  self.timelines[f].appendleft(p)
                  self.fanout_writes += 1

      def feed(self, user: str, limit: int = 10) -> list[Post]:
          pushed = list(self.timelines[user])            # already newest first
          pulled = [sorted(self.posts[a], reverse=True)[:limit]
                    for a in self.following[user] if self.is_celebrity(a)]
          merged = heapq.merge(pushed, *pulled, reverse=True)   # each input is newest first
          return list(merged)[:limit]


  svc = FeedService(celebrity_threshold=3)
  for u in ["ana", "ben", "cat", "dev"]:
      svc.follow(u, "star")                              # 4 followers: a celebrity here
  svc.follow("ana", "ben")
  svc.follow("ana", "cat")
  svc.post("ben", 1, "hello from ben")
  svc.post("star", 2, "big announcement")
  svc.post("cat", 3, "cat's lunch")
  svc.post("star", 4, "second announcement")
  feed = svc.feed("ana")
  print([f"{p.ts}:{p.author}" for p in feed])
  print("fan-out writes:", svc.fanout_writes)

  assert round(push_writes / 1e9, 1) == 25.4 and round(pull_reads / 1e9) == 40
  assert hybrid_writes < push_writes / 60 and hybrid_reads < pull_reads / 18
  assert [p.ts for p in feed] == [4, 3, 2, 1]           # newest first, both sources merged
  assert svc.fanout_writes == 2                          # celebrity posts were not pushed
  assert svc.feed("dev") == [Post(4, "star", "second announcement"), Post(2, "star", "big announcement")]
  print("all checks passed")

  # Output:
  # push   writes/day    25,400 M   reads/day     200 M
  # pull   writes/day         2 M   reads/day  40,000 M
  # hybrid writes/day       400 M   reads/day   2,200 M
  # celebrity share of push writes: 98%
  # ['4:star', '3:cat', '2:star', '1:ben']
  # fan-out writes: 2
  # all checks passed
guided_exercise: >
  Run the script. Change CELEBRITY_FOLLOWERS to 50,000 and see how the share of push writes from celebrities
  changes. Then set CELEBS_FOLLOWED_PER_USER to 50 and compare the hybrid's reads with pull. In the service,
  lower `celebrity_threshold` to 2 so `ben` and `cat` are not pushed either; check that the feed for `ana` is
  still in the same order and that `fanout_writes` drops.
independent_exercise: >
  Add `unfollow(user, author)` to `FeedService`. Decide what happens to the author's posts already pushed into
  the user's timeline, implement it (remove them, or filter them when reading), and write asserts that an
  unfollowed author's posts no longer appear in the feed. Add a comment on the cost of your choice for an
  author with many posts.
quiz:
  - id: q.sdcase.5
    stem: What does fan-out on write (push) do when someone posts?
    options: ["Nothing until a follower opens the app", "Copies the new post id into the stored timeline of every follower", "Sends an email to every follower", "Deletes old posts"]
    answer: 1
    explanation: Push does the work at write time, so reading a feed is one lookup. The cost grows with the number of followers.
  - id: q.sdcase.6
    stem: In the walkthrough's cost model, why does pushing everything cost about 25,400 million writes a day?
    options: ["Ordinary users post too often", "Celebrity posts are each copied to millions of followers; they make up 98% of the push writes", "Feeds are loaded 20 times a day", "Timelines are stored three times"]
    answer: 1
    explanation: 5,000 celebrity posts a day times 5 million followers is 25,000 million writes, against 400 million for all ordinary posts.
  - id: q.sdcase.7
    stem: The hybrid design pulls celebrity posts at read time. What does it cost?
    options: ["Nothing", "Each feed load does a few extra reads (one per followed celebrity) and a merge, so reads are slower than a single timeline lookup", "Celebrity posts never appear", "Every post is written twice"]
    answer: 1
    explanation: The model puts it at 11 reads per feed load instead of 1. That is still far cheaper than 200 per load for pull.
  - id: q.sdcase.8
    stem: Why is fan-out done by queue workers rather than inside the POST /posts request?
    options: ["Queues are required by HTTP", "Writing to thousands of timelines takes time; the post request returns quickly and workers catch up within seconds", "Workers cannot fail", "It makes posts smaller"]
    answer: 1
    explanation: The requirements allow a short delay before a post appears in feeds, so the slow part moves off the request path. Workers must be idempotent because a job can run twice.
assignment: >
  Write a one-page design for a feed that is ranked (most relevant first) instead of newest first. Keep the
  same structure: requirements, an estimate script, the API (how does a cursor work when order is not by
  time?), the data model, an ASCII diagram, and two trade-offs with your choice.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Requirements, API and data

Users post, follow accounts and read a home feed, newest first. Feed loads must be fast; a post may take a few
seconds to show up in other feeds. The API is `POST /posts` and `GET /feed` with cursor pagination. The data is
a posts table, a follows table and, per user, a cached list of recent post ids that can always be rebuilt
from the other two. Reads dominate: the model assumes 200 million feed loads a day against 2 million posts.

## Push, pull or both

Push copies each new post id into every follower's timeline, so reading is one lookup but writing grows with
follower count. Pull stores each post once and, on every feed load, reads the recent posts of every followee,
so reading grows with how many accounts a user follows. The cost model shows push is ruined by a few
celebrities and pull by every read. The hybrid pushes ordinary posts and pulls the few celebrity accounts.

## Bottlenecks and trade-offs

Fan-out runs on queue workers, so a burst of posts becomes a backlog rather than slow requests; the price is
a few seconds of delay. Timelines are capped (for example at a few hundred ids) because few people scroll
further. Inactive users can be skipped by fan-out and rebuilt by pull when they return. The celebrity
threshold is a tuning knob, not a fixed rule.
