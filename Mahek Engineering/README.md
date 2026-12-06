# Mahek Engineering

The working area for planning the next version of Engineering Atlas (repository `Engineer_Atlas`,
live site "Engineer's Atlas").

## Purpose
Reconcile three inputs into a repository-aware Phase 0 plan for a structured engineering learning
platform (Python-first; backend, AI/ML, production AI and agents, DevOps, security, databases and CS
fundamentals, DSA, low-level and system design; with resources, projects, quizzes, coding practice,
notes, progress, an AI tutor and a browser Python environment):

1. the repository audit (evidence of what exists),
2. the original Phase 0 product and architecture requirements (the intended vision),
3. the Deep Research report on free resources and curriculum (candidates, to be verified before import).

Status of each input: see [INPUTS.md](INPUTS.md). Decisions and open questions: see [DECISIONS.md](DECISIONS.md).

## Scope
- Planning and assessment documents first. Implementation only after explicit approval.
- Everything new lives inside this folder.

## Working rules
1. Do not modify anything outside `Mahek Engineering/`: `index.html`, website files, curriculum data,
   `scripts/`, the generator, `study/` and `.github/workflows/` stay untouched.
2. Do not touch the separate local workspace `D:\claude\atlas-build`.
3. No commits, pushes, deploys, branch changes or history changes without explicit approval.
4. Do not run the generator, install packages, change databases or import resources until approved.
5. Never fabricate requirements or research findings. A missing input is recorded as missing.
6. Label every statement as one of: **confirmed** (seen in the repository or in the learner's own words),
   **research-backed** (from the research report, after verification), **assumption**, or **recommendation**.
7. Verify every external resource (exact URL, free access, owner) before it enters any catalogue.
   Store links and permitted metadata only; never copy course content.
8. Python is the only learner curriculum language. Product, repository and module names stay as they are
   unless the learner approves a change.

## Layout
```
Mahek Engineering/
├── README.md        this file
├── INPUTS.md        source documents: found, missing, status
├── DECISIONS.md     confirmed decisions, assumptions, open questions
├── inputs/          verbatim copies of the inputs
├── docs/            approved Phase 0 package (start with docs/OVERVIEW.md)
├── content/         curriculum source: YAML + Markdown (M1+)
├── tools/           Python content validator and compiler (M1+)
├── app/             the web app: React + TypeScript + Vite (M1+)
├── server/          FastAPI + PostgreSQL: sign-in, sync, AI tutor (M6; see server/README.md)
├── ci/              proposed CI workflow (not active)
└── Dockerfile       one container: the built app and the API from the same origin (M6)
```

## Run it (Windows, macOS or Linux)
Needs Node.js 22+, Python 3.11+ and [uv](https://docs.astral.sh/uv/).

```bash
cd "Mahek Engineering/app"
npm install
npm run content     # validate content/ and compile it to app/public/data/
npm run dev         # open the printed http://localhost:5173 address
```
`npm run dev` and `npm run build` first copy the pinned Pyodide runtime from `node_modules` into
`app/public/pyodide/` (git-ignored), so Python runs in the browser with no CDN.

Security review, dependency audit and the runbook (M9): `docs/SECURITY_REVIEW.md`, `docs/RUNBOOK.md`.

Checks (the same ones the proposed CI runs):
```bash
cd "Mahek Engineering/tools" && uv run ruff check . && uv run pytest -q
cd "Mahek Engineering/app" && npm run lint && npm run typecheck && npm test && npm run build && npx playwright test
```

### The server (optional, M6): sign-in, sync and the AI tutor
The app works without it. To run it locally you need PostgreSQL 16; every setting is in
`server/README.md`.
```bash
cd "Mahek Engineering/server"
uv sync
LAB_ENV=development LAB_TUTOR_PROVIDER=fake uv run labserver migrate
LAB_ENV=development LAB_TUTOR_PROVIDER=fake uv run labserver serve   # API on http://127.0.0.1:8000
```
With the server running, `npm run dev` sends `/api` to it. In development, **Tutor → Sign in (local development)**
signs in without GitHub, and the fake tutor answers without calling any AI model.

Without the server, your progress, notes and quiz attempts are stored only in your browser (IndexedDB). Use
**My Progress → Export my data** for a backup. Never commit an export: this repository is public.

## Adding content
- Lessons: `content/lessons/<lesson-id>.md`: YAML front matter with the 12-part template, then Markdown.
- Courses: `content/courses/*.yaml` list chapters and lesson IDs. Paths: `content/paths/*.yaml` reference lessons.
- Resources: `content/resources.yaml`. Every entry needs a verified https URL and a `last_verified` date.
- Diagnostics: `content/assessments/*.yaml`, one per path (at least 12 questions and 3 coding tasks, each tied
  to a stage of that path).
- Stage checks (M7): a `stage_gate` assessment with a `pass_rule` (`min_score` for its questions,
  `min_problems_solved` for the stage's problems), named by a stage as `gate:`. See
  `docs/CURRICULUM_ARCHITECTURE.md` §7.
- Projects (M8): `content/projects/*.yaml`: brief, at least 3 milestones, a rubric of at least 4 criteria with
  the levels Not yet / Partly / Meets / Exceeds, skills and catalogue resources. A stage lists a project as
  `{type: project, ref: <id>}`. See `docs/CURRICULUM_ARCHITECTURE.md` §8.
- Link check: `cd tools && uv run labcontent check-links ../content --update` records results in
  `content/link-status.yaml`; the build uses its dates as "last verified".
- Playlists: `YOUTUBE_API_KEY=... uv run labcontent playlists ../content [--only <resource-id>]` writes
  `content/playlists/<resource-id>.yaml` with every video in the playlist's own order (official YouTube Data API).
- Problems open in a browser editor: **Run examples** and **Check all tests** run your Python with Pyodide in a
  locked-down Web Worker (5 s limit, no network). See `docs/CODE_EXECUTION_SECURITY.md` §2.
- Problems: `content/problems/*.yaml` (statement, starter, hints, tests with `visible: true/false`, and a
  `reference` solution that is never shipped). `cd tools && uv run labcontent check-problems ../content` proves
  every reference passes every test. Sheets: `content/sheets/*.yaml` list problem IDs.
- Atlas import: `cd tools && uv run labcontent atlas-import ../../index.html ../content/review/atlas-import.yaml`
  writes a review file. Nothing in `content/review/` is published; accepted topics are copied into
  `content/lessons/` by hand after review.
- `npm run content` refuses to build if an ID is missing or duplicated, a reference is unknown,
  prerequisites form a cycle, or a resource has no URL.
