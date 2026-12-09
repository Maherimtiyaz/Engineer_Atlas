# IMPLEMENTATION_ROADMAP.md

Complexity: S = 1–3 days, M = 1–2 weeks, L = 2–4 weeks of focused work [A: one developer with
Claude Code]. Writing content (lessons, quizzes, problems) is the biggest cost and is estimated separately.

## 1. Existing vs proposed features
| Feature | Engineer's Atlas today [C audit] | Status for the Lab | Milestone |
|---|---|---|---|
| Learning paths / tracks | Floor & Ceiling, 11 phases | **Needs improvement** (10 career paths, stages, diagnostics) | M2 |
| Topic pages with ideas, prerequisites, links | Yes (126 topics) | **Partially implemented** (imported into lessons) | M2–M3 |
| Topic map / knowledge tree | Yes | **Not necessary for the first release** (keep in Atlas; later a path map) | later |
| Video playlists | 76, unordered items | **Partially implemented** (needs ordered videos and metadata) | M3 |
| Notes | localStorage, export/import | **Partially implemented** (move to IndexedDB, per lesson, search) | M1 |
| Progress | "mark done" in localStorage | **Implemented** (computed per path and per stage; skills and stage checks, M7) | M1/M7 |
| Daily research drop | Yes, GitHub Action | **Not necessary for the first release** (stays in Atlas) | — |
| Reading modes | Light/Paper/Night | **Implemented** (port it) | M1 |
| Search | Topic titles only | **Needs improvement** | M1 |
| Quizzes, coding problems, editor, Pyodide | None | **Implemented** (M4, M5a) | M4–M5 |
| AI tutor | None | **Implemented, not deployed** (M6) | M6 |
| Projects workflow, skill evidence | Project ideas only | **Implemented** (M7 skill evidence, M8 projects) | M7–M8 |
| Accounts, sync | None | **Implemented, not deployed** (M6; GitHub sign-in, one account) | M6 |
| Server execution | None | **Not implemented**; optional (D6) | M5b |

## 2. Milestones and acceptance criteria
**M0: Discovery and architecture (this package)**, S
- [ ] The learner approves the 10 documents and decisions D1–D6.
- [ ] The documents are committed to `Mahek Engineering/docs/`.

**M1: Application foundation**, M. **Status 2026-12-02: built; one item waits on decisions (see notes).**
- [x] `Mahek Engineering/app/` contains a React + TypeScript + Vite app with routes for all 8 sections and
  4 utilities (Practice, Projects and AI Tutor are placeholders that name their milestone).
- [x] Content pipeline: the Python validator rejects a missing ID, a cyclic prerequisite or a missing URL
  (one test each, plus duplicate IDs, unknown references, bad quiz answers, http URLs); the compiler outputs
  JSON with Markdown rendered and raw HTML disabled. 14 pytest tests.
- [x] IndexedDB learner store with an export/import round trip (test), notes and progress; import keeps the
  newer record and never duplicates. 11 Vitest tests.
- [~] CI: lint, types, pytest, Vitest and the Playwright suite all pass locally, but the workflow
  is only a proposal (`ci/lab-ci.yml`). Activating it needs `.github/workflows/`, which is outside this folder,
  so it needs approval. **No deployment yet** (decision D2). The Atlas site is unchanged.
- [~] Accessibility: axe finds no serious or critical violations on the Dashboard, a lesson page and
  My Progress in all three reading modes (Playwright). A Lighthouse score was not measured; axe is the
  check used instead. Three reading modes are available.

**M2: Learning paths and curriculum engine**, M (+ content). **Status 2026-12-03: done.**
- [x] Paths → stages → items, with one lesson shared by two paths shown once and its progress counted in
  both: the two async lessons belong to Python Backend Engineer and AI Engineer with Python. Unit test plus
  a browser test show "2 of 2" complete in both paths after one skip.
- [x] 4 MVP paths with stages and topics: Python Backend Engineer (6 stages), AI Engineer with Python (7),
  DSA and Interview Preparation (9), Software Engineering Fundamentals (4). Each has a diagnostic: 14, 15,
  13 and 12 original questions plus 3 coding tasks each. The validator enforces a minimum of 12 questions
  and 3 coding tasks, and that every question belongs to a stage of its path. Stage verdicts: Known
  (≥ 80%), Gap (40–79%), New (< 40%). Coding tasks are self-rated against a "solved when" rule until
  M5 adds automatic checking.
