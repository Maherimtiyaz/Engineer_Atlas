---
id: lesson.devops.release-strategies-rollback
title: "Release strategies and rollback: blue-green, canary, feature flags and safe migrations"
type: text
track: devops
topics: [Deployment, CI/CD]
est_min: 65
objectives:
  - Compare rolling, blue-green and canary releases by cost, speed of rollback and how many users a bad version can reach.
  - Write a canary analysis that compares the new version with the old one on the same traffic, and explain the trade-off behind its minimum sample size.
  - Roll out a feature with a percentage flag that keeps users in the same group as the percentage grows, and turn it off without a deploy.
  - Change a database schema with expand, migrate and contract so that the old and new app versions both work during the rollout, and set a lock timeout on every migration.
prerequisites: [lesson.devops.kubernetes-fundamentals, lesson.devops.actions-release-workflow, lesson.devops.slos-alerts-oncall]
real_world: >
  Most outages start with a change. Teams that deploy many times a day do it safely by limiting how many
  users a bad version can reach and by making the way back fast and boring. The part people get wrong most
  often is the database - an app can be rolled back in seconds, but a dropped or renamed column cannot, and
  during every rolling deploy the old and new versions run side by side against the same tables.
visual: |
  blue-green       router ──► blue (v1, live)         switch: one pointer change
                          └─► green (v2, idle)       rollback: switch back; costs 2x capacity

  canary           5% ──► 25% ──► 50% ──► 100%       at each step: canary errors vs stable errors
                         │ worse by > 2 points and enough requests?  ──► ROLLBACK to 0%

  feature flag     deployed for all, ON for bucket(flag:user) < percent;  kill switch = enabled false

  expand/contract  v1 only ─ add nullable column ─ v1+v2 run together ─ backfill ─ v3 only ─ drop old column
                   (each step is its own deploy; the app can roll back one step at any time)
visual_alt: >
  Blue-green keeps two environments; a router points at one, so switching and switching back are single
  changes, at the cost of double capacity. A canary moves 5, 25, 50 and then 100 percent of traffic,
  comparing its error rate with the stable version at each step and returning to zero percent if it is worse
  by more than two percentage points on enough requests. A feature flag is deployed to everyone but turned on
  only for users whose hash bucket is below the percentage, and it has a kill switch. Expand and contract
  changes the database in steps: add a nullable column, run old and new app versions together, backfill,
  move to the newest version, then drop the old column.
visual_caption: Every strategy limits the blast radius of a bad change; the database needs its own, slower, steps.
references:
  - {resource: k8s-basics, role: primary, note: Read the module on updating an app to see a rolling update and a rollback in a real cluster.}
  - {resource: postgresql-tutorial, role: secondary, note: "Review tables, ALTER TABLE and transactions; then look up ALTER TABLE in the reference for which changes rewrite the table."}
  - {resource: yt-chai-system-design, role: optional, note: Hindi system design series; optional background on load balancing.}
