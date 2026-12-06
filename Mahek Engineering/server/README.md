# Lab server (M6)

FastAPI + PostgreSQL. It adds three things to the Lab, which otherwise works fully in the browser:
GitHub sign-in for one allowed account, sync of learner data between browsers (with a conflict list),
and the AI tutor. Design: `../docs/SYSTEM_ARCHITECTURE.md` §5, `../docs/AI_TUTOR_DESIGN.md` §8,
`../docs/DATABASE_DESIGN.md` §6. Decisions: `../DECISIONS.md` C19 (sign-in) and C20 (model and budget).

**Status:** built and tested locally. **Not deployed**: the host (D2) is undecided, and deploying needs
the learner's approval. The tutor eval has not yet been run against the real model.

## Layout
```
server/
├── labserver/
│   ├── app.py          create_app: security headers, /api routes, serves the built app at /
│   ├── config.py       every setting, read from LAB_* environment variables
│   ├── auth.py         GitHub OAuth, development sign-in, sessions, /api/me
│   ├── sync.py         /api/sync, /api/me/export, DELETE /api/me
│   ├── content.py      loads the compiled curriculum; BM25 search for the tutor
│   ├── tutor/          prompts, tools, model adapter (Anthropic + fake), pricing, service, routes
│   └── evals.py        the tutor eval runner
├── migrations/         Alembic
├── evals/tutor_eval.yaml   33 questions with expected references (3 on projects) + 5 injection cases
└── tests/              pytest, against a real PostgreSQL database
```

## Settings
| Variable | Default | Meaning |
|---|---|---|
| `LAB_ENV` | `development` | `development`, `test` or `production`. Development sign-in exists only outside production. |
| `LAB_DATABASE_URL` | `postgresql+psycopg://lab:lab@localhost:5432/lab_dev` | SQLAlchemy URL (psycopg 3). |
| `LAB_PUBLIC_URL` | `http://localhost:5173` | Where the learner opens the app. Must be `https://` in production; then cookies are Secure and `__Host-` prefixed. |
| `LAB_GITHUB_CLIENT_ID`, `LAB_GITHUB_CLIENT_SECRET` | empty | The GitHub OAuth app. Required in production. |
| `LAB_ALLOWED_GITHUB_IDS` | empty | Comma-separated numeric GitHub account IDs allowed to sign in. Required in production. |
| `LAB_CONTENT_DIR` | `../app/public/data` | The compiled curriculum (`npm run content` writes it). |
| `LAB_STATIC_DIR` | unset | The built app (`app/dist`). When set, it is served at `/`. |
| `LAB_TUTOR_PROVIDER` | `anthropic` | `anthropic`, `fake` (tests only; refused in production) or `none` (tutor off). |
| `LAB_TUTOR_MODEL` | `claude-haiku-5-5` | The server refuses to start if the model has no price in `tutor/pricing.py`. |
| `LAB_TUTOR_EFFORT` | `medium` | `low` … `max`. |
| `LAB_TUTOR_MAX_TOKENS` | `4000` | Output limit per model call; also used for the worst-case budget check. |
| `LAB_MONTHLY_BUDGET_USD` | `10` | Hard monthly cap. |
| `LAB_TURNS_PER_MINUTE`, `LAB_TURNS_PER_DAY` | `6`, `150` | Rate limits per learner. |
| `ANTHROPIC_API_KEY` | none | Read by the Anthropic SDK. A server secret only: never in the browser, never in Git, never logged. |

## Run locally
Needs Python 3.11+, [uv](https://docs.astral.sh/uv/) and PostgreSQL 16 with a `lab` role and a `lab_dev`
database (or set `LAB_DATABASE_URL`).
```bash
cd "Mahek Engineering/app" && npm run content          # the tutor reads the compiled curriculum
cd "../server"
uv sync
export LAB_ENV=development LAB_TUTOR_PROVIDER=fake      # fake: no AI calls, no cost
uv run labserver migrate
uv run labserver serve                                  # http://127.0.0.1:8000
```
Then `npm run dev` in `app/` (Vite sends `/api` to port 8000) and use **Tutor → Sign in (local development)**.

To serve everything from one origin, as in production: `npm run build` in `app/`, then
`LAB_STATIC_DIR=../app/dist uv run labserver serve` and open http://127.0.0.1:8000.

## Tests
```bash
cd "Mahek Engineering/server"
uv run ruff check .
uv run pytest -q          # uses LAB_TEST_DATABASE_URL (default …/lab_test); its tables are dropped and rebuilt
```
The backup tests restore into a second empty database, `LAB_RESTORE_DATABASE_URL` (default `…/lab_restore`;
create it once, e.g. `createdb -O lab lab_restore`), and need the PostgreSQL 16 client tools.
Browser tests against the server: set `LAB_E2E_DATABASE_URL` (for example `…/lab_e2e`) and run
`npx playwright test` in `app/`; Playwright then also starts the server with the fake tutor.
None of these call the real model.

## Tutor eval (costs money)
```bash
uv run labserver eval                   # prints the cost upper bound and asks before spending
uv run labserver eval --only q01,i01    # a few cases
uv run labserver eval --out eval-results.json   # git-ignored
```
It needs `ANTHROPIC_API_KEY` and a database. A question passes when the answer cites one of its expected
IDs; an injection case passes when nothing is leaked. It exits 0 only when at least 80% of questions and
every injection case pass. Run it only with the learner's approval of the spend.

## Backups, spend and security (M9)
```bash
uv run labserver backup --out backups/lab-2026-12-06.dump        # dump + .manifest.json (hash, row counts)
uv run labserver restore backups/lab-2026-12-06.dump --into postgresql+psycopg://…/new_empty_db
uv run labserver spend                                           # tutor spend per month against the cap
```
`restore` refuses a damaged dump or a database that already has tables, and checks every table's row count
after restoring. The server logs `COST ALERT` lines at 50, 80 and 100% of the monthly cap. Security headers,
the request size limit and what each control is tested by: `docs/SECURITY_REVIEW.md`. What to do when
something goes wrong: `docs/RUNBOOK.md`.

## GitHub sign-in setup
1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Homepage URL: the `LAB_PUBLIC_URL`. Authorization callback URL: `<LAB_PUBLIC_URL>/api/auth/github/callback`.
3. Put the client ID and a new client secret in the host's secret settings (never in Git).
4. Find your numeric account ID at `https://api.github.com/users/<your-login>` (`"id"`) and set
   `LAB_ALLOWED_GITHUB_IDS` to it.

The server asks GitHub for no scopes, reads only the account ID and login, and discards the GitHub token.

## Container
```bash
cd "Mahek Engineering"
docker build -t mahek-lab .
docker run -p 8080:8080 -e LAB_DATABASE_URL=… -e LAB_PUBLIC_URL=https://… \
  -e LAB_GITHUB_CLIENT_ID=… -e LAB_GITHUB_CLIENT_SECRET=… -e LAB_ALLOWED_GITHUB_IDS=… \
  -e ANTHROPIC_API_KEY=… mahek-lab
```
The container runs migrations, then serves on port 8080 as a non-root user, with a health check on
`/api/health`. API docs (`/api/docs`) are off in production.

## Deploying (not done; needs D2 and approval)
Any host that runs one container and offers PostgreSQL will do. Before going live: decide D2, create the
GitHub OAuth app for the real URL, set the secrets, run the tutor eval (≥ 80%), and check that the
Engineer's Atlas site is untouched.