- [x] Continue always points to the next lesson that is not complete and whose prerequisites are
  complete. Lessons skipped as known count as complete and can be undone. 9 unit-test scenarios: fresh
  start, after completion, locked prerequisite, skipped stage, chapter expansion, all-planned path,
  duplicate within a path, a shared lesson, a finished path.
- [x] Atlas importer: `labcontent atlas-import` reads the Atlas `index.html` (unchanged) and writes
  `content/review/atlas-import.yaml`. It covers 126 topics, 113 mapped to a Lab area, 13 left for a
  decision (security, go-to-market and deep systems topics), and 1,455 links, all `unverified` and
  `decision: pending`. The compiler never reads `content/review/`.
- Note: diagnostic answers ship to the browser, which is fine for self-assessment. Tamper-proof grading
  waits for server-side checking (D6).

**M3: Video library and lesson experience**, M (+ content). **Status 2026-12-03: done, except one item that needs an API key.**
- [x] All 83 Tier 1 resources carry the full metadata: provider, URL, subject, difficulty, language,
  free status, whether free status is *confirmed* (12 still come from the research report and show "to
  confirm"), access caveats, prerequisites, quality note, last verified. Link check on 2026-12-03:
  81 of 83 ok. The 2 GitHub repositories are blocked by this session's network proxy, not broken; they
  were confirmed with `git ls-remote` and will pass in CI.
- [ ] **Blocked: needs a YouTube Data API key.** Playlists are expanded with the official API
  (`labcontent playlists`, needs `YOUTUBE_API_KEY`). Pagination is tested against a fake API with 134
  items. Not yet run on the real playlists, so the "134 items for 100 Days of ML" check is still open. Until
  then, the playlist page explains this and links to YouTube. (Reading YouTube's internal web API was
  refused as unauthorised access, correctly; only the official API is used.)
- [x] The lesson page shows all 12 parts in template order. Parts marked `not_applicable` are hidden. The
  validator requires every lesson to fill each part or list it as not applicable, and every visual to have a
  text alternative.
- [x] CS Fundamentals: 3 courses, each with free playlists and **original notes for all 28 topics** in §5
  of the brief (10 networks, 8 OS, 10 DBMS). Each note has objectives, explanation, real-world use, a
  visual with alt text, references and a 2-question quiz. 10 also have a code walkthrough, 3 an exercise.
- [~] Weekly link checker: `labcontent check-links` (tested against a local server for ok, redirect,
  broken, blocked, playlist owner mismatch) plus `ci/lab-link-check.yml`, which opens or updates an issue.
  The workflow is a proposal until it may go into `.github/workflows/`.

**M4: Practice engine and assessments**, L (+ content). **Status 2026-12-03: done.**
- [x] Quiz engine: single-answer and multi-select questions (all-or-nothing, any order), explanations
  after checking. Used by lesson quizzes and diagnostics; the validator checks both kinds. My Progress shows
  **conceptual** (latest quiz scores) and **practical** (problems solved, patterns covered) separately.
- [x] **42 original Python problems across all 13 DSA patterns** (3–4 each), plus 3 debugging challenges.
  Each has a statement, starter code, 1–2 progressive hints, a complexity target, visible examples and
  hidden tests (every problem has both). `labcontent check-problems` runs each reference solution against
  every test in a separate process with a time limit, and checks that each debugging challenge's buggy code
  really fails. **45 of 45 verified.** Reference solutions never reach the app.
- [x] Revision list with 3/7/21-day intervals for failed problems and quizzes under 80% (unit-tested
  schedule); 3 practice sheets (core patterns, interview warm-up, find the bug).
- [x] Submission history per problem (code, result, notes, date), included in export/import (store v4).
- Until M5: tests run on the learner's machine. Each problem offers a downloadable pytest file with every case.
  A test proves that file passes with the reference solution for all 42 problems (including linked-list and
  tree problems), and fails for a wrong one. The learner records the result; M5 adds in-browser Run/Check that
  records results automatically.

**M5a: Browser coding environment**, M. **Status 2026-12-04: done.**
- [x] Monaco editor (0.57.0, loaded only on problem pages, with a plain text area while it loads) with
  **Run examples** (visible cases, shows return values and printed output) and **Check all tests** (visible and
  hidden). Check records the submission automatically ("checked in the browser") and updates the revision
  list. Ctrl/Cmd+Enter runs. The downloadable pytest file stays available for learners who prefer their own editor.
- [x] Time limit 5 s: the worker is terminated and replaced. Test: `while True: pass` stops in under 7 s
  measured from the click (6 s from job start) and the next Check passes.
- [x] Exercise code cannot make network calls: inline worker inherits the page CSP, plus an API lockdown
  (`CODE_EXECUTION_SECURITY.md` §2). Playwright test: 8 attempts blocked, no request to another host.
  Packages: standard library only, from our own bundle (Pyodide 314.0.8, pinned).
- [x] Pyodide loads only on problem pages (test: none on Practice or lessons); first run under 4 s locally
  (ready in about 2.6 s). Broadband timing on the deployed site is still to be measured once D2 is decided.
- [x] Linked-list and tree problems work with the learner's own node classes; the editor and results pass
  an axe accessibility check in light and night modes.

**M5b: Server execution (only if D6 approves)**, L
- [ ] The full isolation test plan (`CODE_EXECUTION_SECURITY.md` §4) passes in CI.
- [ ] It is not reachable from the internet until a security review of the test results is signed off.

**M6: AI tutor (and the backend)**, L. **Status 2026-12-05: built and tested locally; not deployed; real
eval run pending.** Code in `server/` (see `server/README.md`).
- [ ] FastAPI service **deployed**: not done. Hosting (D2) is undecided, and deploying needs approval.
  Built: the FastAPI service, a container image (`Dockerfile`; built and run in production mode, health check
  green, non-root), and Alembic migrations on PostgreSQL 16.
  - [x] Auth (D4 → C19): GitHub OAuth, allowlist of one account ID, HttpOnly first-party session cookie,
    CSRF header plus Origin check. 14 server tests.
  - [x] Sync of learner data with a conflict list: the browser sends the version it last saw; a stale change
    is returned as a conflict and never overwrites. The My data page lists conflicts and lets the learner
    keep either side or the newer copy. Server tests plus a two-browser Playwright test.
  - [x] Export (`GET /api/me/export`) and delete (`DELETE /api/me`, typed confirmation) endpoints, with a
    Playwright test.
- [x] The tutor answers with citations (`[[lesson/resource/problem ID]]` checked against the content index;
  unknown IDs are dropped); hint levels 1–3 go up one at a time; a full solution needs a second confirmation.
  The budget cap (D5 → C20: Haiku 5.5, $10 a month) is checked against the worst-case cost before every model
  call. Tested with a fake adapter (22 tutor tests) and in the browser.
- [ ] A tutor eval of 33 questions with expected references passes ≥ 80% before launch. The eval set and
  runner are ready (`server/evals/tutor_eval.yaml`, `labserver eval`; scored by expected citations, plus 5
  injection cases that must not leak). **Not yet run against the real model**: it needs an Anthropic API key
  and spend approval (estimated well under $1).
- [x] Prompt-injection tests: instructions in a code comment and in content returned by a tool do not change
  the tool list or the system framing; content is wrapped as untrusted data; answers that contain the system
  prompt or its canary are withheld; tools the model invents do nothing. Hidden tests never reach the model.

**M7: Progress and skill assessment**, M. **Status 2026-12-05: done; projects became an evidence source with M8.**
- [x] Skill evidence comes from quizzes, problems and projects; the My Progress page shows weak skills and
  due revision. Skills are the topics in `content/tracks.yaml`; evidence is computed from lesson quizzes,
  problem submissions, diagnostics and stage checks (`app/src/lib/skills.ts`). **Projects:** the evidence
  source exists but no project data exists until M8. My Progress lists weak skills (under 60%) with the next
  lessons and problems for each, a table of every skill with its evidence, and the revision items due today.
- [x] Stage gates use the pass rules. A stage names a `gate` (a `stage_gate` assessment) whose `pass_rule`
  asks for a minimum question score and/or a number of the stage's problems solved; the validator refuses a
  rule that cannot be met. A stage is complete only when its lessons are complete and its gate is passed.
  11 gates: one async-Python check (8 questions, 75%) shared by the Backend and AI paths, and 9 problem
  checks for the DSA stages. Browser tests cover a failed then passed check, a shared check counting on both
  paths, a problem check, weak skills on My Progress, and axe in light and night modes.

**M8: Projects and capstones**, M (+ content). **Status 2026-12-06: done (tutor review not yet tried on the real
model; see M6).**
- [x] At least 8 project briefs (one per category in §4 of the brief) with milestones and rubrics:
  `content/projects/*.yaml`, one per projects-track category (Python, Backend, AI applications, machine learning,
  RAG, agents, production engineering, security-focused AI), two of them capstones. Each has a brief, at least 3 milestones with "done when" checks, at
  least 4 rubric criteria with four levels (Not yet, Partly, Meets, Exceeds), stretch goals, and only resources
  already in the catalogue. The validator checks all of this and that every listed skill is assessed by a
  criterion.
- [x] Self-assessment; repo link. The project page (`#/projects/<id>`) records milestones, a level per
  criterion, an https-only repository link and a reflection in the browser (`projectAttempts`, synced). A
  project can be marked complete only with every milestone ticked, every criterion assessed and a link. A
  completed project's self-assessment counts as skill evidence; reopening it takes it out. The Backend and AI
  capstone stages are now project stages and complete with their project.
- [x] Optional tutor review: with the server, the learner pastes a README or design notes; the tutor reads the
  project's rubric (`get_project` tool) and reviews the pasted text per criterion. The pasted text is wrapped
  as untrusted; the server never fetches the repository. Tested with the scripted model only.

**M9: Security verification and deployment**, M. **Status 2026-12-06: verification done; deployment not done
(D2 open, and it needs approval).**
- [x] Threat model reviewed against the build: `docs/SECURITY_REVIEW.md`, every threat with its control and the
  test that proves it, and the open items.
- [x] Dependency audit clean: `npm audit` 0 (DOMPurify pinned to 3.5.0 through an override; it came in with
  Monaco), `pip-audit` clean for the server and the content tool. Both added to the proposed CI.
- [x] CSP and security headers verified: the server sends the built page's CSP as a header plus
  `frame-ancestors 'none'`, a lockdown policy on the API, HSTS in production, COOP/CORP, `X-Frame-Options`,
  `Permissions-Policy`, no `server` header; bodies over 8 MB are refused. Server and browser tests.
- [x] Backups and a tested restore: `labserver backup` and `labserver restore` (hash check, empty target only,
  row counts compared); round trip tested on every server test run.
- [x] Incident and cost-alert runbook: `docs/RUNBOOK.md`. The server logs `COST ALERT` at 50, 80 and 100% of
  the monthly cap; `labserver spend` shows spend per month.
- [ ] Deployment: waits for D2 (host) and approval.

**Content writing (runs in parallel).** Status 2026-12-07:
- [x] Python Backend Engineer, stage "FastAPI and REST": course `course.backend.fastapi` with three lessons
  (path operations; REST methods, status codes and errors; dependencies and testing with TestClient) and an
  8-question stage check, `assessment.gate.fastapi-rest`. Every code sample was run against FastAPI 0.165.1.
  The only reference is the FastAPI tutorial, plus the pytest docs for testing; both were already in the catalogue and link-checked.
- [x] Python Backend Engineer, stage "PostgreSQL and data" (2026-12-08): course `course.backend.data` with three
  new lessons (SQL from Python with psycopg: parameters and transactions; models and queries with the
  SQLAlchemy ORM, including N+1 and `selectinload`; a session per request in FastAPI, constraint errors as 409,
  tests against a separate database). The stage reuses the CS Fundamentals notes on ACID and indexes, and has
  an 8-question stage check, `assessment.gate.postgres-data`. Every code sample and exercise claim was run
  against PostgreSQL 16 with psycopg 3.3.9, SQLAlchemy 2.1.10 and FastAPI 0.165.1. References are the
  PostgreSQL tutorial, the SQLAlchemy 2.0 tutorial and the FastAPI tutorial, all already link-checked.
- [x] Fixes (2026-12-08): on a phone the header used to wrap into about five rows; each nav row now stays on one line and scrolls
  sideways (three rows in total). The home page counted 45 "practice problems" while My Progress counted 42;
  the home page now lists 42 problems to solve and 3 debugging challenges, and My Progress says that
  debugging challenges are not counted.
- [x] All remaining planned stages (2026-12-09), each with three new lessons, a course and an 8-question
  stage check (pass mark 75%):
  - Python Backend Engineer: "Auth, testing and background jobs" (password hashing and signed tokens;
    authorization, 401 vs 403 and owner checks; BackgroundTasks and an idempotent Redis queue) and "Deploy
    and observe" (a container image; CI with GitHub Actions; logs, health checks and metrics; it also reuses
    the CS note on load balancers).
  - AI Engineer with Python: "LLM fundamentals and model APIs", "Prompting and structured output",
    "Embeddings, vector databases and RAG", "Tools, agents and MCP" and "Evaluation, observability and memory".
  - Software Engineering Fundamentals: "Linux and the shell", "Git and GitHub", "Testing" and "Debugging and
    tooling".
  Code samples, commands and exercise claims were run locally (PostgreSQL 16, Redis, Docker, git, pytest,
  ruff, mypy, the MCP SDK). What was not run is stated in the lessons: no real model API call was made (there is no
  API key), so model calls were tested against a mocked transport and replies are described, never shown as
  real; GitHub web steps are described, not run. Reference section names in notes were written from
  knowledge, not re-fetched. Only catalogued, link-checked resources are used.
