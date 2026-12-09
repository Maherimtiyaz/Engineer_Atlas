---
id: lesson.ai.rag.embeddings-and-similarity
title: Embeddings and cosine similarity
type: text
track: ai-engineering
topics: [Embeddings]
est_min: 40
objectives:
  - Explain what an embedding is - a list of numbers that stands for a piece of text - and why similar texts should get similar vectors.
  - Compute the dot product, length and cosine similarity of two vectors in plain Python.
  - Rank documents against a question by cosine similarity, and say why a real embedding model beats word counting.
prerequisites: []
real_world: >
  Search boxes, "related articles", duplicate-ticket detection and every RAG system work the same way: turn
  text into vectors, then find the vectors closest to the question's vector. The model that makes the vectors
  changes every year; the maths you use on them does not.
visual: |
            ▲ dimension 2
            │      b = "TCP handshake steps"
            │     ╱
            │    ╱   a = "how does the TCP handshake work"
            │   ╱  ╱
            │  ╱ ╱  small angle  ──► cosine close to 1 (similar)
            │ ╱╱
            │╱─────────────────────► c = "PostgreSQL index"
            └──────────────────────────► dimension 1
                 large angle (90°) ──► cosine 0 (nothing in common)
visual_alt: >
  Three arrows start at the same point. Arrows a and b point in almost the same direction, so the angle
  between them is small and their cosine similarity is close to 1. Arrow c points along the other axis, at
  90 degrees to a, so their cosine similarity is 0.
visual_caption: Cosine similarity compares directions, not lengths.
references:
  - {resource: yt-3b1b-linear-algebra, role: primary, note: "Watch the opening chapters on vectors and on dot products; that is all the linear algebra this stage needs."}
  - {resource: yt-campusx-rag, role: secondary, note: "Hindi playlist on retrieval-augmented generation in practice; use it alongside this stage."}
walkthrough: |
  # embed.py  (standard library only; run with: python embed.py)
  import math
  import re
  import zlib

  DIMS = 256


  def toy_embed(text: str, dims: int = DIMS) -> list[float]:
      """A stand-in for an embedding model: count each word into one of `dims` slots.

      zlib.crc32 is a stable hash (Python's built-in hash() changes between runs),
      so the same word always lands in the same slot.
      """
      vec = [0.0] * dims
      for word in re.findall(r"[a-z0-9]+", text.lower()):
          vec[zlib.crc32(word.encode()) % dims] += 1.0
      return vec


  def dot(a: list[float], b: list[float]) -> float:
      return sum(x * y for x, y in zip(a, b, strict=True))


  def norm(a: list[float]) -> float:
      return math.sqrt(dot(a, a))


  def cosine(a: list[float], b: list[float]) -> float:
      """1.0 = same direction, 0.0 = nothing in common."""
      na, nb = norm(a), norm(b)
      if na == 0 or nb == 0:
          return 0.0
      return dot(a, b) / (na * nb)


  def normalize(a: list[float]) -> list[float]:
      n = norm(a)
      return [x / n for x in a]


  def top_k(query: str, docs: list[str], k: int = 2) -> list[tuple[float, str]]:
      q = toy_embed(query)
      scored = [(round(cosine(q, toy_embed(d)), 3), d) for d in docs]
      return sorted(scored, reverse=True)[:k]


  if __name__ == "__main__":
      print(round(cosine([1, 2, 0], [2, 4, 0]), 3))   # same direction, twice as long
      print(round(cosine([1, 0, 0], [0, 3, 0]), 3))   # no overlap at all

      a, b = toy_embed("TCP handshake"), toy_embed("the TCP handshake, step by step")
      print(round(cosine(a, b), 3), round(dot(normalize(a), normalize(b)), 3))

      docs = [
          "TCP uses a three-way handshake before sending data",
          "An index lets PostgreSQL find rows without a full scan",
          "UDP sends datagrams with no handshake",
      ]
      for score, doc in top_k("how does the TCP handshake work", docs, k=3):
          print(score, doc)

      print(round(cosine(toy_embed("car"), toy_embed("automobile")), 3))

  # Output:
  # 1.0
  # 0.0
  # 0.5 0.5                 <- for unit-length vectors, the dot product IS the cosine
  # 0.272 TCP uses a three-way handshake before sending data
  # 0.167 UDP sends datagrams with no handshake
  # 0.0 An index lets PostgreSQL find rows without a full scan
  # 0.0                     <- word counting cannot see that these mean the same thing