walkthrough: |
  # Part 1: three ways to move traffic to a new version, simulated so the result is repeatable.
  # The "versions" are functions that fail with a fixed probability. Lines starting with $ are typed.
  # file: rollout.py
  """Blue-green, canary analysis with automatic rollback, and percentage feature flags, in plain Python.

  The two "versions" are functions that fail with a fixed probability, so the run is repeatable.
  """
  import hashlib
  import random

  rng = random.Random(7)


  def make_version(error_rate: float):
      return lambda: rng.random() >= error_rate      # True means the request succeeded


  def bucket(key: str) -> int:
      """A stable number 0-99 for a key: the same key always lands in the same bucket."""
      return int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "big") % 100


  def canary(stable, candidate, steps=(5, 25, 50), per_step=2000,
             max_extra_errors=0.02, min_requests=100) -> str:
      for weight in steps:
          counts = {"stable": [0, 0], "canary": [0, 0]}          # [requests, errors]
          for i in range(per_step):
              side = "canary" if bucket(f"req-{weight}-{i}") < weight else "stable"
              ok = (candidate if side == "canary" else stable)()
              counts[side][0] += 1
              counts[side][1] += not ok
          rate = {k: (e / n if n else 0.0) for k, (n, e) in counts.items()}
          print(f"  {weight:3}% canary: {counts['canary'][0]:4} requests, "
                f"error rate canary {rate['canary']:.1%} vs stable {rate['stable']:.1%}")
          if counts["canary"][0] >= min_requests and rate["canary"] > rate["stable"] + max_extra_errors:
              return f"ROLLBACK at {weight}%: traffic back to stable"
      return "PROMOTED: send 100% to the canary; it is the new stable"


  # Blue-green: two full copies of production; the router points at one of them.
  envs = {"blue": make_version(0.01), "green": make_version(0.08)}   # blue is live; green has the new release
  live = "green"                                                       # the switch is one pointer change
  errors = sum(not envs[live]() for _ in range(1000))
  print(f"blue-green: {errors / 10:.1f}% errors on green after the switch")
  if errors / 1000 > 0.02:
      live = "blue"                                                    # rollback: blue is still running and warm
  print("blue-green: live is now", live)

  stable = make_version(0.01)
  print("canary, good release (1% errors):")
  print(" ", canary(stable, make_version(0.01)))
  print("canary, bad release (8% errors):")
  print(" ", canary(stable, make_version(0.08)))

  # Feature flags: the code ships dark, and a flag decides who sees it.
  flags = {"new-checkout": {"enabled": True, "percent": 10}}


  def is_on(flag: str, user_id: str) -> bool:
      f = flags.get(flag)
      return bool(f and f["enabled"] and bucket(f"{flag}:{user_id}") < f["percent"])


  users = [f"user-{n}" for n in range(10_000)]
  at_10 = {u for u in users if is_on("new-checkout", u)}
  flags["new-checkout"]["percent"] = 30
  at_30 = {u for u in users if is_on("new-checkout", u)}
  print(f"flag at 10%: {len(at_10)} users; at 30%: {len(at_30)} users; "
        f"everyone from the 10% still in: {at_10 <= at_30}")
  flags["new-checkout"]["enabled"] = False                    # kill switch: no deploy needed
  print("after the kill switch:", sum(is_on("new-checkout", u) for u in users), "users")
  $ python rollout.py
  blue-green: 9.2% errors on green after the switch
  blue-green: live is now blue
  canary, good release (1% errors):
      5% canary:   81 requests, error rate canary 1.2% vs stable 1.1%
     25% canary:  496 requests, error rate canary 0.6% vs stable 1.0%
     50% canary: 1015 requests, error rate canary 0.9% vs stable 0.8%
    PROMOTED: send 100% to the canary; it is the new stable
  canary, bad release (8% errors):
      5% canary:   81 requests, error rate canary 9.9% vs stable 1.4%
     25% canary:  496 requests, error rate canary 9.1% vs stable 1.2%
    ROLLBACK at 25%: traffic back to stable
  flag at 10%: 1009 users; at 30%: 2989 users; everyone from the 10% still in: True
  after the kill switch: 0 users

  # The bad release was not judged at 5%: 81 canary requests is below min_requests=100, so it waited for
  # more evidence. That is a deliberate trade-off, explored in the guided exercise.

  # Part 2: a schema change during a rolling deploy, against a real PostgreSQL 16.
  # Create the database first (as a superuser):  CREATE DATABASE release_lesson OWNER lab;
  # file: expand_contract.py
  """Rename users.fullname to users.display_name without downtime: expand, migrate, contract.

  During a rolling or canary deploy, the old and the new version of the app run at the same time
  against the same database, so every schema change must work with both.
  """
  import psycopg

  DSN = "postgresql://lab:lab@localhost:5432/release_lesson"


  # The three app versions. Each one is what a release would ship.
  def v1_create(conn, name):            # before: knows only fullname
      conn.execute("INSERT INTO users (fullname) VALUES (%s)", (name,))


  def v1_read(conn):
      return [r[0] for r in conn.execute("SELECT fullname FROM users ORDER BY id")]


  def v2_create(conn, name):            # during: writes both columns, reads the new one first
      conn.execute("INSERT INTO users (fullname, display_name) VALUES (%s, %s)", (name, name))


  def v2_read(conn):
      return [r[0] for r in conn.execute("SELECT coalesce(display_name, fullname) FROM users ORDER BY id")]


  def v3_read(conn):                    # after: knows only display_name
      return [r[0] for r in conn.execute("SELECT display_name FROM users ORDER BY id")]


  def migrate(conn, sql):
      with conn.transaction():
          conn.execute("SET LOCAL lock_timeout = '2s'")   # never queue behind a long query holding traffic
          conn.execute(sql)


  with psycopg.connect(DSN, autocommit=True) as conn:
      conn.execute("DROP TABLE IF EXISTS users")
      conn.execute("CREATE TABLE users (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, fullname text NOT NULL)")
      for name in ["Asha", "Ravi"]:
          v1_create(conn, name)

      # The tempting way: one migration that renames the column. v1 is still running and breaks at once.
      with conn.transaction(force_rollback=True):
          conn.execute("ALTER TABLE users RENAME COLUMN fullname TO display_name")
          try:
              with conn.transaction():
                  v1_read(conn)
          except psycopg.errors.UndefinedColumn as e:
              print("big-bang rename, v1 says:", e.diag.message_primary)

      # A long-running transaction (a report, a stuck worker) holds a lock on the table. Without a
      # lock_timeout the ALTER would wait for it, and every query arriving after the ALTER would wait too.
      with psycopg.connect(DSN) as report:
          report.execute("SELECT count(*) FROM users")          # transaction stays open
          try:
              migrate(conn, "ALTER TABLE users ADD COLUMN display_name text")
          except psycopg.errors.LockNotAvailable:
              print("migration gave up after 2s instead of blocking traffic; retry later")

      # 1. Expand: add the new column, nullable, so old inserts still work. Fast: no table rewrite.
      migrate(conn, "ALTER TABLE users ADD COLUMN display_name text")
      v1_create(conn, "Meera")            # an old pod still running: fine
      v2_create(conn, "Kabir")            # a new pod: fine
      print("expand, v1 reads:", v1_read(conn))
      print("expand, v2 reads:", v2_read(conn))

      # 2. Migrate: backfill old rows in small batches, so no single statement locks many rows for long.
      while True:
          n = conn.execute("""UPDATE users SET display_name = fullname
                              WHERE id IN (SELECT id FROM users WHERE display_name IS NULL LIMIT 2)""").rowcount
          print("backfilled", n, "rows")
          if n == 0:
              break

      # 3. Contract, only after no v1 pod is left: enforce, then drop the old column.
      migrate(conn, "ALTER TABLE users ALTER COLUMN display_name SET NOT NULL")
      migrate(conn, "ALTER TABLE users DROP COLUMN fullname")
      print("contract, v3 reads:", v3_read(conn))
      try:
          v1_read(conn)
      except psycopg.errors.UndefinedColumn:
          print("contract, v1 now fails: roll back the app only to v2 or later from here on")
  $ pip install "psycopg[binary]"
  $ python expand_contract.py
  big-bang rename, v1 says: column "fullname" does not exist
  migration gave up after 2s instead of blocking traffic; retry later
  expand, v1 reads: ['Asha', 'Ravi', 'Meera', 'Kabir']
  expand, v2 reads: ['Asha', 'Ravi', 'Meera', 'Kabir']
  backfilled 2 rows
  backfilled 1 rows
  backfilled 0 rows
  contract, v3 reads: ['Asha', 'Ravi', 'Meera', 'Kabir']
  contract, v1 now fails: roll back the app only to v2 or later from here on
