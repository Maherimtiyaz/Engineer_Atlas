---
id: lesson.sd.caching-strategies
title: Caching strategies and invalidation
type: text
track: system-design
topics: [Caching]
est_min: 50
objectives:
  - Explain where a cache sits in a read path and use the cache-aside pattern to fill it.
  - Build an LRU cache with a time-to-live (TTL) in Python and explain what each limit protects against.
  - Choose an invalidation approach (delete on write, TTL, or both) and say how stale a reader can get with each.
  - Measure a cache by its hit ratio and estimate how many database reads it removes.
prerequisites: [lesson.backend.data.sql-from-python]
real_world: >
  Most read-heavy services (profiles, product pages, feeds, settings) read the same small set of rows again
  and again. A cache in memory or in Redis answers those reads in well under a millisecond and keeps load off
  the database, which is usually the hardest part of the system to scale. The price is staleness: a cache is a
  copy, and every copy can be out of date. Most cache bugs are invalidation bugs.
visual: |
  read path (cache-aside)                          write path
  ───────────────────────                          ──────────
  GET /users/1                                     PUT /users/1
     │                                                │
     ▼                                                ▼
  ┌────────┐  1. get "user:1"   ┌───────────┐      1. UPDATE users ...  ──► database
  │  app   │ ─────────────────► │   cache   │      2. DELETE "user:1"   ──► cache
  │ server │ ◄───── hit ─────── │ LRU + TTL │
  └────────┘                    └───────────┘      next read misses and refills
     │ miss                                        with the new value
     ▼
  2. SELECT ... ──► database
  3. SET "user:1" (expires in 30 s) ──► cache
visual_alt: >
  On a read the app server first asks the cache for the key. On a hit it returns the cached value. On a miss
  it reads the database and then stores the value in the cache with a 30 second expiry. On a write the app
  updates the database first and then deletes the cache key, so the next read misses and refills the cache
  with the new value.
visual_caption: Cache-aside keeps the database as the source of truth; the cache is a disposable copy.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch the videos on caching in this playlist."}
  - {resource: yt-chai-system-design, role: alternative, note: "The same ideas explained in Hindi; pick the caching videos."}
  - {resource: redis-learn, role: further, note: "Redis is the most common shared cache; read how keys and expiry work."}
walkthrough: |
  import random
  from collections import OrderedDict


  class FakeClock:
      """A clock we move by hand, so TTL behaviour is exact and repeatable."""
      def __init__(self):
          self.now = 0.0

      def __call__(self):
          return self.now


  class LRUTTLCache:
      """Holds at most `capacity` entries; each entry expires `ttl` seconds after it was written."""
      def __init__(self, capacity, ttl, clock):
          self.capacity, self.ttl, self.clock = capacity, ttl, clock
          self._data = OrderedDict()          # key -> (value, expires_at), least recently used first
          self.hits = self.misses = 0

      def get(self, key):
          item = self._data.get(key)
          if item is None or item[1] <= self.clock():
              self._data.pop(key, None)       # an expired entry is removed when it is next read
              self.misses += 1
              return None
          self._data.move_to_end(key)         # mark as most recently used
          self.hits += 1
          return item[0]

      def set(self, key, value):
          self._data[key] = (value, self.clock() + self.ttl)
          self._data.move_to_end(key)
          if len(self._data) > self.capacity:
              self._data.popitem(last=False)  # evict the least recently used entry

      def delete(self, key):
          self._data.pop(key, None)


  class FakeDB:
      def __init__(self, rows):
          self.rows, self.reads = dict(rows), 0

      def read(self, key):
          self.reads += 1
          return self.rows[key]


  def get_user(cache, db, key):
      """Cache-aside: try the cache, on a miss read the database and fill the cache."""
      value = cache.get(key)
      if value is None:
          value = db.read(key)
          cache.set(key, value)
      return value


  def update_user(cache, db, key, value, invalidate=True):
      db.rows[key] = value                    # 1. write the source of truth
      if invalidate:
          cache.delete(key)                   # 2. drop the cached copy; the next read refills it


  clock = FakeClock()

  # 1) LRU eviction
  c = LRUTTLCache(capacity=2, ttl=60, clock=clock)
  c.set("a", 1); c.set("b", 2)
  c.get("a")                                  # "a" is now more recent than "b"
  c.set("c", 3)                               # over capacity: evicts "b"
  assert c.get("b") is None and c.get("a") == 1 and c.get("c") == 3
  print("after LRU eviction:", list(c._data))

  # 2) TTL expiry and invalidation
  db = FakeDB({"user:1": "plan=free"})
  cache = LRUTTLCache(capacity=100, ttl=30, clock=clock)
  get_user(cache, db, "user:1"); get_user(cache, db, "user:1")
  print("db reads after 2 gets:", db.reads)
  update_user(cache, db, "user:1", "plan=pro", invalidate=False)
  stale = get_user(cache, db, "user:1")
  clock.now += 31                             # the TTL bounds how long a stale value can live
  fresh = get_user(cache, db, "user:1")
  print("no invalidation:", stale, "-> after TTL:", fresh)
  assert (stale, fresh) == ("plan=free", "plan=pro")
  update_user(cache, db, "user:1", "plan=team")       # invalidate on write
  assert get_user(cache, db, "user:1") == "plan=team"
  print("with invalidation:", get_user(cache, db, "user:1"))

  # 3) Hit ratio on a skewed workload: 80% of reads go to 10 hot users out of 1000
  rng = random.Random(42)
  db = FakeDB({f"user:{i}": f"profile {i}" for i in range(1000)})
  for capacity in (10, 50, 200):
      cache = LRUTTLCache(capacity=capacity, ttl=300, clock=clock)
      db.reads = 0
      for _ in range(10_000):
          i = rng.randrange(10) if rng.random() < 0.8 else rng.randrange(1000)
          get_user(cache, db, f"user:{i}")
      ratio = cache.hits / (cache.hits + cache.misses)
      print(f"capacity {capacity:>3}: hit ratio {ratio:.1%}, db reads {db.reads}")
      assert db.reads == cache.misses

  # Output:
  # after LRU eviction: ['a', 'c']
  # db reads after 2 gets: 1
  # no invalidation: plan=free -> after TTL: plan=pro
  # with invalidation: plan=team
  # capacity  10: hit ratio 57.4%, db reads 4262
  # capacity  50: hit ratio 81.3%, db reads 1874
  # capacity 200: hit ratio 83.8%, db reads 1623
