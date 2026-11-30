# Two-track roadmap: Backend (beginner → intermediate) + AI Engineering (zero → intermediate)

Started 2026-11-30. About 12 weeks at 3 hours a day.

## How it works
Two tracks run **in parallel, every day**. Each track has a **lecture** (a proper course) and a
**build** (you type the code yourself in your repo `ai-engineering-lab`).

| Time | Block |
|---|---|
| 20 min | DSA: one NeetCode 150 problem |
| 80 min | **Backend:** lecture (up to 40 min; long lectures continue next day) + build |
| 80 min | **AI Engineering:** lesson (about 30 min) + build |

**The two tracks meet.** The backend track builds a real API (a notes app with a database and
login). From week 4 the AI track adds AI features *into that API*: flashcards, search by meaning,
a Q&A assistant over your notes, an MCP server. By the end you have one real product, built by you.

## Courses
- **Backend lectures:** *Backend from First Principles*, Sriniously (30 lectures):
  https://www.youtube.com/playlist?list=PLui3EUkuMTPgZcV0QhQrOcwMPcBCcd_Q1
- **Backend coding companion:** *Python API Development – Comprehensive Course for Beginners*,
  freeCodeCamp (FastAPI + Postgres): https://www.youtube.com/watch?v=0sOvCWFmrtA
- **AI lessons:** Anthropic's free courses (hands-on notebooks): https://github.com/anthropics/courses
  — API fundamentals → Prompt engineering tutorial → Real world prompting → Tool use → Prompt evaluations.
  The notebooks use an old model name; replace it with `claude-opus-5-5`.
- **AI theory:** 3Blue1Brown, *Large Language Models explained briefly* and *Transformers* (ch. 5);
  Andrej Karpathy, *Neural Networks: Zero to Hero*:
  https://www.youtube.com/playlist?list=PLAqhIrjkxbuWI23v9cThsA9GvCAUhRvKZ

## Week by week
"L5" = lecture 5 in the Sriniously playlist.

| Week | Backend lectures | Backend build | AI lessons | AI build |
|---|---|---|---|---|
| **Stage 1: Beginner** | | | | |
| 1 | L3 What is a backend · L5 HTTP · L6 Routing | A web server with no framework, then the same in FastAPI | 3B1B LLMs briefly · API fundamentals 01–05 | `hello.py`, then a terminal chat: memory, streaming, tokens, cost |
| 2 | L7 Serialization · L9 Validation | Notes API: create/read/update/delete, in memory, Pydantic models | Prompt tutorial ch. 1–5 | Prompt experiments: roles, clear instructions, separating data, output format |
| 3 | L10 Controllers, services, repositories, middleware · L11 REST API design | Split the API into layers; status codes, pagination, filtering | Prompt tutorial ch. 6–9 · Tool use 03 (structured outputs) | Turn a note into flashcards as JSON, checked by Pydantic |
| 4 | L12 Postgres | Real database: SQL by hand, then SQLAlchemy + migrations | Real world prompting 01–05 | **Tracks meet:** `POST /notes/{id}/flashcards` in your API |
| 5 | L8 Authentication and authorization | Sign up, log in, password hashing, tokens; each user sees only their notes | Tool use 01, 02, 04 | An agent loop by hand: Claude calls tools that read your notes |
| ✅ | **Milestone:** a real API with a database and login | | **Milestone:** LLM features in your own API | |
| **Stage 2: Intermediate** | | | | |
| 6 | L16 Error handling · L17 Configuration · L26 Testing | Error handlers, settings from env, a pytest suite | Tool use 05, 06 | Chatbot with several tools over your notes |
| 7 | L18 Logging & monitoring · L27 Twelve-Factor App · L30 DevOps | Logs, Docker + docker-compose, GitHub Actions CI, deploy | 3B1B Transformers ch. 5 (embeddings) | Search notes by meaning: embeddings + cosine similarity in NumPy |
| 8 | L13 Caching · L14 Task queues | Redis cache; a background job that embeds new notes | RAG (search, then answer with sources) | pgvector in your Postgres; `/ask` answers with citations |
| 9 | L22 Concurrency: IO vs CPU · L20 Security | Async endpoints, rate limits, CORS, security headers | Prompt evaluations 01–04 | 30 test questions; measure search hit rate and answer accuracy |
| 10 | L25 Real-time · L28 OpenAPI · L29 Webhooks | Stream answers to the browser (server-sent events) | Prompt evaluations 05–09 | LLM-as-judge; run your evals in CI |
| 11 | L21 Scaling & performance (1–2) · L19 Graceful shutdown | Load test, find and fix the slowest endpoint | MCP | Your notes app as an MCP server, used from Claude Desktop |
| 12 | L23–24 Object storage | Upload PDF notes to storage; process them in the background | Karpathy: micrograd · Let's build GPT | Build both by following along; explain them in your notes |
| ✅ | **Milestone:** deployed, tested, observable backend | | **Milestone:** RAG + agent + evals + MCP, and you know what's inside an LLM | |

## Starter code (tested)
- `study/projects/backend-basics/`: `raw_server.py` (no framework) and `app.py` (FastAPI)
- `study/projects/chat-cli/`: `hello.py` and `chat.py`
