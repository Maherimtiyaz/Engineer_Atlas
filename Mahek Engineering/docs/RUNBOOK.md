# Runbook: incidents, cost alerts, backups (M9)

For the one person who runs the Lab. Commands run in `Mahek Engineering/server` with the production
environment variables set (`LAB_DATABASE_URL` and the rest, see `server/README.md`). Nothing here is deployed
yet: the host is decision D2, so host-specific steps say "on the host".

## 1. Switches that stop things quickly
| To stop | Do | Effect |
|---|---|---|
| All tutor spending | Set `LAB_TUTOR_PROVIDER=none` and restart | Tutor answers "not configured"; everything else works |
| Spending above a lower limit | Lower `LAB_MONTHLY_BUDGET_USD` and restart | New turns are refused once the month's spend reaches it |
| All sign-ins | Remove every ID from `LAB_ALLOWED_GITHUB_IDS` and restart | No one can sign in; the static app still works offline |
| Every session | `psql "$DB" -c "DELETE FROM sessions"` (DB = the URL without `+psycopg`) | Everyone is signed out |
| The whole server | Stop the container on the host | The app must then be used as a static copy, with no tutor or sync |

## 2. Cost alerts
- **In the app:** the tutor refuses any model call that could take the month past the cap (default $10). When
  the month's spend first crosses 50%, 80% and 100% of the cap, the server logs a line starting
  `COST ALERT: tutor spend for <month> reached <n>% ...` at WARNING level.
- **On the host:** create a log alert on the text `COST ALERT` that sends an email or a push notification.
- **At the provider:** set a monthly spend limit in the Anthropic Console a little above the app's cap (for
  example $12), and turn on its email notifications if the Console offers them. That limit holds even if the
  app's accounting is wrong.
- **Host billing:** set the host's billing alert at the expected monthly cost.
- **Check spend at any time:** `uv run labserver spend` (spend and model calls per month against the cap).
- **When an alert fires:** run `labserver spend`. If the use is expected, do nothing; the cap protects the
  month. If not, set `LAB_TUTOR_PROVIDER=none`, then look at `tutor_turns` (per-turn time, mode, model calls,
  tokens and cost; it holds no question text) to see when and how the money went.

## 3. Incidents
For each: **contain** (§1), **find out**, **fix**, **write down** what happened in a short note (date, what was
seen, cause, fix, what changes so it does not happen again). Keep the notes private: the repository is public.

| Incident | Contain | Find out and fix |
|---|---|---|
| A provider API key leaked (pasted somewhere, committed, logged) | Revoke the key in the Anthropic Console at once; set `LAB_TUTOR_PROVIDER=none` | Create a new key, set it as a host secret, restart. Check the Console's usage for calls you did not make. If it was committed, removing the commit does not help: the key must be revoked |
| GitHub OAuth secret leaked | Regenerate the client secret in the GitHub OAuth app settings | Set the new secret, restart, delete all sessions (§1) |
| Unknown sign-in or session | Delete all sessions; check `LAB_ALLOWED_GITHUB_IDS` holds only your ID | Review `users` and `sessions`; revoke the OAuth app's access in GitHub settings if your GitHub account is suspected |
| The tutor showed its instructions, or did something it should not | Set `LAB_TUTOR_PROVIDER=none` if it repeats | `tutor_turns.outcome` shows `withheld` turns. Reproduce with a case in `server/evals/tutor_eval.yaml`, fix the prompt or the guard, run the tests and the eval |
| A dependency advisory | Read whether the vulnerable code is reachable | Upgrade, or pin a fixed version (as done for DOMPurify, `docs/SECURITY_REVIEW.md` §2); run every check |
| The database is lost or damaged | Stop the container so nothing writes | Restore the latest backup (§4) into a new, empty database; point `LAB_DATABASE_URL` at it; start. Learners can also re-sync from their browsers, which keep their own copy |
| A learner wants all their data removed | — | My Progress → delete server data (deletes the account with its records, sessions, tutor turns and hint history; the monthly spend total is kept so the cap cannot be reset) |

## 4. Backups and restore
- **Back up:** `uv run labserver backup --out backups/lab-$(date +%F).dump` writes the dump and
  `<file>.manifest.json` (SHA-256, schema revision, row counts per table). Needs the PostgreSQL 16 client tools
  (`pg_dump`, `pg_restore`). Backups contain learner data: keep them out of the repository (`.gitignore`
  covers `backups/` and `*.dump`) and store them encrypted or in private storage.
- **How often:** weekly, and before every deploy that runs a migration. If the host's database has its own
  daily backups or point-in-time recovery (most managed Postgres plans do), keep those on as well.
- **Restore (and test a backup):** create a new, empty database, then
  `uv run labserver restore backups/lab-<date>.dump --into postgresql+psycopg://...`. It refuses a damaged dump
  or a database that already has tables, and fails if any table's row count differs from the manifest.
- **Restore drill:** once a month, restore the latest backup into a scratch database and delete it afterwards.
  The automated test (`server/tests/test_backup.py`) runs the same round trip on every test run.
- **Learner-side copy:** My Progress → Export downloads everything in the browser as JSON; Import merges it
  back (newer records win).

## 5. Before every deploy
1. All checks pass (README "Checks"), including `npm audit` and `pip-audit`.
2. Take a backup if the deploy includes a migration.
3. After the deploy: `/api/health` is OK; the page's response has the `Content-Security-Policy` and
   `Strict-Transport-Security` headers; sign-in works; one tutor question works; `labserver spend` looks right.
