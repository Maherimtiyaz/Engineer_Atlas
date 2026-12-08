# Roadmap: Backend (beginner → intermediate) + AI Engineering (zero → intermediate)

Started 2026-12-02. 12 weeks, 3 hours a day. **This roadmap is fixed: it only changes if you ask.**

## How every day works (always the same)
How tasks are designed and when they advance: `study/ENGINEERING_MODE.md` (build first).
1. **DSA, 20 min:** one LeetCode problem.
2. **Backend, 80 min:** one build task: WHAT, WHY, CONSTRAINTS, up to 5 BUILD steps, TEST, DONE WHEN.
   A resource is linked only if the build needs it.
3. **AI, 80 min:** the same shape.
4. **Notes, 10 min:** answer 3 questions in your notes, commit to your repo `ai-engineering-lab`.

Every block has a **DONE WHEN** check. Each task's status is tracked (not started, in progress, blocked,
implemented, tested, verified). A new day never marks unfinished work as done, and partial progress is
kept. A task advances when its outcome is verified; if it stalls, it is diagnosed and cut down, so you
are never stuck on the same task for long.

**Day 7 of every week is an engineering challenge:** a small system built on your own from
requirements and acceptance tests, with no solution given, then a review of your decisions and targeted
work for the next week.

## Where this goes
- **Backend:** you build one Notes API. Weeks 1–4 you build what you already learned from Sriniously;
  weeks 5–12 you learn intermediate topics (databases, concurrency, caching, queues, system design).
- **AI:** zero to intermediate: API calls → prompting → JSON output → tools and agents → search by
  meaning → answering from your notes → measuring quality → MCP → how a GPT works inside.
- From **week 4** the AI features go into your Notes API, so you end with one real product.

## Week 1, day by day
| Day | Backend goal | AI goal |
|---|---|---|
| 1 | FastAPI app: create a note, list notes | First Claude call (`hello.py`) |
| 2 | Get one note, update, delete; 404 for missing notes | A chat that remembers (history list) |
| 3 | Validation rules + search and limit in the URL | Streaming + token cost |
| 4 | Split the app into files (routes, models, storage) | System prompts, `max_tokens`, `stop_reason` |
| 5 | Error handling and status codes; settings from `.env` | Save a chat to a JSON file and load it again |
| 6 | First tests with pytest | Prompting basics (clear instructions, roles) |
| 7 | Review: rebuild the API from memory (Week 1 used the older review format) | Review: rebuild the chat from memory |

## Courses (targeted resources: used when a build needs them, never just because they are next)
- **Backend, weeks 1–4:** no new lectures. You already finished Sriniously's *Backend from First
  Principles*; if you forget something, rewatch only that lecture (number given in the table).
- **Backend, weeks 5–12 (new, intermediate):**
  - CMU *Intro to Database Systems* (15-445, Fall 2024, Andy Pavlo): https://www.youtube.com/playlist?list=PLSE8ODhjZXjYDBpQnSymaectKjxCy6BYq
  - Hussein Nasser, *Backend Engineering (Intermediate)*: https://www.youtube.com/playlist?list=PLQnljOFTspQWGuRmwojJ6LiV0ejm6eOcs
  - Hello Interview, *Deep Dives* (system design): https://www.youtube.com/playlist?list=PL5q3E8eRUieUHnsz0rh0W6AzwdVJBwEK6
  - ByteByteGo, *System Design Fundamentals*: https://www.youtube.com/playlist?list=PLCRMIe5FDPsd0gVs500xeOewfySTsmEjf
- **AI lessons:** Anthropic's free courses (hands-on notebooks): https://github.com/anthropics/courses
  — API fundamentals → Prompt engineering tutorial → Real world prompting → Tool use → Prompt evaluations.
  The notebooks use an old model name; replace it with `claude-opus-5-5`.
- **AI theory:** 3Blue1Brown, *Large Language Models explained briefly* and *Transformers* (ch. 5);
  Andrej Karpathy, *Neural Networks: Zero to Hero*:
  https://www.youtube.com/playlist?list=PLAqhIrjkxbuWI23v9cThsA9GvCAUhRvKZ

