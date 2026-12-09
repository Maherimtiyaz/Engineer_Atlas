---
id: lesson.ai.rag.grounded-answers
title: Grounded answers with citations and "I don't know"
type: text
track: ai-engineering
topics: [RAG, Advanced RAG]
est_min: 55
objectives:
  - Build a prompt that gives the model only the retrieved chunks, each labelled with its id, and asks for a citation after every sentence.
  - Return "I don't know" when retrieval is weak, without calling the model, and when the model says the sources do not contain the answer.
  - Check citations in code, and test the whole flow offline with a fake HTTP transport.
  - Measure retrieval with a hit rate before trying any advanced RAG technique.
prerequisites: [lesson.ai.rag.chunking-and-pgvector]
real_world: >
  A support bot that invents a refund policy, or a notes assistant that answers from its general knowledge
  instead of your notes, loses trust in one reply. Grounding the answer in retrieved text, showing citations
  a user can click, and saying "I don't know" when the notes are silent are what make a RAG feature safe to
  ship.
visual: |
  question ──► retrieve top k ──► best score < MIN_SCORE? ──yes──► "I don't know" (no model call)
                                          │ no
                                          ▼
               prompt = <source id="…">chunk</source> … + question
                                          │
                                          ▼
                              model reply with [chunk-id] citations
                                          │
            reply is NOT_FOUND, or cites no id, or an id we never sent? ──yes──► "I don't know"
                                          │ no
                                          ▼
                              answer + checked citations
visual_alt: >
  A question is used to retrieve the top k chunks. If the best score is below a threshold, the answer is "I
  don't know" and the model is not called. Otherwise the prompt holds each chunk inside a source tag with its
  id, plus the question. The model replies with citations in square brackets. If the reply is NOT_FOUND,
  has no citation, or cites an id that was not sent, the answer becomes "I don't know"; otherwise the answer
  is returned with its checked citations.
visual_caption: Two exits to "I don't know" - one before the model, one after it.
references:
  - {resource: yt-campusx-rag, role: primary, note: "Hindi playlist on retrieval-augmented generation in practice: retrieval, prompting with context and improving a RAG pipeline."}
  - {resource: langchain-docs, role: secondary, note: "Its retrieval and RAG pages show the same flow behind a library interface; compare it with the plain Python here."}
