---
id: lesson.ai.evals.conversation-memory
title: Conversation memory - trimming, summaries and a long-term store
type: text
track: ai-engineering
topics: [Memory]
est_min: 50
objectives:
  - Trim a conversation to a token budget by dropping the oldest user and assistant pairs.
  - Summarise the dropped turns with a model call so important facts are kept in a short form.
  - Save facts about a user in a long-term store and add the relevant ones to the system prompt of a later session.
prerequisites: [lesson.ai.llm-apis.messages-api-in-python, lesson.ai.rag.embeddings-and-similarity]
real_world: >
  The model remembers nothing between calls; "memory" is whatever your code chooses to send. A chat that
  sends its whole history gets slower and dearer every turn and eventually overflows the context window,
  while a chat that forgets the user's name and goals feels broken. Every assistant product balances
  these with the three techniques in this lesson.
visual: |
  full history (12 turns, ~594 tokens)
  Q1 A1 Q2 A2 Q3 A3 Q4 A4 │ Q5 A5 Q6 A6
  └──── dropped ─────────┘ └─ kept: fits budget=200 ─┘
          │ summarise()
          ▼
  system prompt = "You are a study helper."
                + facts from MemoryStore.recall(user, question)   ← long-term, per user
                + summary of dropped turns                        ← compressed short-term
  messages      = Q5 A5 Q6 A6 + new question                      ← recent turns, word for word
visual_alt: >
  A history of 12 turns, about 594 tokens, is split. The four newest turns, questions and answers 5 and 6,
  fit a budget of 200 tokens and are kept word for word. The eight older turns are dropped and summarised.
  The request's system prompt combines a fixed instruction, facts recalled from the long-term memory store
  for this user and question, and the summary. The messages are the kept turns plus the new question.
visual_caption: Recent turns verbatim, older turns as a summary, lasting facts from a store.
references:
  - {resource: yt-campusx-langgraph, role: primary, note: "The agentic AI playlist covers how LangGraph keeps conversation state between steps and sessions."}
  - {resource: langchain-docs, role: secondary, note: "The LangGraph pages on memory describe short-term (per conversation) and long-term (across conversations) memory."}
walkthrough: |
  # memory.py    pip install anthropic    (sqlite3 comes with Python)
  import sqlite3

  import anthropic

  MODEL = "claude-haiku-5-5"


  def rough_tokens(text: str) -> int:
      return len(text) // 4 + 1          # a rough guess; use client.messages.count_tokens for real numbers


  # 1. Short-term memory: keep the newest turns that fit a budget.
  def trim_history(history: list[dict], budget: int) -> list[dict]:
      kept, used = [], 0
      for i in range(len(history) - 2, -1, -2):           # walk back one user+assistant pair at a time
          pair = history[i:i + 2]
          cost = sum(rough_tokens(m["content"]) for m in pair)
          if used + cost > budget:
              break
          kept = pair + kept
          used += cost
      return kept                                          # still starts with a user message


  # 2. Summarise what was dropped, so old facts are not lost entirely.
  def summarise(client: anthropic.Anthropic, old: list[dict]) -> str:
      transcript = "\n".join(f"{m['role']}: {m['content']}" for m in old)
      reply = client.messages.create(
          model=MODEL, max_tokens=200,
          system="Summarise this conversation in at most 3 short bullet points. Keep names, numbers and decisions.",
          messages=[{"role": "user", "content": transcript}],
      )
      return "".join(b.text for b in reply.content if b.type == "text")


  # 3. Long-term memory: facts saved per user, found again in a later session.
  class MemoryStore:
      def __init__(self, path: str = ":memory:"):
          self.db = sqlite3.connect(path)
          self.db.execute("CREATE TABLE IF NOT EXISTS memories (user_id TEXT, fact TEXT)")

      def remember(self, user_id: str, fact: str) -> None:
          self.db.execute("INSERT INTO memories VALUES (?, ?)", (user_id, fact))
          self.db.commit()

      def recall(self, user_id: str, question: str, limit: int = 3) -> list[str]:
          words = {w.strip("?.,!").lower() for w in question.split() if len(w) > 3}
          rows = self.db.execute("SELECT fact FROM memories WHERE user_id = ?", (user_id,)).fetchall()
          scored = [(sum(w in fact.lower() for w in words), fact) for (fact,) in rows]
          return [fact for score, fact in sorted(scored, reverse=True) if score > 0][:limit]


  def build_request(store: MemoryStore, user_id: str, summary: str, recent: list[dict], question: str) -> dict:
      facts = store.recall(user_id, question)
      system = "You are a study helper.\n"
      if facts:
          system += "Known about this learner:\n" + "\n".join(f"- {f}" for f in facts) + "\n"
      if summary:
          system += "Earlier in this conversation:\n" + summary + "\n"
      return {"model": MODEL, "max_tokens": 500, "system": system,
              "messages": recent + [{"role": "user", "content": question}]}


  # try_memory.py    python try_memory.py    (offline: a fake transport plays the summariser)
  import json

  import anthropic
  import httpx2

  from memory import MemoryStore, build_request, rough_tokens, summarise, trim_history

  history = []
  for n in range(1, 7):
      history += [{"role": "user", "content": f"Question {n}: " + "explain this topic please " * 5},
                  {"role": "assistant", "content": f"Answer {n}: " + "here is a careful explanation " * 8}]
  print("turns:", len(history), "rough tokens:", sum(rough_tokens(m["content"]) for m in history))

  recent = trim_history(history, budget=200)
  print("kept:", [m["content"].split(":")[0] for m in recent])

  def handler(request: httpx2.Request) -> httpx2.Response:
      body = json.loads(request.content)
      print("summariser saw", body["messages"][0]["content"].count("\n") + 1, "lines")
      return httpx2.Response(200, json={
          "id": "m", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
          "stop_reason": "end_turn", "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1},
          "content": [{"type": "text", "text": "- Learner is revising networking for an exam."}]})

  client = anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))
  summary = summarise(client, history[: len(history) - len(recent)])

  store = MemoryStore()
  store.remember("u1", "Prefers short answers with one code example")
  store.remember("u1", "Is preparing for a networking exam in March")
  store.remember("u2", "Writes Go at work")
  request = build_request(store, "u1", summary, recent, "Which networking topics should I revise first?")
  print(request["system"])
  print("messages sent:", len(request["messages"]))

  # $ python try_memory.py      (no key needed)
  # turns: 12 rough tokens: 594
  # kept: ['Question 5', 'Answer 5', 'Question 6', 'Answer 6']
  # summariser saw 8 lines
  # You are a study helper.
  # Known about this learner:
  # - Is preparing for a networking exam in March
  # Earlier in this conversation:
  # - Learner is revising networking for an exam.
  #
  # messages sent: 5
