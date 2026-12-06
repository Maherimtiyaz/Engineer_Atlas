# CURRICULUM_ARCHITECTURE.md

## 1. Structure
```
Track (subject area: Python, AI Engineering, Databases, …)            ← "Popular Topics" categories
 └─ Topic (e.g. "RAG", "Indexing")                                     ← tags lessons; drives search
Course (e.g. "RAG in practice")  ─ belongs to one Track
 └─ Chapter
     └─ Lesson  (video | text | note | exercise; the 12-part template)
          ├─ uses Resources (ordered, many-to-many)
          ├─ has Exercises / Coding problems / Quiz
          └─ teaches Skills
Learning Path (career roadmap)
 └─ Stage (Foundations, Core, Advanced, Capstone)
     └─ Stage items → Course | Chapter | Lesson | Assessment | Project   (references, never copies)
```
[Rec] **Content lives in Git as files**, one YAML/Markdown file per course and lesson. A build step
validates and compiles it to static JSON. Paths **reference** lessons by ID, so a lesson shared by
several paths exists once (F2).

## 2. The 10 paths [C: §7] and their stages [Rec]
| Path | Stages | MVP? |
|---|---|---|
| Python Backend Engineer | Advanced Python → FastAPI & REST → PostgreSQL & data → Auth, testing, background jobs → Deploy & observe → Capstone API | **Yes** |
| AI Engineer with Python | LLM fundamentals & APIs → Prompting & structured output → Embeddings, vector DBs, RAG → Tools, agents, MCP, LangGraph → Evals, observability, memory → Capstone | **Yes** |
| DSA and Interview Preparation | 13 patterns in order (arrays → DP) → mixed sets → timed mocks | **Yes** |
| Software Engineering Fundamentals | Linux & shell → Git & GitHub → Testing → Debugging & tooling | **Yes** |
| Machine Learning Engineer | Math & stats → NumPy/Pandas/EDA → Classical ML → Deep learning & PyTorch → NLP & Transformers | M2+ |
| Production AI Engineer | Serving → MLOps/LLMOps → Evals & guardrails → Cost & latency → Capstone | M2+ |
| DevOps Foundations | Linux → Docker → CI/CD & GitHub Actions → Cloud basics → Monitoring & logging | M2+ |
| Low-Level Design | OOP → SOLID → Patterns → UML → Design exercises | M2+ |
| System Design | Requirements & estimation → APIs & data → Caching, queues, scaling → Reliability & observability → Case studies | M2+ |
| AI Security Engineer | Web security (PortSwigger) → OWASP Top 10 & Juice Shop → LLM Top 10 & prompt injection → Secure agents & tools → Capstone red-team report | M2+ |

Because the learner is intermediate [C], every path starts with a **diagnostic** and its
Foundations stage is skippable per lesson.

**Overlap is intentional.** For example, "Async programming" sits in Python Backend, AI Engineer and
Production AI, and "PostgreSQL indexing" sits in Backend, Databases and System Design.

## 3. Popular Topics and CS Fundamentals [C: §4, §5]
All 10 categories from the brief become Tracks. Their topic lists become Topic tags, with no change in
wording. CS Fundamentals is three Courses (Computer Networks, Operating Systems, DBMS) built around the
verified playlists in `RESOURCE_CATALOGUE.md` §3 plus original notes.

## 4. How the existing Engineer's Atlas curriculum fits [C audit + Rec]
| Atlas today | New structure | Action |
|---|---|---|
| 29 chapters / 126 topics with `ideas`, `why`, `pre`, `mins` | Topics + Lessons (`ideas` → objectives, `why` → real-world application, `pre` → prerequisites) | Importer script; manual review per topic |
| `lectures/papers/reads/repos/projects` links (about 1,700) | Resources, linked to lessons | Import with `last_verified=null`; re-verify before showing them |
| 76 playlists with `section` and `topics` | Video Courses (`resource` of type playlist) | Import; videos expanded in their original order |
| Floor/Ceiling tracks | Path variants: a stage item can be marked *ceiling* (optional depth) | Keep the concept |
| Notes (localStorage, per topic) | `note` records (local first) | One-time import from the Atlas export JSON |
| Non-Python content (e.g. CUDA, Rust mentions) | Not a learner track [C] | Keep as reference reading only |