walkthrough: |
  # Part 1 - measure retrieval first. eval_retrieval.py, next to store.py from the previous lesson.
  import psycopg

  from store import DSN, retrieve

  TCP, RETRANS, UDP = "9597024043008011", "ecd6e2edf07aa6bd", "5cf16b66b576640f"
  EVAL_SET = [                                  # (question, ids of chunks that answer it)
      ("How does a TCP connection start?", {TCP}),
      ("What does the sender do when an ACK is late?", {RETRANS}),
      ("Does UDP do a handshake?", {UDP}),
      ("Which protocol fits DNS lookups?", {UDP}),
  ]


  def hit_rate(conn: psycopg.Connection, k: int) -> float:
      hits = 0
      for question, expected in EVAL_SET:
          got = {cid for cid, _, _ in retrieve(conn, question, k)}
          if got & expected:                    # at least one right chunk in the top k
              hits += 1
          else:
              print("miss:", question)
      return hits / len(EVAL_SET)


  with psycopg.connect(DSN) as conn:
      print("hit rate @1:", hit_rate(conn, 1))
      print("hit rate @3:", hit_rate(conn, 3))

  # Output:
  # miss: Does UDP do a handshake?           <- the TCP chunk ranks first
  # hit rate @1: 0.75
  # hit rate @3: 1.0

  # Part 2 - rag.py    pip install anthropic; real calls need ANTHROPIC_API_KEY in the environment
  import re

  import anthropic

  MODEL = "claude-haiku-5-5"
  MIN_SCORE = 0.2                  # below this, retrieval found nothing worth answering from
  NOT_FOUND = "I don't know: your notes do not cover this."

  SYSTEM = (
      "Answer the question using only the sources in the user message. "
      "After each sentence, cite the id of the source it came from in square brackets, "
      "for example [ecd6e2edf07aa6bd]. If the sources do not contain the answer, "
      "reply with exactly NOT_FOUND and nothing else."
  )


  def build_prompt(question: str, chunks: list[dict]) -> str:
      sources = "\n".join(f'<source id="{c["id"]}">{c["body"]}</source>' for c in chunks)
      return f"<sources>\n{sources}\n</sources>\n\nQuestion: {question}"


  def answer(question: str, retrieved: list[dict], client: anthropic.Anthropic) -> dict:
      """retrieved: chunks with id, body and score, best first."""
      good = [c for c in retrieved if c["score"] >= MIN_SCORE]
      if not good:                                   # weak retrieval: do not even ask the model
          return {"answer": NOT_FOUND, "citations": [], "grounded": False}

      message = client.messages.create(
          model=MODEL,
          max_tokens=500,
          system=SYSTEM,
          messages=[{"role": "user", "content": build_prompt(question, good)}],
      )
      text = "".join(b.text for b in message.content if b.type == "text").strip()
      if text == "NOT_FOUND":
          return {"answer": NOT_FOUND, "citations": [], "grounded": False}

      cited = re.findall(r"\[([0-9a-f]{16})\]", text)
      allowed = {c["id"] for c in good}
      if not cited or not set(cited) <= allowed:     # no citation, or a citation we never sent
          return {"answer": NOT_FOUND, "citations": [], "grounded": False}
      return {"answer": text, "citations": sorted(set(cited)), "grounded": True}

  # Part 3 - test_rag.py   run with: pytest -q   (no API key and no network needed)
  import json

  import anthropic
  import httpx2                     # the HTTP library the anthropic SDK is built on

  from rag import MODEL, NOT_FOUND, answer

  RETRIEVED = [
      {"id": "ecd6e2edf07aa6bd", "score": 0.283,
       "body": "If an ACK does not arrive in time, the sender sends the segment again."},
      {"id": "9597024043008011", "score": 0.211,
       "body": "TCP is a reliable, ordered byte stream."},
  ]


  def fake_client(reply_text: str, calls: list) -> anthropic.Anthropic:
      def handler(request: httpx2.Request) -> httpx2.Response:
          calls.append(json.loads(request.content))          # keep the request body to inspect
          return httpx2.Response(200, json={
              "id": "msg_test", "type": "message", "role": "assistant", "model": MODEL,
              "content": [{"type": "text", "text": reply_text}],
              "stop_reason": "end_turn", "stop_sequence": None,
              "usage": {"input_tokens": 120, "output_tokens": 20},
          })
      http = anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(handler))
      return anthropic.Anthropic(api_key="test", http_client=http)


  def test_grounded_answer_keeps_its_citation():
      calls = []
      client = fake_client("The sender sends the segment again [ecd6e2edf07aa6bd].", calls)
      result = answer("What happens if an ACK is lost?", RETRIEVED, client)
      assert result["grounded"] and result["citations"] == ["ecd6e2edf07aa6bd"]
      sent = calls[0]
      assert sent["model"] == MODEL
      assert '<source id="ecd6e2edf07aa6bd">' in sent["messages"][0]["content"]


  def test_weak_retrieval_never_calls_the_model():
      calls = []
      weak = [dict(c, score=0.05) for c in RETRIEVED]
      result = answer("What is a B-tree?", weak, fake_client("unused", calls))
      assert result["answer"] == NOT_FOUND and calls == []


  def test_model_not_found_becomes_i_dont_know():
      result = answer("Who invented TCP?", RETRIEVED, fake_client("NOT_FOUND", []))
      assert result == {"answer": NOT_FOUND, "citations": [], "grounded": False}


  def test_citation_to_a_chunk_we_never_sent_is_rejected():
      client = fake_client("TCP was invented in 1974 [0000000000000000].", [])
      assert answer("Who invented TCP?", RETRIEVED, client)["grounded"] is False

  # Output of pytest -q:
  # ....                                                     [100%]
  # 4 passed
guided_exercise: >
  Run `eval_retrieval.py` and `pytest -q`. Then break the code on purpose, one change at a time, and watch
  the matching test catch it. First change `if not cited or not set(cited) <= allowed:` to `if not cited:`;
  `test_citation_to_a_chunk_we_never_sent_is_rejected` now fails, because a made-up citation is accepted.
  Undo that, then delete the two lines of the "weak retrieval" early return; now
  `test_weak_retrieval_never_calls_the_model` fails, because the model is called with no sources at all.
  Put both back. If you have an API key, call `answer(question, retrieved, anthropic.Anthropic())` with
  chunks from your own `retrieve` and read the real reply.