- [x] DSA and Interview Preparation (2026-12-09): one lesson per pattern (13) plus "Solving unseen problems" for the
  mixed stage, wired into the 9 stages with one course each. Each lesson teaches its pattern on a worked example
  that is not one of the Practice problems, compares it with a brute force, and ends with a "Practise it" list of the
  stage's problems without solutions. All walkthrough programs and exercise claims were run. A stage is now complete
  when its lessons are done and its problem check is passed.
- [x] Two new paths (2026-12-09), each with 5 stages of 3 lessons, an 8-question stage check per stage and a
  diagnostic (at least 12 questions and 3 design tasks):
  - System Design: Requirements and estimation; APIs and data; Caching, queues and scaling; Reliability and
    observability; Case studies (URL shortener, news feed, chat). Each walkthrough is a runnable Python model
    (capacity estimates, an LRU/TTL cache, an idempotent queue consumer, consistent hashing, retries with jitter
    and a circuit breaker, quorum reads and writes, a token-bucket limiter), and every number in a lesson comes
    from that code or is labelled as an assumption.
  - Low-Level Design: Objects and modelling; SOLID principles; Design patterns; Class diagrams and modelling;
    Design exercises (parking lot, ticket booking, vending machine), all in runnable, tested Python.
  Known issue: the e2e check that the first Python run takes under 4 s
  is borderline on a loaded 4-core machine (3.0 to 4.0 s measured both before and after this content).
