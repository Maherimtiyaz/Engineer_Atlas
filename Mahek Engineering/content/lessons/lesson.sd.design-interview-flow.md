---
id: lesson.sd.design-interview-flow
title: The design flow, from requirements to trade-offs
type: text
track: system-design
topics: [Requirements gathering, Capacity estimation]
est_min: 50
objectives:
  - Follow a repeatable order for any design question - requirements, estimates, API, data model, high-level design, deep dives, trade-offs.
  - Size an identifier from the estimates, such as how many characters a short code needs.
  - Name a trade-off in your own design and say what you would do about it.
prerequisites: [lesson.sd.capacity-estimation, lesson.backend.fastapi.rest-and-errors]
real_world: >
  The same order works in a design interview and in a real design review: agree on the problem, size it,
  fix the interface, then draw the system and argue about its weak points. Skipping straight to boxes and
  arrows is the most common reason a design misses what was actually needed.
visual: |
  1 Requirements ─► 2 Estimates ─► 3 API ─► 4 Data model ─► 5 High-level design ─► 6 Deep dives ─► 7 Trade-offs
   (5 min)          (5 min)        (5 min)    (5 min)          (10 min)                (15 min)          (ongoing)

  High-level design for a URL shortener:

     client ──► load balancer ──► app servers ──► key-value store   (code -> long URL)
                                       │
                                       └──► id counter              (unique, never reused)
     redirect path: GET /{code} ──► lookup ──► 301 Location: long URL
visual_alt: >
  Seven steps in order: requirements, estimates, API, data model, high-level design, deep dives and trade-offs,
  with a rough time for each in a 45-minute session. Below, the URL shortener design: a client calls a load
  balancer, which forwards to app servers. The app servers read and write a key-value store that maps codes to
  long URLs, and get new numbers from an id counter. A redirect looks up the code and answers 301 with the long
  URL.
visual_caption: The order matters more than the drawing - each step uses the answers of the steps before it.
references:
  - {resource: yt-gauravsen-system-design, role: primary, note: "Watch one full case-study video and write down where each of the seven steps happens."}
  - {resource: yt-chai-system-design, role: supplementary, note: "The same ideas explained in Hindi."}
walkthrough: |
  # The design flow, run end to end on a small problem: a URL shortener.
  import math
  import string

  # 1. Requirements (agreed with the interviewer before any boxes are drawn)
  FUNCTIONAL = ["shorten a long URL to a short code", "redirect a short code to its long URL"]
  NON_FUNCTIONAL = {"redirect p99 ms": 100, "availability": 0.999, "codes never reused": True}
  OUT_OF_SCOPE = ["custom aliases", "analytics", "user accounts"]

  # 2. Estimates (assumptions stated, numbers computed)
  NEW_URLS_PER_MONTH = 100_000_000          # assumption
  READS_PER_WRITE = 100                     # assumption: read-heavy
  BYTES_PER_ROW = 500                       # assumption: URL, code, timestamps
  SECONDS_PER_MONTH = 30 * 24 * 3600
  write_qps = NEW_URLS_PER_MONTH / SECONDS_PER_MONTH
  read_qps = write_qps * READS_PER_WRITE
  storage_10y = NEW_URLS_PER_MONTH * 12 * 10 * BYTES_PER_ROW
  print(f"writes {write_qps:.0f}/s, reads {read_qps:,.0f}/s, 10-year storage {storage_10y / 1e12:.1f} TB")

  # 3. How long must the code be? Base62 (a-z, A-Z, 0-9) codes of length k give 62**k codes.
  ALPHABET = string.digits + string.ascii_lowercase + string.ascii_uppercase
  for k in (6, 7):
      years = 62 ** k / (NEW_URLS_PER_MONTH * 12)
      print(f"length {k}: {62 ** k:,} codes, lasts {years:,.0f} years")


  # 4. API and 5. core logic. A counter gives unique codes with no collision checks.
  def to_base62(n: int) -> str:
      if n == 0:
          return ALPHABET[0]
      digits = []
      while n:
          n, r = divmod(n, 62)
          digits.append(ALPHABET[r])
      return "".join(reversed(digits))


  class Shortener:
      """POST /urls -> code ; GET /{code} -> 301 to long URL. A dict stands in for a key-value store."""

      def __init__(self, start: int = 0):
          self.next_id = start            # in production: a counter or id service, never reset
          self.by_code: dict[str, str] = {}

      def shorten(self, long_url: str) -> str:
          if not long_url.startswith(("http://", "https://")):
              raise ValueError("not a URL")
          code = to_base62(self.next_id)
          self.next_id += 1
          self.by_code[code] = long_url
          return code

      def resolve(self, code: str) -> str | None:
          return self.by_code.get(code)


  s = Shortener(start=62 ** 6)            # start at a 7-character code so all codes look alike
  c1 = s.shorten("https://example.com/a/very/long/path?with=query")
  c2 = s.shorten("https://example.com/another")
  print("codes:", c1, c2)
  print("resolve:", s.resolve(c1), "| unknown:", s.resolve("zzzzzzz"))

  # 6. A deep dive is a trade-off you can name: sequential codes are guessable.
  print("next code is predictable:", to_base62(62 ** 6 + 2))

  assert math.isclose(read_qps, 3858.0247, rel_tol=1e-6)
  assert len(c1) == len(c2) == 7 and c1 != c2
  assert s.resolve(c2) == "https://example.com/another"
  assert s.resolve("zzzzzzz") is None
  assert 62 ** 7 / (NEW_URLS_PER_MONTH * 12) > 1000      # 7 characters is plenty
  print("all checks passed")

  # Output:
  # writes 39/s, reads 3,858/s, 10-year storage 6.0 TB
  # length 6: 56,800,235,584 codes, lasts 47 years
  # length 7: 3,521,614,606,208 codes, lasts 2,935 years
  # codes: 1000000 1000001
  # resolve: https://example.com/a/very/long/path?with=query | unknown: None
  # next code is predictable: 1000002
  # all checks passed
