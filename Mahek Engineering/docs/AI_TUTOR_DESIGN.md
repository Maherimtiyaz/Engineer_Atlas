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
| Wrong answers presented as fact | Answers must cite lesson/resource IDs; "AI-generated" label; a tutor evaluation set (30 questions with expected references) runs in CI before model or prompt changes |
