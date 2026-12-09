---
id: lesson.ai.advanced.hybrid-retrieval-and-reranking
title: Advanced RAG - hybrid search, reranking and a retrieval eval
type: text
track: ai-engineering
topics: [Advanced RAG, RAG, AI evaluations]
est_min: 65
objectives:
  - Implement BM25 keyword search and fuse it with vector search using reciprocal rank fusion (RRF).
  - Place a reranker and a query rewriter in the pipeline and explain what each costs in latency and money.
  - Measure every change with recall@k and MRR on a fixed eval set, and drop a technique that does not move the numbers.
  - Choose a chunk size from measured recall and context size instead of habit.
prerequisites: [lesson.ai.rag.grounded-answers, lesson.ai.evals.eval-sets-and-graders]
real_world: >
  Production RAG systems rarely fail because the model is weak. They fail because the right passage never
  reached the prompt: the user typed an error code that embeddings blur away, used a word the documents never
  use, or the answer was split across two chunks. Teams that ship good RAG treat retrieval as its own system
  with its own eval set, and they add hybrid search, reranking or query rewriting only when a number says so,
  because each one adds latency, cost and a new way to break.
visual: |
  question ──► rewrite? ──► ┌─ BM25 (exact words, codes) ─── top 20 ─┐
                            │                                       ├─► RRF fuse ─► rerank top 20 ─► top k ─► prompt
                            └─ vectors (meaning, word forms) top 20 ┘
                                                                       │
  eval set: (question, evidence phrases) ──────────────────────────────┘
            recall@k = share of evidence found in top k
            MRR      = mean of 1 / rank of the first useful chunk
visual_alt: >
  A question is optionally rewritten, then sent to two retrievers in parallel: BM25 keyword search and vector
  search, each returning its top 20. Reciprocal rank fusion merges the two lists, a reranker reorders the
  fused top 20, and the top k chunks go into the prompt. A fixed eval set of questions with evidence phrases
  scores the result with recall at k and mean reciprocal rank.
visual_caption: Two cheap retrievers, one fusion, one optional expensive reorder - and a number at the end that decides what stays.
references:
  - {resource: yt-campusx-rag, role: primary, note: "Hindi playlist on RAG in practice; its later videos cover improving retrieval, which this lesson measures."}
  - {resource: langchain-docs, role: secondary, note: "Its retriever pages show ensemble (hybrid) retrievers and rerankers behind a library interface; compare them with the plain Python here."}
  - {resource: hf-llm-course, role: deep, note: "Background on how embedding and cross-encoder style models read text, for when you replace the stand-ins with real models."}