guided_exercise: >
  Run the script. Then add a `shorten` rule that the same long URL always returns the same code: keep a second
  dict from long URL to code and check it first. Add an assert for it. Write one sentence on the cost of this
  rule at 100 million new URLs a month (hint - the second map is as large as the first).
independent_exercise: >
  Apply the seven steps to a paste-sharing service (users save a block of text and get a link; pastes expire
  after 30 days). Write the requirement lists, an estimate in Python with named assumptions, two API
  endpoints, the data model, an ASCII high-level diagram and two trade-offs with what you would choose.
quiz:
  - id: q.sdreq.9
    stem: What should come first when you are given "Design a URL shortener"?
    options: ["Draw the database schema", "Agree on requirements and scope", "Pick a programming language", "Choose a cloud provider"]
    answer: 1
    explanation: Every later step depends on what the system must do and how well. Ask before you draw.
  - id: q.sdreq.10
    stem: Codes use 62 characters (a-z, A-Z, 0-9). How many distinct 7-character codes exist?
    options: ["62 x 7 = 434", "7^62", "62^7, about 3.5 trillion", "2^62"]
    answer: 2
    explanation: Each of the 7 positions can hold any of 62 characters, so 62 multiplied by itself 7 times.
  - id: q.sdreq.11
    stem: Why does the shortener hand out codes from a counter instead of hashing the long URL?
    options: ["Counters are always faster than hashes", "Each number is used once, so two URLs can never collide and no collision check is needed", "Hashes cannot be encoded in base62", "Counters hide how many URLs exist"]
    answer: 1
    explanation: Hashing a URL into 7 characters can collide and needs a check-and-retry. A counter is unique by construction; its cost is that codes are guessable.
  - id: q.sdreq.12
    stem: What makes a good deep-dive point in a design discussion?
    options: ["Listing every technology you know", "A named weakness of your design, why it matters for the requirements, and what you would do about it", "Adding more boxes to the diagram", "Repeating the requirements"]
    answer: 1
    explanation: Deep dives show judgement. Pick the part most likely to break the requirements and discuss options.
assignment: >
  Record yourself (or write it out) doing the seven steps for the link-saving service in 45 minutes, using
  your requirement note and estimate script from the earlier lessons. List what you would change after
  watching or reading it back.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Seven steps, in order

Requirements, estimates, API, data model, high-level design, deep dives, trade-offs. The first two decide the
scale and the qualities. The API fixes what the system promises to its clients. The data model follows from
the API's reads and writes. Only then draw the boxes: clients, load balancer, app servers, storage, and any
cache or queue the numbers call for.

## Let the numbers choose

Estimates answer concrete questions in the design. In the walkthrough they decide that 7 characters are
enough for short codes, that reads outnumber writes 100 to 1 (so a cache in front of the store is worth
discussing), and that 10 years of rows fit in a few terabytes. If a number does not change a decision, you do
not need more precision for it.

## Deep dives and trade-offs

A deep dive takes one weak point and works through it: guessable codes, a hot key, a single counter that
everything depends on, what happens when a part fails. State the options, choose one, and say what you give
up. A design with named trade-offs is stronger than one that claims to have none.
