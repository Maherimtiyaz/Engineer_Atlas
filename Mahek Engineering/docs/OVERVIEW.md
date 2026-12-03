# Phase 0 package: overview

Status: **approved 2026-12-02**: option B (static, local-first app; FastAPI + PostgreSQL from M6).
Decisions D1, D2 and D4–D9 are still open; until then the recommendations below are working defaults.

Labels used in every document:
**[C]** confirmed (repository evidence or the learner's own words) ·
**[R]** research-backed (from the Deep Research report, then verified by me) ·
**[V]** verified by me against the live web on 2026-12-02 ·
**[A]** assumption · **[Rec]** recommendation.

## Documents
1. [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md): requirements, MVP, feature priorities
2. `USER_JOURNEYS.md`: how the learner uses it
3. `CURRICULUM_ARCHITECTURE.md`: paths, stages, courses, lessons; how existing Atlas content fits
4. `RESOURCE_CATALOGUE.md`: verified resources, problems found in the research report
5. `SYSTEM_ARCHITECTURE.md`: components, deployment, diagrams
6. `DATABASE_DESIGN.md`: entities, relationships, indexes, ownership, retention
7. `AI_TUTOR_DESIGN.md`: tutor design, model adapter, retrieval, cost
8. `CODE_EXECUTION_SECURITY.md`: browser and server execution security model
9. `TECHNOLOGY_DECISIONS.md`: options A, B and C compared; each choice justified
10. `IMPLEMENTATION_ROADMAP.md`: milestones M0–M9, acceptance criteria, estimates, costs, risks

## The decision in one paragraph [Rec]
Build Mahek's Engineering Lab as a **new application inside `Mahek Engineering/`**, leaving the live
Engineer's Atlas site untouched. Use **option B**:
- a static, local-first web app (React + TypeScript + Vite) that works with no server;
- curriculum stored as reviewed files in Git, compiled to static data at build time;
- Python exercises run in the learner's own browser with Pyodide;
- a small **FastAPI modular monolith on PostgreSQL**, added only when the AI tutor and cross-device
  sync need it (milestone M6);
- a **server-side code-execution service only if Pyodide proves insufficient**, and then only
  after its isolation has been tested.

This drops three parts of the proposed architecture until they are needed: Next.js server features,
Redis, and microservices. That cuts the cost of the first four milestones to about $0/month.

## Weaknesses found in the proposed architecture [Rec]
1. **Curriculum in the database is the wrong default.** Content written by one editor is better as
   versioned files (reviewable diffs, free hosting, no migrations to change a lesson). The database
   holds only what the learner produces: progress, submissions, notes.
2. **Next.js is not needed yet.** Its server features (SSR, API routes) duplicate FastAPI, and
   self-hosting it adds an always-on Node server. A static single-page app covers M1–M5.
3. **Server-side code execution is the highest-risk, highest-cost component, and the MVP does not
   need it.** One learner running their own code in their own browser (Pyodide) is safe by design.
   Server execution is only needed for packages Pyodide cannot run and for tamper-proof hidden tests.
4. **Supabase Auth plus FastAPI plus PostgreSQL** spreads identity across two systems. If Supabase is
   chosen, use it for both Postgres and Auth, or use neither.
5. **The tutor does not need a separate vector database.** About 2,000 content chunks fit easily in
   Postgres: full-text search first, `pgvector` only if evaluation shows it helps.
6. **The research report cannot be imported as it is.** Its citations are empty markers, most entries
   have no URL, and at least 9 claims are wrong or out of date. See `RESOURCE_CATALOGUE.md`.

## Open decisions that change the architecture
Listed in full in `IMPLEMENTATION_ROADMAP.md` §7. The six that matter most:
- **D1** Product name and relationship to Engineer's Atlas.
- **D2** Location of the new app (`Mahek Engineering/`) and its deployment URL.
- **D3** Approve option B (static-first, backend at M6).
- **D4** Backend hosting and database (Supabase vs. a plain Postgres host).
- **D5** Tutor model and monthly AI budget.
- **D6** Whether server-side code execution is in scope at all for the first release.