## All 12 weeks
"S5" = Sriniously lecture 5 (rewatch only if needed). "CMU #08" = lecture 08 in the CMU playlist.

| Week | Backend lectures | Backend build | AI lessons | AI build |
|---|---|---|---|---|
| **Stage 1: Beginner (build what you know)** | | | | |
| 1 | — (refresh: S5 HTTP, S6 Routing, S7 Serialization, S9 Validation) | A server with no framework, then FastAPI; Notes API create/read/update/delete with Pydantic | 3B1B LLMs briefly · API fundamentals 01–05 | `hello.py`, then a terminal chat: memory, streaming, tokens, cost |
| 2 | — (refresh: S10 Controllers/services/repositories, S11 REST design, S16 Errors, S17 Config) | Split into layers; status codes, pagination, filtering; error handlers; settings from env | Prompt tutorial ch. 1–5 | Prompt experiments: roles, clear instructions, separating data, output format |
| 3 | — (refresh: S12 Postgres) | Real database: SQL by hand, then SQLAlchemy + Alembic migrations | Prompt tutorial ch. 6–9 · Tool use 03 (structured outputs) | Turn a note into flashcards as JSON, checked by Pydantic |
| 4 | — (refresh: S8 Auth, S26 Testing, S18 Logging) | Sign up, log in, password hashing, tokens; pytest suite; logs | Real world prompting 01–05 | **Tracks meet:** `POST /notes/{id}/flashcards` in your API |
| ✅ | **Milestone:** a real API with a database, login and tests | | **Milestone:** LLM features in your own API | |
| **Stage 2: Intermediate (new lectures)** | | | | |
| 5 | CMU #01 Relational model · CMU #02 Modern SQL | Rewrite your queries in raw SQL: joins, CTEs, window functions | Tool use 01, 02, 04 | An agent loop by hand: Claude calls tools that read your notes |
| 6 | CMU #08 B+Tree indexes · Hussein *Index Scan vs Index Only Scan* | Load 1M rows; `EXPLAIN ANALYZE`; add indexes and measure the speed-up | Tool use 05, 06 | Chatbot with several tools over your notes |
| 7 | CMU #16 Concurrency control · CMU #19 MVCC · Hussein *How to Avoid Double Booking and Race Conditions* | Reproduce a race condition in your API, then fix it with transactions and row locks | 3B1B Transformers ch. 5 (embeddings) | Search notes by meaning: embeddings + cosine similarity in NumPy |
| 8 | Hussein *TCP 3-Way Handshake* · *Connection Pooling* · *Asynchronous vs Multithreading* | Async endpoints, a DB connection pool, load test with Locust | RAG (search, then answer with sources) | pgvector in your Postgres (CMU #09 covers vector indexes); `/ask` with citations |
| 9 | Hussein *Layer 4 vs Layer 7 Proxying* · *NginX Crash Course* | Nginx in front of 2 copies of your API (docker-compose), load balancing | Prompt evaluations 01–04 | 30 test questions; measure search hit rate and answer accuracy |
| 10 | Hello Interview *Redis Deep Dive* | Redis cache + a rate limiter you write yourself | Prompt evaluations 05–09 | LLM-as-judge; run your evals in CI |
| 11 | Hussein *RabbitMQ Crash Course* · Hello Interview *Kafka Deep Dive* | A job queue: new notes are embedded in the background | MCP | Your notes app as an MCP server, used from Claude Desktop |
| 12 | ByteByteGo *System Design Fundamentals* · Hello Interview *DB Indexing*, *CAP Theorem* | Deploy with CI/CD; write a one-page design doc of your system | Karpathy: micrograd · Let's build GPT | Build both by following along; explain them in your notes |
| ✅ | **Milestone:** a deployed, tested, load-tested backend you can explain in a system design interview | | **Milestone:** RAG + agent + evals + MCP, and you know what's inside an LLM | |

## Starter code (tested)
- `study/projects/backend-basics/`: `raw_server.py` (no framework) and `app.py` (FastAPI)
- `study/projects/chat-cli/`: `hello.py` and `chat.py`
- From Week 2 on, new starter code is a skeleton plus acceptance tests; you write the core logic. The
  earlier folders above are complete examples and stay as they are. A full reference is given when you ask.
