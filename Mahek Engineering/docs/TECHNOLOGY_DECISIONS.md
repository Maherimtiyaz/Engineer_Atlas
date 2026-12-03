# TECHNOLOGY_DECISIONS.md

## 1. Architecture options [C: brief P requires at least A, B, C]
| Criterion | **A. Improve the existing static Atlas app** | **B. Static/local-first app + small FastAPI backend when needed** [Rec] | **C. Next.js + FastAPI + PostgreSQL from day one** |
|---|---|---|---|
| Keeps existing functionality | Best: same app | Good: Atlas stays live; content imported | Good: Atlas stays live; content imported |
| Fit for Monaco, quizzes, dashboards, 12-part lessons | Poor: one 521 KB file of string-built HTML [C audit]; every feature makes it harder to change | Good: components, types, tests | Good |
| Browser Python (Pyodide) | Possible | Yes | Yes |
| AI tutor with a secret key | Needs a server anyway | Yes, from M6 | Yes |
| Server code execution | Separate service either way | Separate service either way | Separate service either way |
| Running cost, M1–M5 | $0 | $0 | Node and Python servers plus a database from the start: about $10–30/month [A] |
| Operational complexity | Lowest | Low until M6, then one service | Two runtimes, auth, database from M1 |
| Development effort to MVP | Low at first, rising fast | Medium | Highest |
| Fit for multiple users later | Poor | Good: same data shape locally and in Postgres | Good |
| Security surface early on | Smallest | Smallest until M6 | Largest |

**Recommendation: B.** It is the least complex option that supports every requirement. A cannot carry the
interactive features without becoming a rewrite in place. C pays the server and auth costs months before
any feature needs them. A rewrite of the Atlas site is not proposed: it keeps running, and its content
is imported.

## 2. Decisions within B
| Area | Choice [Rec] | Alternatives considered | Why |
|---|---|---|---|
| Frontend framework | **React + TypeScript + Vite**, static build | Next.js (proposed), Svelte, vanilla JS | Next.js's server rendering and API routes duplicate FastAPI; a static export loses most of what it offers. React has the widest ecosystem for Monaco and accessible components. TypeScript is allowed for platform code [C] |
| UI | **Tailwind CSS + Radix-based accessible primitives** (shadcn/ui-style, copied into the repo) | MUI, Chakra | Accessible by default, small bundle, no runtime theme engine |
| Editor | **Monaco** (pinned, self-hosted) | CodeMirror 6 | Proposed in the brief; best Python editing; CodeMirror is the fallback if bundle size hurts mobile |
| Browser runtime | **Pyodide** in a Web Worker | Brython, server-only | Real CPython; NumPy support |
| Content format | **YAML + Markdown in Git**, Python validator/compiler | Headless CMS, database-first | Reviewable, free, versioned; Python tooling |
| Client storage | **IndexedDB** (via a small wrapper such as Dexie) | localStorage (Atlas) | Size limits and indexing |
| Search | **MiniSearch** index built at compile time | Server search, Algolia | Works offline; enough for about 5,000 documents |
| Backend (M6) | **FastAPI modular monolith**, SQLAlchemy 2, Alembic, Pydantic | Django | Matches the learner's skills; async; typed |
| Database | **PostgreSQL** (+ `pgvector` only if needed) | SQLite, MongoDB | Relational data; one store for learner data, jobs and retrieval |
| Auth | **D4:** Supabase Auth with Supabase Postgres, *or* GitHub OAuth with an allowlist | Auth0, Clerk, own passwords | No password storage; one account to start |
| Jobs | Postgres `SKIP LOCKED` table | Redis + Celery/RQ | No Redis until there is a measured need [C §13] |
| AI | Provider adapter, Anthropic first | LangChain as the core | A thin adapter is easier to test and cheaper to change |
| Testing | **pytest** (validator, backend), **Vitest** (frontend), **Playwright** (end-to-end smoke + a11y), content link checker in CI | — | Matches the brief [C §13] |
| CI/CD | GitHub Actions: lint (ruff, eslint), types (mypy, tsc), tests, content validation, build, deploy | — | Already used by the repo |

## 3. Not now (with the trigger that would bring each in)
| Item | Trigger |
|---|---|
| Next.js / server rendering | Public SEO pages or server-rendered personalisation |
| Redis | A measured cache or queue need that Postgres cannot meet |
| Microservices | A team, or independent scaling of the execution service (it is already a separate service) |
| A separate vector database | More than 1M chunks, or latency limits Postgres cannot meet |
| Kubernetes | More than a handful of services |