guided_exercise: >
  Measure the canary trade-off. Import rollout.py from another script, and for each `min_requests` in 0,
  100 and 300 run `canary(stable, make_version(0.01), min_requests=...)` for seeds 0 to 199 (call
  `rollout.rng.seed(seed)` before each run), counting how often a good release is rolled back; then do the
  same with `make_version(0.08)` and count how often the bad one is caught already at 5%. In the run that
  checked this lesson, min_requests=0 rolled back the good release in 9 of 200 runs and caught the bad one at
  5% in 194; with 100 or 300 there were no false rollbacks but the bad release was never caught at 5%.
  Explain which setting you would choose for a payment service and for an internal dashboard.
independent_exercise: >
  Extend expand_contract.py so v1 and v2 can run together without the "v1 inserted after the backfill"
  problem - add a trigger (BEFORE INSERT OR UPDATE) that copies `fullname` into `display_name` when the
  latter is null, show that a v1 insert made after the backfill still ends up with a display name, and
  drop the trigger in the contract step. Then replace `SET NOT NULL` with a `CHECK (display_name IS NOT NULL)
  NOT VALID` constraint followed by `VALIDATE CONSTRAINT`, and explain from the PostgreSQL documentation why
  this takes a weaker lock on a large table.
quiz:
  - id: q.devadv.5
    stem: A team wants to switch all traffic to a new version at once and be able to go back within seconds, and can afford to run two full copies of production for an hour. Which strategy fits?
    options: ["A canary that starts at 1%", "Blue-green", "A rolling update with maxUnavailable 0", "A feature flag at 100%"]
    answer: 1
    explanation: Blue-green switches traffic in one step and keeps the old environment warm, so rollback is the same single step. The price is double capacity while both exist.
  - id: q.devadv.6
    stem: In a canary step, 40 requests reached the canary and 2 failed (5%), against 1% on stable. The rule says roll back above stable + 2 points, with min_requests 100. What should happen, and why?
    options: ["Keep the canary at this step and collect more requests, because 40 is too few to tell a real regression from chance", "Roll back at once, because 5% is above 3%", "Promote to 100%, because 2 errors is a small number", "Restart the canary pods"]
    answer: 0
    explanation: With small samples a good version often looks bad by chance. The minimum sample trades a slower reaction for fewer false rollbacks.
  - id: q.devadv.7
    stem: A flag is at 10% and is raised to 30%. Why does the code hash `flag:user_id` instead of choosing users at random on each request?
    options: ["Hashing is faster than random", "Random choice is not allowed in Python", "So each user stays in the same group on every request, and everyone in the first 10% stays in at 30%", "So the flag works without a database"]
    answer: 2
    explanation: A stable bucket keeps one user's experience consistent and makes the rollout grow monotonically.
  - id: q.devadv.8
    stem: You must rename the column `users.fullname` to `display_name` in a service that deploys with a rolling update. Which plan is safe?
    options: ["One migration with ALTER TABLE RENAME COLUMN, then deploy the new code", "Deploy code that reads display_name, then rename the column", "Drop fullname and add display_name in one transaction", "Add display_name; deploy code that writes both and reads the new one first; backfill in batches; once no old version runs, make it NOT NULL and drop fullname"]
    answer: 3
    explanation: Expand and contract keeps every schema state compatible with the app versions that may be running at that moment.
