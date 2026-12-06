# Decisions, assumptions and open questions

Labels: **confirmed** = stated by the learner, with the source; **assumption** = mine, needs confirmation.

## Confirmed decisions (the learner's own words)
Sources: `inputs/brief-repository-audit-2026-12-02.md` (A), `inputs/brief-phase0-reconciliation-2026-12-02.md` (P),
and the instructions that created this folder (M, 2026-12-02).

### Product
| # | Decision | Source |
|---|---|---|
| C1 | The product is a browser-based, structured engineering learning platform named Engineering Atlas, built in the existing repository. | A |
| C2 | Content areas: Python and backend engineering; AI and ML; production AI and agent engineering; DevOps and developer tools; cybersecurity and AI security; databases and CS fundamentals; DSA, low-level design and system design. | A |
| C3 | Features: video courses, curated resources, projects, quizzes, coding practice, notes, progress tracking, an AI learning tutor, a browser-based Python coding environment. | A |
| C4 | Serves one learner first; the architecture should allow more users later without unnecessary complexity. | A |
| C5 | Python is the primary learning language. No Java, Go, JavaScript, TypeScript or Rust learner tracks. TypeScript is allowed for platform code if the architecture warrants it. | A |
| C6 | Do not rename the product, repository or existing modules without approval. | A |

### Process and sources
| # | Decision | Source |
|---|---|---|
| C7 | Priority of sources: the learner's explicit decisions > the repository audit (evidence) > the original Phase 0 prompt (vision) > the Deep Research report (candidates, verify before import). | P |
| C8 | Neither the original architecture proposal nor the research report is automatically correct. | P |
| C9 | Preserve existing functionality where technically reasonable; evolve rather than rebuild. No complete rewrite without strong evidence. | P |
| C10 | CampusX and Chai aur Code stay important providers where appropriate, but the platform must not depend on them alone. | P |
| C11 | Prefer genuinely free, high-quality resources: universities, official docs, reputable educators, open source, practical labs. | P |
| C12 | Do not import or redistribute copyrighted course content; store links and permitted metadata only. Preserve the original order of verified playlists. | P |
| C13 | Compare at least: (A) improve the static app, (B) static/local-first frontend plus a small backend only when needed, (C) Next.js + FastAPI + PostgreSQL. Recommend the least complex architecture that fully supports the product. | P |
| C14 | Never compromise code-execution isolation; never expose model API keys in the browser. | P |

