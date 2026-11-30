# Hands-on roadmap (AI / Backend)

Started 2026-11-30. **You write every line yourself**, from an empty folder, and understand it.
No borrowed products and no AI-generated codebases. The Atlas site stays as a reference map.

## The rule
Every day: learn one idea, then build it with your own hands, then commit it to your own repo
(`ai-engineering-lab` on GitHub, one folder per week).

## The 3-hour day
| Time | What |
|---|---|
| 30 min | One NeetCode 150 problem, in order |
| 15–20 min | Short videos: only the idea you build today |
| 110–120 min | Build, in numbered steps (type the code, run it, break it on purpose, fix it) |
| 15 min | Notes in your own words + commit |

## One project that grows: **Study Buddy**, an AI assistant over your own study notes
It uses your real notes (`study/notes/`), so it is useful to you every day and needs no outside data.

| Week | You build (from scratch) | You learn |
|---|---|---|
| 1 | A terminal chat with Claude: streaming, memory, token cost, errors; then the same thing as a FastAPI endpoint | How LLM APIs work: messages, tokens, statelessness, streaming, cost, HTTP APIs |
| 2 | Structured output and an agent loop **written by hand** (no framework) with tools: `list_notes`, `read_note`, `search_notes` | JSON schemas, tool calling, the agent loop, why agents fail |
| 3 | RAG from scratch: split notes into chunks, embed them, cosine similarity in NumPy, then the same in Postgres + pgvector | Embeddings, vector search, chunking, retrieval |
| 4 | Evals: 30 questions about your notes with answers; measure retrieval hit rate and answer quality (incl. LLM-as-judge) | How to know if an AI feature works |
| 5 | Make it a real backend: FastAPI + Postgres + Docker + tests + CI, deployed | Backend engineering on your own code |
| 6 | Expose Study Buddy as an MCP server and use it from Claude Desktop | MCP (your earlier side project fits here) |
| 7 | Production: caching, cost tracking, logging/tracing, rate limits, background jobs | Running AI in production |
| 8 | Under the hood: micrograd and a tiny GPT, following Karpathy | Neural networks and transformers, built by hand |

## Week 1 day by day
1. **First LLM program:** `hello.py`, then `chat.py` (memory, streaming, tokens, cost, errors).
2. **Messages in depth:** system prompts, temperature-free control via instructions, `max_tokens` and `stop_reason`, multi-turn cost; save chats to a JSON file and reload them.
3. **Read your notes into the chat:** load one note file into the prompt; ask questions about it; see the token cost of long context.
4. **HTTP basics + FastAPI:** a `/chat` endpoint; call it with `curl`; request/response, status codes.
5. **Streaming over HTTP:** stream the answer from FastAPI (server-sent events); a tiny HTML page.
6. **Tests:** pytest for your endpoint with a fake LLM client (no API cost).
7. **Review:** rebuild `chat.py` from memory without looking; write a short README.

Starter code (tested): `study/projects/chat-cli/`.
