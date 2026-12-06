# SYSTEM_ARCHITECTURE.md

## 1. Principles [Rec]
1. **Static and local-first until a feature needs a server.** M1–M5 need no server.
2. **Content is code; learner data is data.** Curriculum lives in Git files; progress, notes and
   submissions live in IndexedDB (later also Postgres).
3. **One backend, a modular monolith.** No microservices, no Redis, until a measured need [C §13].
4. **Untrusted code never runs in the API process** [C §10]. Browser execution is isolated in a Web
   Worker; server execution, if approved, runs in a separate service on separate hosts.
5. **Secrets stay on the server.** Model API keys never reach the browser [C].

## 2. Context
```mermaid
flowchart LR
  L[Learner's browser] -->|HTTPS, static files| H[Static host<br/>GitHub Pages / Cloudflare Pages]
  L -->|M6+: HTTPS JSON, auth cookie| API[FastAPI modular monolith]
  API --> DB[(PostgreSQL<br/>+ pgvector optional)]
  API -->|server-side key| LLM[Model provider<br/>via adapter]
  API -.->|M5b, only if approved| EX[Execution service<br/>separate host, sandboxed]
  YT[YouTube / docs sites] -.->|links only| L
  CI[GitHub Actions] -->|build, validate content, link-check| H
```

## 3. Frontend (M1–M5)
```mermaid
flowchart TB
  subgraph Browser
    UI[React + TypeScript SPA<br/>router, pages, Tailwind, accessible components]
    C[Content store<br/>static JSON, loaded per course]
    S[Learner store<br/>IndexedDB: progress, notes, submissions, quiz attempts]
    Q[Search index<br/>MiniSearch, built at compile time]
    E[Editor: Monaco]
    W[[Web Worker: Pyodide<br/>runs code + tests, killable]]
    UI --> C & S & Q & E
    E -->|code + tests via postMessage| W
    W -->|stdout, results, timings| UI
  end
```
- **Routes:** `/`, `/paths/:id`, `/topics/:track`, `/courses/:id`, `/lessons/:id`, `/cs/:subject`,
  `/practice/...`, `/projects/:id`, `/progress`, `/notes`, `/saved`, `/search`, `/tutor` (M6).
- **Offline:** a service worker caches the app shell and the visited course JSON.
- **Export/import:** JSON of all learner data, available from M1.

## 4. Content pipeline (build time)
```mermaid
flowchart LR
  A[content/*.yaml, *.md<br/>paths, courses, lessons, quizzes, problems, resources] --> V[Python validator<br/>schema, IDs, prerequisites acyclic, links present]
  V --> B[Compiler → public/data/*.json + search index]
  B --> D[Vite build → static site]
  L[Link checker, weekly] --> R[report + issues]
  I[Atlas importer, one-off] --> A
```
The Python build tooling also matches the learner's language [C]. **Hidden tests** for practice problems
are compiled into the bundle in M5a; they are not secret in browser mode (see
`CODE_EXECUTION_SECURITY.md` §2).

## 5. Backend (M6+)
```mermaid
flowchart TB
  subgraph FastAPI app [FastAPI modular monolith]
    AU[auth] --- SY[sync: progress, notes, submissions]
    SY --- TU[tutor: adapter, retrieval, budget]
    TU --- CT[content index: loads compiled JSON, chunks for retrieval]
    SY --- AD[admin: export, delete account]
  end
  FastAPI app --> PG[(PostgreSQL)]
  TU --> P1[Anthropic adapter]
  TU -.-> P2[other provider adapters]
```
- One process, one database. Modules talk through Python interfaces, not HTTP.
- **Jobs** (embedding refresh, nightly cleanup) use a Postgres table with `SELECT … FOR UPDATE SKIP LOCKED`.
  No Redis.
- **Auth:** decision D4. Either Supabase (Auth + Postgres on one platform; FastAPI verifies its JWT) or
  FastAPI with GitHub OAuth and an allowlist of one account. Session in an HttpOnly, Secure,
  SameSite=Lax cookie.

**As built at M6 (2026-12-05):**
- **Auth (D4 → C19):** FastAPI with GitHub OAuth and an allowlist of one GitHub account ID. Session in an
  HttpOnly, SameSite=Lax cookie (`__Host-` prefixed and Secure over https). State-changing requests need
  the `X-Lab-CSRF` header and a matching Origin. No Supabase.
- **Same origin:** one container serves the built app at `/` and the API under `/api`, so the app's CSP
  (`connect-src 'self'`) is unchanged, there is no CORS, and the cookie is first-party. The static copy of
  the app still works without the server; tutor and sync then say they need the server.
- **No job queue yet:** nothing needs background work (no embeddings, no retention jobs yet).
- Container: `Dockerfile` (three stages: compile content, build the app, run the server as a non-root
  user; migrations run at start). Built and run in production mode locally; not deployed (D2 is open).

## 6. Security summary (full threat model in `CODE_EXECUTION_SECURITY.md` and `AI_TUTOR_DESIGN.md`)
Planned controls. What was actually built, with test evidence and gaps, is in `SECURITY_REVIEW.md` (M9).

| Threat | Control |
|---|---|
| Auth bypass / other user's data | Every table with learner data has `user_id`; every query is scoped by it (and Postgres Row Level Security if Supabase) |
| API abuse | Per-user rate limits in the app; request size limits; CORS restricted to the app origin |
| Credential leakage | Provider keys only as server environment secrets; never logged; separate keys per environment |
| XSS from content or notes | Markdown rendered with a sanitiser; strict Content-Security-Policy; no `innerHTML` with learner text |
| Prompt injection | See tutor design: retrieved content is data; read-only tools; no secrets in context |
| Code execution | Browser: Web Worker, no DOM, CSP `connect-src` limited, hard timeout. Server: see §2 of the execution doc |
| Malicious uploads | MVP accepts no uploads; project evidence is a link. Later uploads: type and size checks, stored outside the web root, never executed |
| Dependencies | Lockfiles; Dependabot; `pip-audit` and `npm audit` in CI; pinned GitHub Actions |
| Public repository | Learner data never committed; `.gitignore` for exports; CI fails if `*.export.json` is added |

## 7. Deployment
| Stage | Frontend | Backend | Database | Cost |
|---|---|---|---|---|
| M1–M5 | GitHub Pages (separate path or repo, decision D2) | none | none (IndexedDB) | $0 |
| M6+ | same | one small container (e.g. Fly.io, Render, Railway; D4) | Supabase or Neon free tier, or the same host's Postgres | about $0–10/month + AI usage |
| M5b (if approved) | same | + an execution host isolated from the API | — | about $5–20/month [A] |

The existing Engineer's Atlas deployment is untouched [C]. The new app deploys to its own path
(for example `/lab/`) or its own repository, so the two sites never overwrite each other.