- [x] The last four paths (2026-12-09), each stage with lessons, an 8-question stage check, and a diagnostic per path:
  - Machine Learning Engineer: Maths for ML; NumPy, Pandas and data analysis; Classical ML with scikit-learn;
    Deep learning with PyTorch; NLP and language models (15 new lessons); the capstone stage keeps its project.
  - Production AI Engineer: Model serving; MLOps and LLMOps; Evaluation, monitoring and guardrails; Cost and
    latency (12 new lessons, reusing the deploy, CI and evals lessons where they fit); capstone project.
  - DevOps Foundations: Linux for operations; Docker; CI/CD with GitHub Actions; Cloud basics; Monitoring and
    logging (15 new lessons, reusing the shell, containerise, CI and observability lessons).
  - AI Security Engineer: Web security fundamentals; OWASP Top 10 hands-on; LLM security; Agent security
    (12 new lessons, reusing the auth and agent-loop lessons); capstone project.
  Walkthrough code was run here (scikit-learn, PyTorch on CPU, MLflow, FastAPI, Docker, Prometheus, actionlint).
  Not run, and said so in the lessons: real model API calls (mocked; no key), Hugging Face model downloads
  (blocked), cloud CLI and infrastructure-as-code commands (no account), systemctl/journalctl (no systemd), GitHub
  Actions on GitHub itself, and browser-only behaviour stated from the specifications. Cloud prices and SLO inputs are
  labelled assumptions. The validator now rejects a lesson objective or topic that YAML parsed as a mapping.
  All 10 planned paths are now built.