walkthrough: |
  # retrieval_lab.py    standard library only: python retrieval_lab.py
  import math
  import re
  import zlib
  from collections import Counter

  DOCS = {
      "pool.md": "Database connections come from a pool of 20 per web worker. When every connection "
                 "is busy for 5 seconds the driver raises ERR_POOL_TIMEOUT and the request fails with "
                 "a 503. Raise the pool size only after checking for slow queries holding connections.",
      "deploys.md": "Deploys roll out one region at a time. A deploy pauses automatically if the error "
                    "rate goes above 2 percent for three minutes. To undo a bad release, run the rollback "
                    "job with the previous image tag; it takes about four minutes per region.",
      "certs.md": "TLS certificates are issued by the internal certificate authority and are valid for "
                  "90 days. Rotation is automatic, but a certificate that fails to renew pages the "
                  "on-call engineer 14 days before expiry. Manual renewal uses the renew-cert job.",
      "cache.md": "Product pages are cached in Redis for 10 minutes. Editing a product publishes an "
                  "invalidation event so that every web worker drops its copy straight away. A cache "
                  "stampede after a flush is limited by a per-key lock.",
      "oncall.md": "The on-call engineer acknowledges a page within 15 minutes. Severity one incidents "
                   "need a status page update every 30 minutes and a written review within five working "
                   "days. Hand over open incidents at the end of each shift.",
      "queues.md": "Background work goes through the jobs queue. A job that fails is retried three times "
                   "with exponential backoff, then moved to the dead letter queue, where it waits for a "
                   "person to replay or delete it. Jobs must be idempotent because a retry can run twice.",
      "flags.md": "Feature flags are read from the config service at start-up and refreshed every 60 "
                  "seconds. A flag that is turned off stops the code path on the next refresh, so "
                  "disabling a flag is faster than a rollback for a broken feature.",
      "backups.md": "PostgreSQL is backed up with a full snapshot every night and continuous WAL "
                    "archiving. Point-in-time recovery can restore to any second in the last 14 days. "
                    "Restores are tested every quarter on a scratch cluster.",
      "auth.md": "Access tokens expire after 15 minutes and refresh tokens after 30 days. A revoked "
                 "refresh token is rejected straight away, but an access token stays valid until it "
                 "expires, which is why the access lifetime is kept short.",
      "limits.md": "The public API allows 100 requests per minute per key. Clients over the limit get "
                   "HTTP 429 with a Retry-After header. Internal services are exempt but have their own "
                   "circuit breakers.",
      "migrations.md": "Schema migrations run before the new release starts. A migration cannot be rolled "
                       "back automatically once it has dropped a column, so destructive changes ship in two "
                       "releases: stop using the column first, drop it in a later release.",
      "threads.md": "Each web worker runs a thread pool of 8 threads for blocking calls. A full thread pool "
                    "queues new work rather than failing, so a slow dependency shows up as latency, not as "
                    "errors. Pool size is set by the WORKER_THREADS variable.",
      "client-certs.md": "Partners call the webhook endpoint with client certificates. A partner certificate "
                         "is pinned by fingerprint, and a partner must send the new certificate a week before "
                         "it rotates theirs or their calls are rejected.",
      "llm.md": "The support assistant limits each answer to 800 output tokens and keeps the last 20 "
                "messages of history. Older messages are summarised. Token use is logged per request "
                "for cost reports.",
      "cdn.md": "Images and scripts are cached by the CDN for one day. Purging the CDN cache takes up to "
                "five minutes to reach every edge location, so file names carry a content hash instead "
                "of relying on purges.",
      "http-clients.md": "Outgoing HTTP calls use a 3 second timeout and retry twice on connection errors "
                         "only. A request that keeps failing opens the circuit breaker for 30 seconds, and "
                         "calls fail fast while it is open.",
      "reviews.md": "Code reviews need one approval, or two for changes to payments or authentication. A "
                    "review should be answered within one working day. Large changes are split so each "
                    "review stays under 400 lines.",
      "postmortems.md": "Every incident review is blameless. It lists the timeline, the impact, what went "
                        "well, and follow-up actions with an owner and a due date. Reviews are shared with "
                        "the whole engineering team.",
  }

  # Each question lists the evidence phrases a good context must contain (one or two facts).
  EVAL_SET = [
      ("what does ERR_POOL_TIMEOUT mean", ["raises ERR_POOL_TIMEOUT"]),
      ("how do I undo a bad release", ["run the rollback job"]),
      ("how long are TLS certs valid", ["valid for 90 days"]),
      ("what happens when a job keeps failing", ["dead letter queue"]),
      ("how far back can we restore the database", ["last 14 days"]),
      ("why are access tokens short lived", ["access lifetime is kept short"]),
      ("what does a client get when rate limited", ["HTTP 429"]),
      ("fastest way to switch off a broken feature", ["faster than a rollback"]),
      ("when must a sev 1 review be written", ["within five working days"]),
      ("how quickly is a stale product page refreshed and how long is it cached",
       ["invalidation event", "for 10 minutes"]),
  ]

  STOP = set("a an the is are be to of in on for and or what how do does i we can when why "
             "with by it its at as after until must get".split())


  def words(text: str) -> list[str]:
      return re.findall(r"[a-z0-9_]+", text.lower())


  def terms(text: str) -> list[str]:
      return [w for w in words(text) if w not in STOP]


  # ========== chunking: fixed word windows with overlap ==========
  def chunk(docs: dict[str, str], size: int, overlap: int) -> list[dict]:
      out = []
      for source, text in docs.items():
          ws = text.split()
          step = max(1, size - overlap)
          for start in range(0, len(ws), step):
              out.append({"id": f"{source}#{start}", "text": " ".join(ws[start:start + size])})
              if start + size >= len(ws):
                  break
      return out


  # ========== keyword search: BM25 ==========
  class BM25:
      def __init__(self, chunks: list[dict], k1: float = 1.2, b: float = 0.75):
          self.chunks, self.k1, self.b = chunks, k1, b
          self.tfs = [Counter(terms(c["text"])) for c in chunks]
          self.lens = [sum(tf.values()) for tf in self.tfs]
          self.avg = sum(self.lens) / len(self.lens)
          df = Counter(t for tf in self.tfs for t in tf)
          n = len(chunks)
          self.idf = {t: math.log(1 + (n - d + 0.5) / (d + 0.5)) for t, d in df.items()}

      def search(self, query: str, k: int) -> list[str]:
          scores = []
          for i, tf in enumerate(self.tfs):
              s = 0.0
              for t in set(terms(query)):
                  if t in tf:
                      f = tf[t]
                      norm = 1 - self.b + self.b * self.lens[i] / self.avg   # long chunks count less
                      s += self.idf[t] * f * (self.k1 + 1) / (f + self.k1 * norm)
              if s > 0:
                  scores.append((s, self.chunks[i]["id"]))
          return [cid for _, cid in sorted(scores, reverse=True)[:k]]


  # ========== vector search: a stand-in embedding (character trigrams, hashed) ==========
  DIMS = 512


  def embed(text: str) -> list[float]:
      """NOT a real embedding model. Trigrams let 'cert' match 'certificate', which BM25 cannot,
      but they know nothing about meaning ('undo' and 'rollback' stay unrelated)."""
      vec = [0.0] * DIMS
      for w in terms(text):
          padded = f" {w} "
          for i in range(len(padded) - 2):
              vec[zlib.crc32(padded[i:i + 3].encode()) % DIMS] += 1.0
      n = math.sqrt(sum(x * x for x in vec)) or 1.0
      return [x / n for x in vec]


  class VectorIndex:
      def __init__(self, chunks: list[dict]):
          self.ids = [c["id"] for c in chunks]
          self.vecs = [embed(c["text"]) for c in chunks]

      def search(self, query: str, k: int) -> list[str]:
          q = embed(query)
          scored = [(sum(a * b for a, b in zip(q, v)), cid) for cid, v in zip(self.ids, self.vecs)]
          return [cid for _, cid in sorted(scored, reverse=True)[:k]]


  # ========== hybrid: reciprocal rank fusion ==========
  def rrf(rankings: list[list[str]], k: int, c: int = 60) -> list[str]:
      """Fuse ranked lists by rank only, so BM25 and cosine scores never need the same scale."""
      score: Counter[str] = Counter()
      for ranking in rankings:
          for rank, cid in enumerate(ranking, start=1):
              score[cid] += 1 / (c + rank)
      return [cid for cid, _ in score.most_common(k)]


  # ========== reranking: a stand-in for a cross-encoder ==========
  def rerank(query: str, candidates: list[str], text: dict[str, str], k: int) -> list[str]:
      """Scores each (query, chunk) pair together. A real reranker is a model; this one counts how
      many query terms (or their first 4 letters) the chunk covers, which is enough to show the idea."""
      q = set(terms(query))

      def cover(cid: str) -> float:
          cw = set(terms(text[cid]))
          prefixes = {w[:4] for w in cw}
          return sum(1.0 if t in cw else 0.5 if t[:4] in prefixes else 0.0 for t in q) / max(len(q), 1)

      order = {cid: i for i, cid in enumerate(candidates)}            # ties keep the fused order
      return sorted(candidates, key=lambda cid: (-cover(cid), order[cid]))[:k]


  # ========== query rewriting: a stand-in for a cheap model call ==========
  REWRITES = {"undo": "rollback", "sev": "severity", "switch off": "disable flag",
              "rate limited": "over the limit", "stale": "invalidation"}


  def rewrite(query: str) -> str:
      """In production a small model rewrites the question into the corpus's vocabulary.
      This deterministic glossary plays that role so the numbers are reproducible."""
      extra = [v for k, v in REWRITES.items() if k in query.lower()]
      return query + (" " + " ".join(extra) if extra else "")


  # ========== the evaluation ==========
  def evaluate(retrieve, chunks: list[dict], k: int) -> dict:
      text = {c["id"]: c["text"] for c in chunks}
      recall, rr = 0.0, 0.0
      misses = []
      for question, evidence in EVAL_SET:
          got = retrieve(question, k)
          found = {e for e in evidence for cid in got if e in text[cid]}
          recall += len(found) / len(evidence)                         # recall@k: share of facts retrieved
          first = next((i for i, cid in enumerate(got, 1) if any(e in text[cid] for e in evidence)), None)
          rr += 1 / first if first else 0.0                            # MRR: 1 / rank of first useful chunk
          if not first:
              misses.append(question)
      n = len(EVAL_SET)
      ctx = sum(len(text[cid].split()) for q, _ in EVAL_SET for cid in retrieve(q, k)) / n
      return {"recall": round(recall / n, 2), "mrr": round(rr / n, 2), "ctx_words": round(ctx), "misses": misses}


  def pipelines(chunks: list[dict]) -> dict:
      bm25, vec = BM25(chunks), VectorIndex(chunks)
      text = {c["id"]: c["text"] for c in chunks}
      hybrid = lambda q, k: rrf([bm25.search(q, 20), vec.search(q, 20)], k)
      return {
          "bm25": bm25.search,
          "vector": vec.search,
          "hybrid": hybrid,
          "hybrid+rerank": lambda q, k: rerank(q, hybrid(q, 20), text, k),
          "rewrite+hybrid": lambda q, k: hybrid(rewrite(q), k),
          "rewrite+hybrid+rerank": lambda q, k: rerank(rewrite(q), hybrid(rewrite(q), 20), text, k),
      }


  if __name__ == "__main__":
      chunks = chunk(DOCS, size=30, overlap=7)
      print(f"{len(chunks)} chunks of up to 30 words\n")
      print(f"{'pipeline':24}{'recall@3':>9}{'MRR':>6}  misses")
      for name, fn in pipelines(chunks).items():
          r = evaluate(fn, chunks, k=3)
          print(f"{name:24}{r['recall']:>9}{r['mrr']:>6}  {r['misses']}")

      print("\nchunk size  recall@3  MRR  words sent per question")
      for size in (12, 30, 80):
          cs = chunk(DOCS, size=size, overlap=size // 4)
          r = evaluate(pipelines(cs)["rewrite+hybrid+rerank"], cs, k=3)
          print(f"{size:>10}{r['recall']:>10}{r['mrr']:>5}{r['ctx_words']:>8}")

  # 36 chunks of up to 30 words
  #
  # pipeline                 recall@3   MRR  misses
  # bm25                          0.8  0.75  ['what happens when a job keeps failing', 'what does a client get when rate limited']
  # vector                        0.9  0.78  ['what does a client get when rate limited']
  # hybrid                        0.9  0.85  ['what does a client get when rate limited']
  # hybrid+rerank                 0.9  0.85  ['what does a client get when rate limited']
  # rewrite+hybrid                1.0  0.95  []
  # rewrite+hybrid+rerank         1.0  0.95  []
  #
  # chunk size  recall@3  MRR  words sent per question
  #         12       0.8 0.65      35
  #         30       1.0 0.95      82
  #         80       1.0 0.95     114
guided_exercise: >
  Run `python retrieval_lab.py` and match the table above. Then print, for each question, the rank of the
  first useful chunk in each pipeline (loop over `EVAL_SET`, call each pipeline with k=20 and find the first
  chunk that contains an evidence phrase). You should see the two retrievers fail differently: for "what
  happens when a job keeps failing" BM25 ranks the useful chunk 6th and vectors rank it 2nd, while for "when
  must a sev 1 review be written" BM25 ranks it 1st and vectors 3rd; hybrid gets 2nd and 1st. Then change
  the evaluation to k=5: the reranker now moves "rate limited" from rank 5 to rank 4 and MRR from 0.87 to
  0.88. One question out of ten is not evidence. Write down whether you would ship the reranker on these
  numbers, and why not.
independent_exercise: >
  Replace RRF with weighted score fusion: min-max normalise the BM25 and cosine scores of each query's
  candidates to 0..1 and rank by `alpha * bm25 + (1 - alpha) * cosine`. Report recall@3 and MRR for alpha
  0.2, 0.5 and 0.8 next to RRF. Then add five questions of your own, including one exact identifier (such as
  `WORKER_THREADS`) and one paraphrase with no shared words, and re-run every pipeline. Keep a table of
  before and after numbers and state which pipeline you would ship and what it costs per query in extra
  calls.
quiz:
  - id: q.aieadv.1
    stem: "Users paste error codes such as `ERR_POOL_TIMEOUT` into the search box, and pure vector search often ranks the right runbook below similar-sounding pages. What is the most direct fix?"
    options: ["Add BM25 keyword search and fuse its ranking with the vector ranking", "A bigger embedding model", "Longer chunks", "Raise the temperature of the answering model"]
    answer: 0
    explanation: "Exact rare tokens are what keyword search is best at and what embeddings tend to blur. Hybrid search keeps both signals."
  - id: q.aieadv.2
    stem: "Why does reciprocal rank fusion use ranks instead of adding the raw BM25 and cosine scores?"
    options: ["Ranks are faster to sort", "Cosine scores can be negative", "The two scores are on different, query-dependent scales, so adding them lets one retriever dominate; ranks need no calibration", "BM25 does not produce scores"]
    answer: 2
    explanation: "BM25 scores are unbounded and vary with the query; cosine sits near -1..1. RRF only needs each list's order."
  - id: q.aieadv.3
    stem: "On a 10-question eval set, adding a reranker moves MRR from 0.87 to 0.88 and adds about 150 ms per query. What is the sound decision?"
    options: ["Ship it; every gain counts", "Do not ship it on this evidence: one question changed, which is within noise, and the latency is real. Grow the eval set and measure again", "Ship it and remove hybrid search to pay for the latency", "Lower k to 1 so the reranker matters more"]
    answer: 1
    explanation: "A change of one question in ten is noise. Techniques that cost latency must earn their place on a large enough eval set."
  - id: q.aieadv.4
    stem: "Shrinking chunks from 30 to 12 words dropped recall@3 from 1.0 to 0.8 in the lesson. What is the most likely reason?"
    options: ["BM25 cannot index short chunks", "The embedding has too few dimensions", "MRR and recall measure the same thing", "Small chunks split the evidence, and a two-fact question needs more chunks than k allows"]
    answer: 3
    explanation: "Very small chunks cut sentences apart and spread one answer over several chunks, so the top k no longer holds all of it."
assignment: >
  Give your notes project (or the capstone) a retrieval eval of at least 20 questions with evidence phrases,
  including exact identifiers, paraphrases and two-fact questions. Run vector-only, hybrid with RRF, and your
  best variant, and commit the results table with recall@5, MRR and context words per question, plus one
  paragraph on what you shipped and why.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Two retrievers fail differently

BM25 scores chunks by the query words they contain, weighted by how rare each word is (IDF) and damped for
long chunks. It is precise for codes, names and exact phrases, and blind to a word it has never seen. Vector
search compares meaning (here, a character-trigram stand-in that only captures word forms; a real embedding
model also captures synonyms). Hybrid search runs both and fuses the two ranked lists with reciprocal rank
fusion, `1 / (c + rank)` summed per chunk, usually with c = 60. It is cheap, needs no score calibration, and
is the first upgrade most teams should try.

## Rerankers and rewriters cost calls

A reranker (in production, a cross-encoder or an LLM) reads the question and each candidate together and
reorders the top 20 to 50. It is more accurate than either retriever, but it adds one model pass per
candidate, so it adds latency to every query. Query rewriting asks a cheap model to restate the question in
the documents' vocabulary, or to split it into several sub-queries; it fixed the "rate limited" miss here,
and it costs one extra call before retrieval. Both can also make things worse: a rewrite can drop the one
exact term that mattered.

## Measure, then decide

Recall@k says whether the facts reached the prompt; MRR says how high the first useful chunk ranked. Change
one thing at a time and keep it only if the numbers move by more than one question's worth on a set large
enough to trust (aim for 50 or more real questions). Chunk size is part of the same experiment: too small
splits evidence apart, too large sends more words per question (more tokens, more cost, more distraction)
for the same recall.