assignment: >
  Write a short release runbook for your bookmarks API - which strategy you use and why, the exact metric and
  threshold that triggers a rollback, the command that rolls back, and one schema change (for example adding
  a required `owner_id` column) written as expand, migrate and contract steps, each with the app version that
  must be running before it starts. Include the lock_timeout you set and what the migration does when it fires.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Limit the blast radius

A rolling update replaces pods a few at a time; it is cheap, but both versions serve users during the
rollout and rolling back is another rolling update. Blue-green runs a full second environment and switches
traffic in one step; rollback is instant, but you pay for double capacity and everything both environments
share, above all the database, must work with both versions. A canary sends a small share of real traffic to
the new version and compares it with the old one on the same traffic at the same time, which removes most of
the noise of comparing with yesterday. Tools such as Argo Rollouts and Flagger automate the steps and the
analysis; the decision rule is the same as the walkthrough's.

## Feature flags separate deploy from release

With a flag, new code ships turned off and is switched on for a percentage of users, an internal group or
one customer. Turning it off is a configuration change, which is faster and safer than a rollback. Flags have
costs: every flag doubles the paths through the code, old flags must be removed, and the flag service itself
must fail safe (use the last known values or the default) if it is unreachable.

## The database moves slowly

Rolling the app back is easy; rolling the schema back usually is not. So never make a change that the
running version cannot handle. Expand first (add, never rename or drop), run both versions, backfill in
small batches, and contract only once no old version is left, which also limits how far back you can roll
the app. Every migration gets a `lock_timeout`: an `ALTER TABLE` waiting for a lock blocks every query that
arrives after it, so a migration stuck behind a long report can take the whole service down. Failing fast and
retrying later is the safe behaviour shown in the walkthrough.
