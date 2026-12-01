<!-- Drafted 2026-12-01 by the morning task; the learner did Day 1 on 12-01, so use this for Day 2. Update dates and the "Tomorrow" line. -->
## 💻 Backend + AI Engineering — Week 1 Day 2 (180 min)

**What we are doing:** two tracks in parallel every day (see `study/roadmap.md`). Yesterday you
built HTTP by hand, moved to FastAPI and started a Notes API with create and read; on the AI side
you made your first Claude call and saw that your `history` list is the model's only memory.
**Today the backend finishes CRUD:** update, delete, search, paging, and validation, so bad input
is rejected before your code runs. **The AI track learns what each request parameter does:**
models, `max_tokens`, stop sequences, system prompts, then streaming, tokens and cost in `chat.py`.

| Time | Block | What to do |
|---|---|---|
| 20 min | DSA | **LeetCode 1: Two Sum** on your platform. First the nested-loop version (O(n²)), then one pass with a dict that maps value → index (O(n)). Stuck after 10 min? NeetCode: https://www.youtube.com/watch?v=KLlXCFG5TnA |
| 80 min | Backend build | Notes API: update, delete, query parameters and validation (steps below). No lecture: optional refresh only, Sriniously S7 Serialization and S9 Validation. |
| 30 min | AI lessons | Anthropic *API fundamentals* **03 Models**, **04 Parameters**, **05 Streaming**: https://github.com/anthropics/courses/tree/master/anthropic_api_fundamentals — read them (run the cells if you use Jupyter). The notebooks use older model names; use `claude-opus-5-5` wherever they name a model. |
| 40 min | AI build | Parameter experiments, then streaming + tokens + cost in `chat.py` (steps below) |
| 10 min | Wrap-up | Notes; commit both builds |

