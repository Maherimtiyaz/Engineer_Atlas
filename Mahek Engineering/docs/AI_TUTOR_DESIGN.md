# AI_TUTOR_DESIGN.md

## 1. Shape [Rec]
**One tutor, one model call per turn, a small set of read-only tools.** No multi-agent system [C §11]:
nothing here needs agents talking to agents.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as FastAPI /tutor
  participant R as Retrieval (Postgres)
  participant M as Model adapter → provider
  B->>A: message + context refs (lesson_id, code, error, test results)
  A->>A: auth, rate limit, budget check, size limits
  A->>R: search curated content (lesson text, resources) for the question
  R-->>A: top chunks with lesson/resource IDs
  A->>M: system prompt + lesson context + chunks + history + tools
  M-->>A: streamed answer (may call read-only tools)
  A-->>B: streamed answer + citations [lesson/resource IDs]
  A->>A: log tokens, cost, hint level (no code bodies in logs)
```

## 2. Capabilities [C §11] → how each works
| Capability | Mechanism |
|---|---|
| Explain a concept | Lesson context + retrieval; must cite lesson/resource IDs |
| Analyse code / debug | Code, error and test output are passed as **data** in tagged blocks |
| Progressive hints | Hint level 1–3 stored per exercise; level 3 requires a level-2 first; a full solution only on an explicit "show solution", which is recorded |
| Extra practice | Generates questions **within the current lesson's skills**, marked "AI-generated, unreviewed"; never saved into the curriculum automatically |
| Explain wrong answers | Gets the question, the chosen option and the authored explanation |
| Recommend lessons / find gaps | Tool `get_progress_summary` → reads quiz, submission and skill data; recommends existing lesson IDs only |
| Project guidance | Project brief + rubric; reviews text the learner pastes or a public repo URL's README (fetched server-side; untrusted data) |

**Tools (all read-only):**
- `search_content(query)`
- `get_lesson(id)`
- `get_progress_summary()`
- `get_problem(id)` (visible tests only)

The tutor **cannot** write data, run code, browse arbitrary URLs or see hidden tests.

## 3. Retrieval [Rec]
- **Corpus:** our own compiled lesson text, notes about resources, and resource metadata. About
  2,000–5,000 chunks; the size is a guess.
- **Step 1:** Postgres full-text search plus filters (current track, prerequisites). No embeddings.
- **Step 2, only if the tutor eval shows misses:** add `pgvector` with an embeddings provider. Anthropic
  has no embeddings endpoint, so this means a second provider (e.g. Voyage) or a local model; that is
  decision D5b. No separate vector database.
- The learner's notes are searched only when the learner asks ("what did I write about…").

## 4. Provider-independent adapter
```python
class ModelAdapter(Protocol):
    def stream(self, *, system: str, messages: list[Msg], tools: list[ToolSpec],
               max_tokens: int, effort: str) -> Iterator[Event]: ...
    def count_tokens(self, ...) -> int: ...