### Workspace
| # | Decision | Source |
|---|---|---|
| C15 | All new work lives in `Mahek Engineering/`. Nothing outside it is modified: `index.html`, website files, curriculum data, scripts and generator, `study/`, workflows. | M |
| C16 | Do not touch `D:\claude\atlas-build` (the learner's local copy of the recovered build sources). | M |
| C17 | No commit, push, deploy or Git history change without explicit approval. | M |

### Phase 0 approvals
| # | Decision | Source |
|---|---|---|
| C18 | **Option B approved**: static, local-first app; FastAPI + PostgreSQL added at M6; no Next.js, Redis or microservices until a measured need. The Phase 0 docs are saved in `docs/`. M1 starts. | Learner, 2026-12-02 |

### M6 decisions
| # | Decision | Source |
|---|---|---|
| C19 | **D4 sign-in: GitHub.** The server signs in with GitHub OAuth and accepts only the GitHub account IDs in `LAB_ALLOWED_GITHUB_IDS` (one account). The session is a secure, HttpOnly, first-party cookie. The GitHub token is discarded after the account ID is read. | Learner, 2026-12-05 |
| C20 | **D5 tutor model and budget: Claude Haiku 5.5 (`claude-haiku-5-5`), hard cap $10 a month.** The server checks the worst-case cost before every model call and refuses once the month's spend would pass the cap. | Learner, 2026-12-05 |

### Working defaults until decided (from `docs/IMPLEMENTATION_ROADMAP.md` §7)
D1 working name "Mahek's Engineering Lab", a new app beside Engineer's Atlas · D2 code in `app/`,
`content/`, `tools/` and `server/` inside this folder; **where the server is hosted is still open, so
nothing is deployed** · D4 and D5 decided (C19, C20) · D6–D9 open.

## Assumptions (need confirmation)
| # | Assumption | Why it matters |
|---|---|---|
| S1 | "Engineering Atlas" (the learner's name), `Engineer_Atlas` (the repository) and "Engineer's Atlas" (the live site title) are the same product. | Naming must not change without approval (C6). |
| S2 | `Mahek Engineering/` will hold the Phase 0 planning package first; whether it later holds new application code is not decided. | Decides the folder layout and whether code ever leaves this folder. |
| S3 | The existing curriculum (29 chapters, 126 topics, about 1,700 links) is the baseline to evolve, not to replace. | Follows C9, but the research report may change the structure. |
| S4 | The generator recovered in this session is the authoritative build source for the current `index.html`. | Evidence: byte-identical output. It hasn't been re-run, by rule. |
| S5 | M7 thresholds chosen by the assistant, to confirm or change: a skill is strong at 80% or more and weak under 60%; the async stage check passes at 75% (6 of 8); DSA stage checks need 3 solved problems (2 for one-topic stages, 5 for the mixed stage); a self-reported pass counts as solved, as in Practice. | They decide when a stage is complete and what My Progress calls weak. Each is one value in `app/src/lib/skills.ts` or in a gate file. |
| S6 | M8 choices by the assistant, to confirm or change: a project counts as skill evidence only once marked complete; rubric levels score Not yet 0, Partly 0.5, Meets 0.8, Exceeds 1; completion needs every milestone ticked, every criterion self-assessed and an https repository link; the Backend and AI capstone stages are the bookmarks API and the RAG project. | They decide what a project is worth on My Progress and when a capstone stage is complete. The scores are `LEVEL_SCORE` in `app/src/lib/projects.ts`. |
| S7 | M9 choices by the assistant, to confirm or change: DOMPurify pinned to 3.5.0 with an npm override (Monaco ships an affected version and the app does not use it directly); request bodies over 8 MB refused; cost alerts logged at 50, 80 and 100% of the cap; backups weekly and before migrations, restore drill monthly. | The override must be removed when Monaco ships a fixed DOMPurify. The others are one constant each (`server/labserver/app.py`, `tutor/service.py`) or a line in `docs/RUNBOOK.md`. |

## Open questions
| # | Question | Blocks |
|---|---|---|
| Q1 | ~~Provide the Phase 0 requirements and the Deep Research report.~~ Resolved 2026-12-02: both saved in `inputs/`. | — |
| Q2 | May the recovered generator sources be brought into the repository? If yes, where: inside `Mahek Engineering/` (which C15 now implies) or at the repository root? | P0 risk fix |
| Q3 | The `study/` journal (daily logs, personal notes, Islamic studies notes) is in a public repository. Keep it, make it private, or connect it to the site? | Privacy, data model |
| Q4 | Is a small backend host acceptable for the AI tutor and sync? Which provider, and what monthly AI budget? Partly resolved 2026-12-05: budget $10 a month (C20). **The hosting provider is still open (D2), so the M6 server is built and tested but not deployed.** | M6 deployment |
| Q5 | ~~Is "no login, single learner, export/import" acceptable until a second user exists?~~ Resolved 2026-12-05: the static app still needs no login; the server uses GitHub sign-in for one allowed account (C19). | — |
| Q6 | Should Engineering Atlas keep sharing its engine with the Islamic Studies Atlas? | Generator design |
| Q7 | Keep plain JavaScript for the frontend, or adopt TypeScript or a framework once the interactive features start? | Technology choice |
| Q8 | Should the daily-drop bot and the morning-plan session keep pushing straight to `main`, or open pull requests? | CI and review process |
| Q10 | 13 Atlas topics have no Lab area: 3 security topics (OWASP Top 10, secrets and supply chain, threat modelling → the AI Security Engineer path?), 5 go-to-market topics (out of scope?), 5 deep-systems topics (reference only?). Note: authn/authz were mapped to Backend. | M3 content review |
| Q11 | A **YouTube Data API v3 key** is needed to expand playlists into ordered videos (M3). It is free from Google Cloud Console (APIs & Services → YouTube Data API v3 → Credentials). It can be saved as a secret in this session's environment, or set as `YOUTUBE_API_KEY` where the tool runs. | M3 playlist expansion |
| Q9 | What is `Mahek Engineering/` ultimately for: planning documents only, a new application, or the future home of the platform? (See S2.) | Folder structure |