guided_exercise: >
  Run `python try_memory.py`. Each question and answer pair here is about 99 rough tokens, so a budget of
  200 keeps two pairs. Try budgets of 99, 500 and 1000 and predict the number of kept messages before you
  run (2, 10 and 12). Then try 50: nothing fits, so only the new question would be sent. Decide what your
  app should do then (for example always keep the last pair, or cut the long answer). Next call
  `build_request` for user `"u2"`: the "Known about this learner" block disappears, because recall only
  searches that user's own rows. Notice why the preference "Prefers short answers" was not recalled: the
  keyword match found no shared word with the question.
independent_exercise: >
  Make the long-term store smarter in two steps. First, let the model propose memories: after each turn,
  ask it (with a fake transport in tests) to return a JSON list of new lasting facts, and save only those
  that are not already stored. Second, replace keyword recall with embeddings: store a vector per fact and
  recall the top 3 by cosine similarity, so that "short answers" can match a question like "keep it brief".
quiz:
  - id: q.aieval.9
    stem: Why does `trim_history` drop whole user and assistant pairs from the oldest end?
    options: ["Old turns cost more tokens", "The API only accepts even-length lists", "Assistant messages cannot be removed alone for legal reasons", "The newest turns matter most, and removing pairs keeps the list starting with a user message and alternating roles"]
    answer: 3
    explanation: Recent context is usually most relevant, and dropping pairs keeps the message list valid.
  - id: q.aieval.10
    stem: What is the main cost of summarising old turns?
    options: ["Nothing; summaries are free and perfect", "An extra model call, and details the summary leaves out are lost for good", "It deletes the user's account", "It makes the context window smaller"]
    answer: 1
    explanation: Tell the summariser what to keep (names, numbers, decisions) and keep recent turns word for word.
  - id: q.aieval.11
    stem: A learner said in last week's session that they prefer short answers. Where should that live so this week's session can use it?
    options: ["In a long-term memory store keyed by the user, recalled and added to the prompt when relevant", "In the trimmed history", "In the model's weights", "In the API key"]
    answer: 0
    explanation: Each session starts with an empty history. Lasting facts need their own store, scoped to the user.
  - id: q.aieval.12
    stem: "Why does `recall` filter with `WHERE user_id = ?`?"
    options: ["It makes the query slower", "SQLite requires a WHERE clause", "So one user's saved facts can never appear in another user's prompt", "To count tokens"]
    answer: 2
    explanation: Memory is personal data. Scoping every read by user is a privacy rule, not an optimisation.
assignment: >
  Add memory to your chat script: trim to a token budget measured with `client.messages.count_tokens`,
  summarise what is dropped, and keep a per-user SQLite store of facts with commands to list and delete
  them. Write tests for trimming and for user isolation.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Short-term memory

Within one conversation, memory is the message list. Keep the newest turns that fit a token budget and
drop the oldest, a whole user and assistant pair at a time so the list still starts with a user message.
`len(text) // 4` is only a rough guess at tokens; for real budgets use `client.messages.count_tokens`,
which reports exactly what the request would use.

## Summaries

Dropped turns can hold facts the user will refer to later. Before you drop them, ask the model for a short
summary that keeps names, numbers and decisions, and put it in the system prompt. Summaries lose detail and
cost a call, so summarise in batches (for example when the history passes a threshold), not on every turn,
and test your trimming and summary code offline with a fake transport.

## Long-term memory

Facts that should survive between sessions (preferences, goals, earlier decisions) go in a store keyed by
user. At the start of each request, recall the few facts relevant to the question and add them to the
system prompt. Keyword matching is a start; embeddings and a vector store, as in the RAG stage, find facts
phrased differently. Memory is personal data: scope every read by user, let users see and delete what is
stored, and never save secrets.