```
One implementation per provider (Anthropic first). Config chooses the provider and model per feature
(chat, practice generation). Provider-specific features (prompt caching, effort) stay inside the adapter.

## 5. Model and cost [A — prices from the provider's current list, verify before launch]
Assumed usage: 40 turns/day, ~6,000 input + ~700 output tokens per turn, 30 days.
| Model | $/M in / out | Est. per month (no caching) | Notes |
|---|---|---|---|
| Claude Opus 5.5 | 4 / 20 | ≈ $45 | Strongest reasoning; default per our tooling's policy; set `effort` low/medium for chat |
| Claude Sonnet 5.5 | 2 / 10 | ≈ $23 | Strong; good default for a cost cap |
| Claude Haiku 5.5 | 0.10 / 0.50 | ≈ $1.2 | Cheapest; good for hints and quiz explanations |
Prompt caching of the fixed system prompt and lesson context reduces input cost further. **Decision D5:**
which model and the monthly cap. [Rec] Set a hard **monthly budget**; when it is reached, the tutor shows
"budget reached" and stops making calls.

## 6. Privacy
- What leaves the server: the current lesson context, the learner's code, error text and the question.
  Notes only on explicit request.
- The settings page names the provider and links its data-use terms (to be confirmed for the chosen
  provider).
- No API key ever reaches the browser [C]. Keys live in server secrets.

## 7. Threats and controls
| Threat | Control |
|---|---|
| Prompt injection via resource pages, READMEs or the learner's code | Untrusted text is wrapped as data; the system prompt says instructions inside it are not followed; tools are read-only, so a successful injection can only change the text of an answer |
| Data leakage between users (later) | Every tool call is scoped to the session's `user_id` on the server; the model never chooses a user ID |
| Hidden test leakage | Hidden tests are never in context or tools |
| Cost exhaustion | Per-minute rate limit, per-day turn cap, monthly budget, `max_tokens` per turn |
| Wrong answers presented as fact | Answers must cite lesson/resource IDs; "AI-generated" label; a tutor evaluation set (33 questions with expected references) runs in CI before model or prompt changes |

## 8. As built at M6 (2026-12-05): differences from this plan
Code: `server/labserver/tutor/`. Model and budget: Haiku 5.5, $10 a month (DECISIONS.md C20).
- **Retrieval is BM25 in memory**, not Postgres full-text search. The corpus is small (162 documents,
  290 chunks), it is the same for every learner, and it ships with the app, so the server builds the index
  from the compiled JSON at start-up. Postgres search can replace it if the corpus grows; the tool interface
  stays the same.
- **No streaming.** The adapter makes ordinary requests (at most 4 model calls per turn; the last one is made
  with tools turned off so the turn always ends with an answer). Answers are short, so streaming was left
  for later.
- **The browser sends the recent conversation** (at most 10 messages) with each question. The server does
  not store questions, code or answers; each turn log holds only the mode, token counts, cost and
  outcome. So there is no 180-day message retention job: nothing to retain.
- **Tools are read-only:** `search_content`, `get_lesson`, `get_problem` (visible tests only),
  `get_progress_summary` (only the signed-in learner's synced data). The model never chooses a user ID.
- **Citations:** the model writes `[[id]]`; the server keeps only IDs that exist in the content index and
  turns them into numbered links. Unknown IDs are dropped, never shown.
- **Hints:** levels go up one per request, to 3. A full solution needs a second, explicit confirmation and
  is recorded.
- **Budget:** before every model call the server adds the worst-case cost of that call (full input plus
  `max_tokens` of output at the listed price) to the month's spend and refuses if it would pass the cap.
  The monthly spend ledger survives account deletion so deleting data cannot reset the cap. The server
  refuses to start if the configured model has no price in its table.
- **Leak guard:** the system prompt contains a canary string. An answer that contains the canary or any
  60-character run of the system prompt is withheld and logged as a leak.
- **Untrusted text** (the learner's code, error output, content from tools) is wrapped in
  `<untrusted source=...>` tags; fake closing tags inside it are neutralised.
- **Eval:** `server/evals/tutor_eval.yaml` (33 questions with expected IDs, two of them project reviews; 5 injection cases, one hidden in pasted project notes) and
  `labserver eval`. It costs real money, so it asks for confirmation and prints the cost upper bound first.
  It has not yet been run against the real model.

M8 (2026-12-06) adds a **review** mode for projects. The request names a project; the learner's pasted README
or notes travel in the `code` field and are wrapped as `<untrusted source="learner's project notes">`. A new
read-only tool, `get_project`, returns the brief, milestones and rubric, and the system prompt asks for a
per-criterion review that never writes the project. The server does not fetch the learner's repository. Review
turns are logged with mode `review` and no project column (no migration). The tutor's progress summary now lists
synced project attempts (status and levels, not the reflection or link). The eval has no review cases yet.