## 5. Gaps against the brief [C audit vs §4]
- **New:** Low-Level Design (Atlas has none); an AI Security path; DSA by 13 patterns (Atlas has
  1 topic); Python depth (Atlas has 1 Python topic; the brief lists 10 sub-topics); a
  Statistics/NumPy/Pandas block; quizzes and exercises for every lesson (Atlas has none).
- **Missing prerequisites to add explicitly:** Python → NumPy → Pandas → EDA; Linear algebra and
  probability → ML; SQL → indexing → transactions; HTTP → REST → auth; embeddings → vector DB → RAG;
  tool calling → agents → MCP → multi-agent.
- **Recently changing material:** LangChain, LangGraph and MCP change quickly. Lessons in these areas
  carry a `review_by` date (6 months).

## 6. Lesson template (12 parts) [C: §8]
`objectives`, `prerequisites` (lesson IDs), `explanation` (original Markdown), `real_world`, `visual`
(optional diagram), `references` (resource IDs with an optional start time), `walkthrough` (code),
`guided_exercise`, `independent_exercise`, `quiz` (question IDs), `assignment`, `completion`
(machine-checkable rules, e.g. `quiz>=80% and exercise passed`).

## 7. Skills and stage gates (as built at M7, 2026-12-05) [Rec]
- **Skills are topics.** A skill is a topic from `content/tracks.yaml`. Lessons carry `topics`, every problem's
  `pattern` is a DSA topic, and every stage lists `topics`, so no separate skill list is authored.
- **Evidence** (computed in the app, never stored): the latest lesson quiz score counts for the lesson's
  topics; the latest submission of a problem counts for its pattern (passed 1, partly 0.5, failed 0); the
  latest diagnostic and stage-check scores count for the stage's topics; a completed project counts for each
  rubric criterion's skill (§8). A skill's level is
  the mean of its evidence: **strong ≥ 80%, developing ≥ 60%, weak < 60%**; no evidence means "not tested",
  never weak.
- **Stage gates.** A stage may name `gate: <assessment id>`. The gate is a `stage_gate` assessment with a
  `pass_rule`:
  ```yaml
  pass_rule:
    min_score: 0.75          # fraction of the gate's questions answered correctly (needs >= 5 questions)
    min_problems_solved: 3   # solve problems whose pattern is one of the stage's topics
  ```
  Either or both may be given. One gate can serve several stages (the async check is used by the Backend and
  AI paths). Gates have no self-rated coding tasks: practical skill comes from the stage's problems. A
  problem counts as solved with a passing in-browser check or a self-reported pass from the learner's own
  test run, the same rule Practice uses.
- **Stage completion:** every lesson in the stage complete (done, or skipped as known after a diagnostic) and
  the gate, if any, passed. Skipping lessons never passes a gate.

## 8. Projects (as built at M8, 2026-12-06) [Rec]
- **Briefs** live in `content/projects/<name>.yaml`: `id`, `title`, `category` (a topic of the projects
  track), `capstone`, `level`, `est_hours`, `summary`, `skills` (topics), `prerequisites` (lesson IDs),
  `resources` (catalogue IDs only), `brief` (Markdown), `milestones` (at least 3, each with `tasks` and
  `done_when`), `rubric` (at least 4 criteria, each with a `skill` and text for exactly the levels Not yet,
  Partly, Meets, Exceeds) and `stretch`. Every listed skill must be assessed by a criterion.
- **Stages** can list projects as items (`{type: project, ref: <project id>}`). A stage is complete when its
  lessons are complete, its projects are marked complete and its gate, if any, is passed. The Backend and AI
  capstone stages are project stages.
- **Evidence:** only a project marked complete counts. Each assessed criterion is one piece of evidence for its
  skill: Not yet 0, Partly 0.5, Meets 0.8, Exceeds 1, so "Meets" on everything reads as strong.
- **The learner builds in their own repository.** The Lab stores the link (https only), milestones, the
  self-assessment and a reflection; it never fetches or runs the repository.