guided_exercise: >
  Save the walkthrough as `embed.py` and run it. Then change `DIMS = 256` to `DIMS = 4` and run it again. With
  only four slots, unrelated words share slots, so the PostgreSQL sentence now scores highest (0.949) for a
  question about the TCP handshake, and the right answer drops to last. That is what a poor embedding does to
  retrieval: the code is correct, the ranking is wrong. Put `DIMS` back to 256 before you continue.
independent_exercise: >
  Write two pytest tests for `embed.py`. First, multiplying a vector by 10 does not change its cosine with
  another vector. Second, if you normalize every document vector once (as a vector database does when it
  stores them) and rank by `dot` alone, you get the same order as `top_k`. Then decide what `normalize` should
  do with an all-zero vector (empty text), and add a test for that case.
quiz:
  - id: q.rag.1
    stem: What is an embedding?
    options: ["A compressed copy of the text that can be turned back into the words", "A fixed-length list of numbers chosen so that texts with similar meaning get vectors pointing in similar directions", "The token count of a text", "A database index on a text column"]
    answer: 1
    explanation: An embedding maps text to a vector. It is not a way to store the text; you keep the text separately and compare vectors with each other.
  - id: q.rag.2
    stem: Two vectors point in exactly the same direction, but one is three times as long. What is their cosine similarity?
    options: ["3.0", "0.33", "1.0", "0.0"]
    answer: 2
    explanation: Cosine divides by both lengths, so only the direction counts. That is why a long document and a short question can still match.
  - id: q.rag.3
    stem: Why does `toy_embed("car")` have cosine 0 with `toy_embed("automobile")`, and what fixes it?
    options: ["The vectors are too long; use fewer dimensions", "Word counting only matches identical words; an embedding model trained on lots of text puts words with the same meaning close together", "cosine is broken for single words; use the dot product", "crc32 is random; use Python's hash()"]
    answer: 1
    explanation: Matching meaning rather than spelling is the whole point of a trained embedding model. The maths after the vectors stays the same.
  - id: q.rag.4
    stem: All stored vectors have been normalized to length 1. Which calculation gives their cosine similarity with a normalized question vector?
    options: ["The dot product alone", "The sum of the question vector", "The difference of their lengths", "The number of non-zero entries they share"]
    answer: 0
    explanation: Cosine is the dot product divided by both lengths; when both lengths are 1, only the dot product is left. Vector stores use this to save work.
assignment: >
  Pick ten of your own notes (one or two sentences each) and five questions you might ask about them. Rank the
  notes for each question with `top_k`, and write down which questions the toy embedding gets wrong and why
  (different words for the same idea, a shared common word, and so on). Keep the list: in the capstone project
  you will check whether a real embedding model fixes these cases.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What an embedding is

An embedding model turns a piece of text into a vector: a fixed-length list of numbers, often hundreds or
thousands long. The model is trained so that texts with similar meaning get vectors that point in similar
directions. "How do I reset my password?" and "I forgot my login" share almost no words, but a good model
puts them close together. You call the model once per chunk of text, store the vectors, and compare them.
The `toy_embed` function in the walkthrough is a stand-in that only counts words, so you can see every
number; it is not a real embedding model.

## Measuring closeness with cosine

The dot product multiplies matching entries and adds them up. Divide it by the two vector lengths and you get
the cosine of the angle between the vectors: 1 for the same direction, 0 for nothing in common (models can
also give negative values for opposite directions). Cosine ignores length, so a long note and a short
question can still match. If you normalize vectors to length 1 when you store them, cosine becomes a plain
dot product.

## What this means for RAG

Retrieval is "embed the question, then find the stored vectors with the highest cosine". Everything depends
on the vectors: the guided exercise shows correct code giving the wrong ranking when the embedding is poor.
Use the same model for documents and questions (vectors from different models cannot be compared), record
which model and dimension you used, and re-embed everything if you change the model.