guided_exercise: >
  Run the program. Then change the TTL in part 2 from 30 to 300 and keep `invalidate=False`: the stale plan
  is now served for five minutes instead of thirty seconds. Put `invalidate=True` back and confirm the next
  read sees the new value at once. In part 3, change the workload so 95% of reads go to the 10 hot users and
  run again; note how much the capacity 10 hit ratio improves, because the hot set now fits.
independent_exercise: >
  Add versioned values: write a function `get_user_versioned(cache, db, key)` where the database stores
  `(version, value)` and every update increases the version. Cache the pair, and on update write the new pair
  into the cache only if its version is higher than the cached one (write-through with a version check).
  Write asserts for two updates that arrive out of order: the older one must not overwrite the newer one.
quiz:
  - id: q.sdscale.1
    stem: In cache-aside, what happens on a cache miss?
    options: ["The request fails and the client retries", "The app reads the database, returns the value and stores it in the cache", "The cache reads the database by itself", "The app writes an empty value to the cache"]
    answer: 1
    explanation: In cache-aside the application owns the logic. The cache only stores what the app puts in it.
  - id: q.sdscale.2
    stem: An LRU cache with capacity 2 holds a and b. The app reads a, then sets c. Which key is evicted?
    options: ["a", "b", "c", "None; the cache grows to 3"]
    answer: 1
    explanation: Reading a made it the most recently used, so b is the least recently used and is evicted.
  - id: q.sdscale.3
    stem: A profile is updated in the database, but the code forgets to delete the cache key. The entry has a TTL of 60 seconds. How long can readers see the old profile?
    options: ["Never; the cache notices the database change", "Up to about 60 seconds, until the entry expires", "Forever", "Until the server restarts, whatever the TTL"]
    answer: 1
    explanation: The TTL is a safety net. It bounds staleness when an invalidation is missed.
  - id: q.sdscale.4
    stem: A cache has a 90% hit ratio on 2,000 reads per second. Roughly how many reads per second still reach the database?
    options: ["0", "200", "1,800", "2,000"]
    answer: 1
    explanation: Only misses reach the database; 10% of 2,000 is 200.
assignment: >
  Add a cache to the read endpoint of your bookmarks API: cache-aside with the `LRUTTLCache` from this lesson
  (or Redis with an expiry), delete the key in every endpoint that changes a bookmark, and add a test that
  updates a bookmark and reads it back immediately to prove the reader never sees the old title.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Where a cache helps

A cache is a fast copy of data whose real home is somewhere slower, usually a database. It helps when the
same data is read many times between changes and a slightly old answer is acceptable for a short time. It
does not help with data that is written as often as it is read, or with reads that are all different. The
number to watch is the hit ratio: the share of reads answered by the cache. Every miss still costs a
database read, so the database must still be able to survive the misses, and a cold cache after a restart.

## Filling and limiting the cache

Cache-aside is the common pattern: read the cache, on a miss read the database and store the value. Two
limits keep the cache healthy. A capacity limit with LRU eviction keeps memory bounded and keeps the
popular keys. A TTL makes every entry expire, so even a value that nobody invalidated cannot stay wrong for
longer than the TTL. Other patterns exist: write-through writes the cache and the database together, and
write-back writes the cache first and the database later, which is faster but can lose data on a crash.

## Invalidation

When the data changes, update the database first and then delete the cache key, so the next read refills
it. Deleting is safer than writing the new value into the cache, because two concurrent writers can store
their values in the wrong order. Keep a TTL as well: invalidations get missed (a bug, a crash between the
two steps, a manual database fix). One more trap: when a hot key expires, many requests miss at once and all
hit the database. Short random extra time on each TTL, or letting only one request refill a key, avoids
that stampede.
