# Security review (M9, 2026-12-06)

The threat model in `SYSTEM_ARCHITECTURE.md` §6, `CODE_EXECUTION_SECURITY.md` and `AI_TUTOR_DESIGN.md` §7,
checked against the code as built. Each row names the control that exists and the test that proves it.
**Not deployed:** the hosting decision (D2) is open, so everything here was verified locally (the static build
under `vite preview`, and the server with PostgreSQL 16 serving the same build).

## 1. Threats, controls and evidence
| Threat | Control as built | Evidence | Status |
|---|---|---|---|
| Someone else signs in | GitHub sign-in with an allowlist of GitHub user IDs (one account); OAuth `state` checked; no password store | `server/tests/test_auth.py` (not allowlisted, state mismatch, bad code) | Holds |
| Stolen or replayed session | Random token in an HttpOnly cookie, `Secure` and `__Host-` prefixed in production, SameSite=Lax; only its SHA-256 is stored; 30-day expiry; logout deletes it on the server | `test_auth.py` (logout invalidates, host cookie in production), `test_sync.py` (expired session) | Holds |
| One learner reads another's data | Every learner query filters by `user_id`; the tutor's progress tool is scoped by the server, never by the model | `test_sync.py::test_learners_cannot_see_each_other`, `test_tutor.py::test_progress_summary_reads_only_this_learners_synced_data` | Holds. No Postgres row-level security (not needed on a plain Postgres host) |
| Cross-site request forgery | State-changing requests need the `X-Lab-CSRF` header and, when sent, our own `Origin`; no CORS headers are ever sent, so a cross-site fetch with the header fails preflight | `test_auth.py` (CSRF header, cross-site origin), browser test in `e2e/server.spec.ts` | Holds |
| Cross-site scripting from content | Content Markdown is compiled with raw HTML off; `javascript:` and `data:` links are not linked | `tools/tests/test_compile.py` (script and link tests), `test_projects.py` | Holds |
| Cross-site scripting from learner or model text | Notes, reflections and tutor answers render as text, never HTML; repository links must be absolute `https:` URLs | `app/src/lib/projects.test.ts`, e2e project test (a `javascript:` link is refused) | Holds |
| Injected script running anyway | CSP with no inline scripts: `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `object-src 'none'`, `form-action 'none'`. Meta tag in the static build; **the server now also sends the same policy as a header** (read from the built page) plus `frame-ancestors 'none'`. API responses get `default-src 'none'` | `server/tests/test_security.py`, `e2e/server.spec.ts` (header present, Python and the editor still work under it) | Holds |
| Clickjacking | `frame-ancestors 'none'` and `X-Frame-Options: DENY` (server). A static host without headers cannot stop framing | `test_security.py` | Holds on the server; **gap on a header-less static host** |
| Other headers | `nosniff`, `Referrer-Policy: same-origin`, COOP and CORP `same-origin`, a `Permissions-Policy` that turns off camera, microphone, location, payment and USB; HSTS (one year) in production; no `server` header; `Cache-Control: no-store` on the API | `test_security.py`, `e2e/server.spec.ts` | Holds |
| Oversized requests | Bodies over 8 MB, malformed lengths and chunked bodies are refused before parsing; sync takes at most 500 records of 64 KB each; tutor fields have length limits | `test_security.py`, `test_sync.py` | Holds |
| API abuse and cost | Tutor: 6 turns a minute and 150 a day per learner; a monthly cap ($10) checked against the worst-case cost **before every model call**; spend alerts at 50, 80 and 100% (M9) | `test_tutor.py` (budget, rate limit, cost alerts) | Holds. No rate limit on sync or sign-in; acceptable with one allowed account, revisit if more are allowed |
| Prompt injection | Learner text, tool results and pasted project notes are wrapped as untrusted data; tools are read-only and fixed; the system prompt has a canary and a leak guard | `test_tutor.py` (injection in code, in tool results, in project notes; leak withheld; unknown tools) | Holds against the scripted model. **The real-model eval has not been run** (needs the API key) |
| Hidden tests leaking | Never sent to the browser's tutor tools or the model | `test_tutor.py::test_hidden_tests_never_reach_the_model`, `test_content.py` | Holds |
| Exercise code misbehaving | Pyodide in a Web Worker: no DOM, the page CSP (the worker is a `blob:` that inherits it), network APIs removed, a hard timeout | `e2e/runner.spec.ts` (8 network routes blocked, infinite loop stopped) | Holds |
| Malicious uploads | No uploads. Project evidence is a link the server never fetches | Code review | Holds |
| Leaked provider keys | Keys only in server environment variables; never sent to the browser; tutor turns store no question, code or answer text | `test_tutor.py::test_turn_is_logged_without_the_question_or_code` | Holds |
| Vulnerable dependencies | Lockfiles (`package-lock.json`, `uv.lock`); `npm audit` and `pip-audit` clean (below); both run in the proposed CI | §2 | Holds today. **Dependabot is not set up** (it lives in `.github/` outside `Mahek Engineering/`, which needs approval) |
| Learner data in the public repo | `.gitignore` covers exports (`*.export.json`), eval results and database backups (`*.dump`) | `.gitignore` | Holds. The planned CI check that fails on a committed export is not built |
| Losing the database | `labserver backup` (dump plus manifest of row counts and SHA-256) and `labserver restore` (checks the hash, refuses a non-empty target, compares every table's row count) | `server/tests/test_backup.py` (round trip, damaged dump, CLI) | Holds locally; **scheduled backups depend on the host** (D2) |

## 2. Dependency audit (2026-12-06)
- **App (npm):** `npm audit` found DOMPurify 3.4.15 (high; several sanitiser bypasses) pulled in by the Monaco
  editor 0.57.0. The app does not call DOMPurify itself, and Monaco 0.58.0 still ships an affected version
  (3.4.17), so upgrading Monaco would not fix it. Fixed with an npm `overrides` entry pinning DOMPurify to 3.5.0
  (released 2026-11-22). After the fix: **0 vulnerabilities**. All tests pass with the override, including the
  editor's browser tests.
- **Server (Python, 115 packages from `uv.lock`):** `pip-audit` 2.10.1: **no known vulnerabilities**.
- **Content tool (Python, 20 packages):** `pip-audit`: **no known vulnerabilities**.
- Not scanned: the container base images (`python:3.13` uv image and `node:22`, both `trixie-slim`); scan them
  with the host's registry scanner once D2 picks a host.

## 3. Open items (none block local use; all are listed in the runbook or decisions)
1. Deployment, HSTS in the real world and scheduled backups wait for D2.
2. The real-model tutor eval (prompt-injection cases included) waits for an API key and spend approval.
3. Dependabot and the CI workflow need copying into `.github/`, outside `Mahek Engineering/` (approval needed).
4. A static host without headers (GitHub Pages) cannot send `frame-ancestors`; serving the app from the Lab
   server fixes that.