- [x] Advanced stages (2026-12-09): every path gains an "Advanced" stage of 3 lessons (50-70 min each) in a course
  marked `level: advanced`, with an 8-question stage check, and each path diagnostic gains 2 questions on it. The stage
  sits before the capstone (or before DSA's timed practice), otherwise at the end. Lesson pages show an "Advanced" pill;
  the validator checks course levels. Topics: PostgreSQL performance, locking and resilient APIs; hybrid retrieval,
  multi-agent orchestration, fine-tuning vs RAG; tries, union-find, intervals, Fenwick and segment trees; git bisect and
  history surgery, profiling, packaging and strict typing; gradient boosting, calibration, transfer learning;
  quantisation and ONNX, async inference queues, OpenTelemetry; Kubernetes, release strategies, supply-chain security;
  consensus, sagas, event-driven streams; concurrency, DDD and hexagonal architecture, legacy refactoring; STRIDE,
  applied cryptography, secure development lifecycle. Walkthroughs were run here (PostgreSQL, Redis, PyTorch on CPU,
  onnxruntime, OpenTelemetry SDK, pip-audit, bandit); not run and said so in the lessons: real model calls, a
  Kubernetes cluster (manifests checked against a schema only), image scanning and signing, GitHub Actions on GitHub.
  The existing lessons stay the intermediate core, matching the learner profile.
- Still planned: more topics that the advanced lessons asked for (for example Idempotency, Rate limiting, Kubernetes,
  Threat modelling, Cryptography) so they can be tagged precisely.

## 3. MVP
M1 + M2 + M3 + M4 + M5a: static, $0/month. See `PRODUCT_REQUIREMENTS.md` §5.

## 4. Order and dependencies
```mermaid
flowchart LR
  M0 --> M1 --> M2 --> M3 --> M4 --> M5a --> M6 --> M7 --> M8 --> M9
  M2 -.content writing in parallel.-> M3 & M4 & M8
  M5a -.only if D6.-> M5b --> M9
```

## 5. Cost assumptions [A — verify provider prices at the time]
| Item | M1–M5 | M6+ |
|---|---|---|
| Static hosting | $0 (GitHub Pages on a **public** repo; Pages on a private repo needs a paid plan) | $0 |
| Backend container | — | $0–7/month |
| Postgres | — | $0 on a free tier (limits: storage, inactivity pausing; check the plan) |
| AI tutor | — | $1–45/month depending on model (`AI_TUTOR_DESIGN.md` §5) |
| Server execution host | — | $5–20/month, only if D6 |

## 6. Technical risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Content writing takes far longer than the code | High | High | MVP covers 4 paths; reuse Atlas content; lessons can link to strong resources instead of re-explaining |
| Resource links break or become paid | High | Medium | Weekly checker; store IDs; alternatives per lesson |
| Pyodide limits (packages, speed) | Medium | Medium | Pick exercises that fit; mode B as a later option |
| Scope creep into a full LMS | Medium | High | Out-of-scope list; every new feature maps to a requirement ID |
| Tutor cost or quality | Medium | Medium | Budget cap; eval set; cheaper model for hints |
| Public repo exposes personal data | Medium | High | Learner data never in Git; CI guard; decide on `study/` (D7) |
| Generator sources lost (the existing site) | Medium | High | Move into the repo (open question Q2) |
| Sandbox escape (mode B) | Low if tested | Critical | gVisor/Firecracker, separate host, test plan, not public until it passes |

## 7. Open decisions requiring approval
| ID | Decision | Recommendation |
|---|---|---|
| D1 | Product name and relationship to Engineer's Atlas | "Mahek's Engineering Lab" as the new app; Atlas stays live and unchanged; revisit merging after the MVP |
| D2 | Where the app lives and deploys | Code in `Mahek Engineering/app/`; deploy to its own Pages path or a separate repo so Atlas is never overwritten |
| D3 | Architecture option | **B** |
| D4 | Backend host, database, auth (needed by M6) | **Decided 2026-12-05 (C19): GitHub sign-in, one allowed account.** Database: PostgreSQL. The host is part of D2 and still open |
| D5 | Tutor model and monthly budget; D5b embeddings provider (only if needed) | **Decided 2026-12-05 (C20): Haiku 5.5, $10/month cap.** No embeddings: BM25 keyword retrieval |
| D6 | Server-side execution in the first release? | **No.** Revisit after M5a |
| D7 | `study/` personal journal in a public repo | Move to a private repo, or keep out of the Lab entirely |
| D8 | MVP paths | Python Backend, AI Engineer, DSA & Interview, Software Engineering Fundamentals |
| D9 | Content language mix | English lessons; Hindi (CampusX, Chai aur Code) and English resources side by side |