independent_exercise: >
  Make `retrieve` from the previous lesson also return each chunk's body, and write `ask(conn, question,
  client)` that retrieves the top 3 and calls `answer`. Then try one improvement on the hit rate: for example
  ignore very common words ("is", "the", "in", "a") in `toy_embed`, or add the heading to the text you embed.
  Re-ingest, re-run `eval_retrieval.py`, and keep the change only if hit rate @1 goes up without hit rate @3
  going down. Write down the before and after numbers.
quiz:
  - id: q.rag.9
    stem: Why does `answer` return "I don't know" without calling the model when every retrieved score is below MIN_SCORE?
    options: ["To save tokens only; the model would have refused anyway", "With nothing relevant to ground it, the model would answer from general knowledge or guess, and the reply could not cite your notes", "Because the API rejects prompts with low scores", "Because cosine scores below 0.2 are errors"]
    answer: 1
    explanation: Weak retrieval is the clearest "not in your notes" signal you have. Stopping early is cheaper and avoids an ungrounded answer.
  - id: q.rag.10
    stem: The model replies "TCP was invented in 1974 [0000000000000000]." but no chunk with that id was sent. What should the code do?
    options: ["Return the answer; the model knows best", "Strip the citation and return the sentence", "Treat the answer as ungrounded and return \"I don't know\" (or flag it)", "Retry the same request until the citation is valid"]
    answer: 2
    explanation: A citation is only worth something if it points at text you actually gave the model. Check it in code; never trust it blindly.
  - id: q.rag.11
    stem: How do the tests in `test_rag.py` exercise the Anthropic SDK without an API key or network?
    options: ["They patch `answer` to return fixed values", "They pass the SDK an HTTP client whose MockTransport answers each request in-process with a fixed JSON message", "They call a free public test endpoint", "They set the model name to \"test\""]
    answer: 1
    explanation: The SDK still builds and parses real HTTP messages, so the test checks your prompt and your parsing; only the network is replaced.
  - id: q.rag.12
    stem: Before adding re-ranking or hybrid search, what should you have?
    options: ["A bigger model", "A retrieval evaluation set with the right chunk ids, and a hit rate to compare before and after", "A longer system prompt", "More chunks per question"]
    answer: 1
    explanation: Advanced RAG techniques add cost and latency. Keep one only if the number shows it helps.
assignment: >
  Add answering to your notes project: `ask(question)` retrieves, calls `answer`, and prints the answer with
  the source and heading of every citation. Write at least five evaluation questions from your own notes,
  including two whose answer is not in your notes, and record retrieval hit rate @3 and whether each answer
  was grounded or correctly said "I don't know". This is milestone 3 of the "ask my notes" capstone.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Retrieve, then generate from the retrieved text only

RAG (retrieval-augmented generation) answers a question in two steps: retrieve the chunks most similar to
the question, then ask the model to answer using only those chunks. Put each chunk inside a tag with its id,
tell the model to cite the id after each sentence, and give it an exact reply to use when the sources do not
contain the answer. The model sees only what you send, so retrieval quality sets the ceiling for answer
quality.

## Two exits to "I don't know"

The first exit is before the model: if the best retrieval score is below a threshold you chose, the notes
almost certainly do not cover the question, so say so and skip the call. The second is after the model: if it
replies NOT_FOUND, gives no citation, or cites an id you never sent, treat the answer as ungrounded. Checking
citations in code is cheap and catches the most damaging failure, a confident answer that points at nothing.
Choose the threshold from your evaluation questions, not by guessing.

## Measure before you improve

Measure retrieval separately from generation. An evaluation set of questions with the ids of the chunks that
answer them gives you hit rate @k: how often a right chunk is in the top k. Advanced RAG techniques, such as
hybrid search (keyword plus vector), re-ranking the top results with a second model, rewriting the question,
or changing the chunk size, all cost time or money. Try one at a time on the same evaluation set and keep it
only if the number improves.