### Backend build (80 min) — full CRUD with validation
Code (tested): `study/projects/notes-api/` (https://github.com/Maherimtiyaz/Engineer_Atlas/tree/main/study/projects/notes-api). Type it into your own `week1/backend/notes_api.py`, extending yesterday's file. Do not paste.

1. **Split the models** (10 min). Three Pydantic classes:
   - `NoteIn`: what the client sends. `title` must be 1–100 characters, `body` at most 5,000 (`Field(min_length=1, max_length=100)`).
   - `NoteUpdate`: every field optional, for PATCH.
   - `Note(NoteIn)`: adds `id`, for what the server returns.
2. **Add a helper `get_or_404`** (5 min) and use it in every route that takes a `note_id`, so the "not found" rule lives in one place.
3. **Add update and delete** (20 min):
   - `PUT /notes/{note_id}` replaces the whole note.
   - `PATCH /notes/{note_id}` changes only the fields sent. Use `data.model_dump(exclude_unset=True)`, then `note.model_copy(update=changes)`.
   - `DELETE /notes/{note_id}` returns **204** with no body.
4. **Add query parameters to `GET /notes`** (15 min):
   - `q` searches title and body, case-insensitive.
   - `limit` is checked with `Query(default=10, ge=1, le=100)`.
   - `offset` is checked with `Query(default=0, ge=0)`.
   - Path parameters pick *one* resource (`/notes/3`); query parameters filter or page a *list* (`/notes?q=sql&limit=5`).
5. **Run it**: `fastapi dev notes_api.py`, open http://localhost:8000/docs and try every route. Then run the check script: `python check_notes_api.py`. Expected output:
   ```
   POST   /notes         201 {'title': 'HTTP', 'body': 'methods, paths, status codes', 'id': 1}
   GET    /notes?q=valid 200 ['Pydantic']
   GET    /notes?limit=2 200 ['HTTP', 'Pydantic']
   PATCH  /notes/1       200 {'title': 'HTTP', 'body': 'updated body', 'id': 1}
   PUT    /notes/2       200 {'title': 'Pydantic v2', 'body': '', 'id': 2}
   DELETE /notes/3       204
   GET    /notes/3       404 {'detail': 'note 3 not found'}
   POST   empty title    422 String should have at least 1 character
   GET    /notes?limit=0 422 Input should be greater than or equal to 1
   ```
6. **Break it on purpose** (10 min):
   - Remove `min_length=1` and post `{"title": ""}`: it is now accepted (201). Put the rule back.
   - Send `limit=abc` in `/docs`: 422, because FastAPI converts and checks types for you.
   - Write down the difference: 400 = "your request is malformed"; 422 = "well-formed JSON, but it breaks the rules".
7. **Commit** (5 min): `git add week1/backend && git commit -m "W1D2: Notes API CRUD, search, paging, validation"`.

**If it breaks:**
- `ModuleNotFoundError: fastapi` means you need `pip install "fastapi[standard]"` (inside your virtual environment).
- `check_notes_api.py` must be in the same folder as `notes_api.py`.
- PATCH wiping fields you didn't send means you forgot `exclude_unset=True`.

**GitHub repo to study:** https://github.com/fastapi/full-stack-fastapi-template — open `backend/app/api/routes/items.py` and compare its CRUD routes with yours. It uses a real database; yours will too in week 3.

### AI build (40 min) — parameters, then streaming and cost
Code (tested): `study/projects/chat-cli/` (`params.py`, `chat.py`).
1. **Type and run `params.py`** (15 min): `python params.py`. It runs four experiments and prints `stop_reason` for each:
   1. A normal call ends with `end_turn`.
   2. `max_tokens=15` cuts the answer off: `max_tokens`.
   3. `stop_sequences=["3."]` stops when the model writes "3.": `stop_sequence`.
   4. A system prompt changes the style of the answer.

   The answers will vary, but each `stop_reason` should match. Rule: **in real code, always check `stop_reason`**. A `max_tokens` reply is an incomplete answer.
2. **Add streaming to `chat.py`** (10 min): replace `client.messages.create(...)` with `with client.messages.stream(...) as stream:`. Print each piece from `stream.text_stream` with `end="", flush=True`, then take `stream.get_final_message()` to store in `history`. The answer now appears word by word instead of all at once.
3. **Add tokens and cost** (10 min): after each turn, read `reply.usage.input_tokens` and `output_tokens`. Multiply each by the price per million tokens (`PRICE_IN`, `PRICE_OUT` at the top of `chat.py`) and print the turn's cost and a running total.
4. **Watch the cost grow** (5 min): have a 6-turn conversation and write down `input_tokens` for each turn. It rises every turn, because you resend the whole history each time. This is why long chats get expensive.
5. Commit to `week1/ai/`.

**If it breaks:**
- `401` means `ANTHROPIC_API_KEY` is not set in this terminal.
- `404 model not found` means you copied an old model name from a notebook; use `claude-opus-5-5`.
- `stop_reason=max_tokens` on normal questions means your `max_tokens` is too small for the answer.

### Notes to save
```
# Week 1 Day 2 — CRUD + validation; request parameters
Date: 2026-12-01

## Backend
- CRUD = Create (POST), Read (GET), Update (PUT replaces / PATCH changes
  some fields), Delete (DELETE -> 204 No Content).
- Path parameter picks one resource: /notes/3
  Query parameter filters or pages a list: /notes?q=sql&limit=5&offset=0
- Validation lives in the Pydantic model / Query(): the request is
  rejected with 422 before my function runs.
- 400 = malformed request; 404 = no such resource; 422 = valid JSON that
  breaks the rules.
- PATCH: model_dump(exclude_unset=True) = only the fields the client sent.

## AI
- model: which Claude; max_tokens: hard cap on the reply length.
- stop_reason: end_turn (finished) | max_tokens (cut off) |
  stop_sequence (hit one of my stop strings).
- system prompt: instructions that apply to the whole conversation.
- Streaming: same answer, delivered in pieces as it is generated.
- Cost per turn = in_tokens × price_in + out_tokens × price_out (per 1M).
- input_tokens per turn in my 6-turn chat: __ __ __ __ __ __

## DSA
LeetCode 1 Two Sum: dict value -> index, one pass, O(n). Solved? ___

## Questions
-
```
**Tomorrow (Day 3):** Backend: error handling and a cleaner layout (an `APIRouter` for notes, custom error responses) plus your first pytest tests with `TestClient`. AI: save and reload a chat as a JSON file, and retry on overloaded or network errors. DSA: LeetCode 49 Group Anagrams.

**Reference for later** (not for today):
- FastAPI tutorial: query parameters and string validations — FastAPI docs: https://fastapi.tiangolo.com/tutorial/query-params-str-validations/
- Messages API reference (parameters and stop_reason) — Anthropic docs: https://docs.anthropic.com/en/api/messages
