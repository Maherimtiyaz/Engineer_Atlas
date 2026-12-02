<!-- Reproduced verbatim from the Claude session transcript (assistant message, 2026-12-02 08:22 UTC). It describes the repository as of commit f026b1e. Not edited. -->



---

# Audit report: Engineer_Atlas (the "Engineering Atlas" product)

**What I audited:** the `Maherimtiyaz/Engineer_Atlas` repository, checked out at `/home/user/engineer_atlas` on branch `claude/peaceful-goodall-1akrfq`, commit `f026b1e`, which matches `origin/main`. The `atlas` repo is a separate product, so I did not audit it.

Each finding is marked **[confirmed]** (I saw it in the files or command output) or **[assumption]**.

## 1. Executive summary
- Engineer_Atlas is a **static, single-file learning site** served by GitHub Pages: one `index.html` of 521 KB. **[confirmed]**
  - There is no backend, no database, no accounts and no build step in the repo. **[confirmed]**
  - Progress and notes are stored only in the browser (`localStorage`). **[confirmed]**
- The curriculum is large and link-based: 29 chapters, 126 topics and about 1,700 curated links (videos, papers, articles, projects, GitHub repos). **[confirmed]**
- Next to the site there is a `study/` folder: a personal learning journal (daily plans, notes, progress state, small practice projects). A scheduled Claude session writes to it every morning and pushes straight to `main`. **[confirmed]**
- **The biggest risk:** the code that generates `index.html` is not in the repo. It exists only in this cloud session's temporary scratch folder, which can be deleted at any time. If it is lost, the site can only be changed by hand-editing the 521 KB file. **[confirmed]**
- None of these intended features exist yet: quizzes, a browser coding environment, an AI tutor, accounts, progress sync across devices, and dedicated low-level design and cybersecurity tracks. **[confirmed]**

## 2. Architecture and technology stack
| Layer | What exists | Evidence |
|---|---|---|
| Frontend | Plain JavaScript in one `<script>` block, with page navigation done in the browser via the URL `#` part | `index.html` has 659 lines; one line is 418,228 characters. 40 named functions such as `topicPage`, `mapPage`, `treePage`, `notesPage` and `render`. |
| Content | Embedded as JSON inside the page: `const DATA={chapters,courses,playlists}` and `const CONFIG={tracks,phases,pages,…}` | Found at `index.html:310` |
| Styling | Inline CSS, Google Fonts (Literata, IBM Plex), three reading modes | `<link … fonts.googleapis.com>` |
| Saved state | `localStorage`, wrapped in a small `store` helper; keys start with `atlas` | `store={get,set}`; `CONFIG.key = "atlas"` |
| Daily feed | `scripts/update_daily.py` (standard library only) fetches the Hugging Face Daily Papers API, tags papers by keyword, and writes `daily.json` | `.github/workflows/daily.yml` |
| Hosting | GitHub Pages; the repo is public | Read-only API check: `"visibility":"public"` |
| Backend / database / auth | None | No server code, schema, migration or auth code exists. The only `fetch` call is `fetch("daily.json")`. |
| Learner journal | `study/`: `plans/`, `notes/`, `state.json`, `roadmap.md`, `TEMPLATE.md`, `preferences.md`, `reference.md`, and `projects/` (small FastAPI, MCP and Claude API exercises) | `git ls-files` |

**Not in the repo [confirmed]:** the build scripts (`combine2.py`, `isl3.py`), the page engine (`app6.js`, which the separate Islamic Studies Atlas site also uses), the HTML/CSS templates and the curriculum source data. They exist only in this session's scratch folder.

## 3. Implemented features and status
I checked each feature against its function in the code. I did not open the site in a browser during this audit.

| Feature | Status | Evidence |
|---|---|---|
| Topic pages: key ideas, lectures, papers, articles, projects, repos, prerequisites | Implemented **[confirmed in code]** | `topicPage`. Topic fields: `ideas, lectures, papers, reads, projects, repos, pre, mins, level` |
| Phases and Floor/Ceiling tracks | Implemented | `CONFIG.tracks.list = {floor, ceiling}`; 11 phases; `setTrack` |
| Topic map, study-path panel, zoomable Knowledge tree | Implemented | `mapSVG`, `pathPanel`, `treePage`, `treeInit`, `layout`, `draw` |
| Playlists, courses, section hubs, daily timetable, Today page | Implemented | `playlistsPage`, `coursesPage`, `hubPage`, `timetablePage`, `todayPage`; 76 playlists, 27 courses |
| Notes per topic, with search, revision reminders, export to Markdown/JSON and import | Implemented, browser only | `noteBox`, `notesPage`, `notesMd`. Import only accepts notes for topics that exist (`if(T[k]&&o[k].text)`). |
| Progress ("mark as done"), focus mode, reading modes, text size | Implemented, browser only | `setFocus`, `setMode`, `setSize` |
| Daily drop | Implemented. The workflow runs daily and `daily.json` holds 14 days. | `dailyPage`; workflow runs succeed |
| Search | Implemented; matches topic titles and text only | `findQ` in `renderIndex` |
| Quizzes, exercises, coding environment, AI tutor, accounts, sync | **Not implemented** | Zero occurrences of "quiz" in the data. No editor or runtime code. |
| `study/` daily plans and state | Works as a document workflow, but the site doesn't show it | No route in `index.html` reads `study/` |

## 4. Database and data model
- **There is no database. [confirmed]**
- **The de facto data model** is the JSON embedded in `index.html`:
  - **Chapter:** `{id, title, intro, level, optional, phase, topics[]}`
  - **Topic:** `{id, title, short, why, ideas[4], callout, level, mins, pre[], lectures[], papers[], reads[], projects[], repos[]}`
  - **Resource:** `{t: title, u: url, by: author}`
  - **Playlist:** `{t, u, by, lang, section, topics[], level}`
- **User data** lives only in `localStorage`: progress, notes as `{text, updated, reviewed}` per topic, the selected track, and settings.
- **Learner-journal state** is a separate, hand-shaped file: `study/state.json` (current week and day, next NeetCode problem, a log). It is only read by the scheduled Claude session.

There are **three unconnected sources of truth** for "what to study next":
1. the site's phase/track order inside `index.html`,
2. `study/roadmap.md` (the two-track plan),
3. `study/state.json`.

## 5. Frontend and backend assessment
**Frontend: works, but is hard to maintain.**
- **Good:**
  - It needs no server and works offline.
  - It's fast and accessible enough: 21 `aria-` attributes and a viewport meta tag.
  - Text is escaped wherever it is shown: an `esc()` function is used throughout `dailyPage`, `notesPage` and `todayPage`.
  - It does not use `eval` or `new Function`.
- **Problems:**
  - Content and code are mixed into one 521 KB file whose data sits on a single 418 KB line. Changes can't be reviewed in a diff.
  - The engine is shared with the Islamic Studies site, but only through the build scripts that are not in the repo.
  - The code is a set of global functions that build HTML as strings. That's fine at this size, but it gets fragile as interactive features (quizzes, an editor) are added.
- **Leftover code path:** the daily-drop code checks `window.claude.use("db")`, which only works when the page runs inside a Claude Artifact. On GitHub Pages it is skipped and the page fetches `daily.json` instead. Harmless, but it is a second code path to maintain.

**Backend:** there isn't one. The only server-side code is `scripts/update_daily.py`, an 87-line script run by GitHub Actions. The FastAPI and MCP code under `study/projects/` are learner exercises, not platform code.

## 6. Testing and deployment
- **Tests, linting, formatting, type checks: none.** There is no `pyproject.toml`, `package.json` or test folder. The only `*test*` file is `study/projects/mcp-notes-server/test_client.py`, a learner exercise. **[confirmed]**
- **Syntax check:** all 12 Python files parse (checked with Python's `ast.parse`, which writes no files).
- **Deployment works, but it happens twice on every push. [confirmed]**
  - Every push triggers both the repo's own deploy workflow and GitHub's automatic "pages build and deployment".
  - On 2026-12-02 at 04:53 one pair of runs was cancelled while the other succeeded. Both deployment methods are switched on and race each other.
  - `README.md` says to use only the "GitHub Actions" source.
- **Other CI details:**
  - `daily.yml` still uses older action versions (Node 20 deprecation warnings), unlike `deploy.yml`.
  - Scheduled runs start late; the 06:40 IST run has started as late as 17:19 UTC.
- **Unreviewed writes to `main`:** two automated writers commit straight to `main` with no review. They are `atlas-bot` (12 commits) and the scheduled Claude session.

## 7. Security and technical risks
| Risk | Severity | Evidence |
|---|---|---|
| Build source exists only in a temporary session folder | **High**: the site could become impossible to rebuild | No generator in `git ls-files`; the files are in the session scratch folder |
| Personal learning journal in a public repo: daily logs, personal notes, Islamic studies notes | Medium (privacy) | `study/notes/islamic-0-1-basic-creed.md`, `study/state.json`; repo is public |
| Automation pushes to `main` with no review (`contents: write`) | Medium | `daily.yml`, the morning-plan session |
| Two deployment methods racing each other | Low/Medium | Workflow history above |
| No checks on curriculum links (broken links, video IDs) | Medium for a link-based product | No link checker; links were checked by hand in earlier sessions |
| No tests, so regressions go unnoticed (three page-load crashes happened while building it) | Medium | No test setup |
| Notes exist only in the browser; clearing site data deletes them unless exported | Medium for the learner | `store` uses `localStorage` only |
| XSS | Low | `esc()` is used on outside data (daily items) and user notes; the raw HTML pages in `CONFIG.pages` are written by us |
| Secrets | None found | Searching tracked files for key and token patterns gave 0 matches. No `.env` files are tracked. |

## 8. Missing product capabilities (compared with the intended platform)
**Missing learning-content areas:**
- **Python and backend:** Python is a single topic ("Python for engineering"); backend is well covered (phases 1–2).
- **AI/ML, production AI and agents:** strong coverage (phases 3–5 and 7, plus optional ML chapters).
- **DevOps and developer tools:** partial (Docker, CI/CD, Kubernetes, Terraform, observability; Git and the CLI).
- **Cybersecurity and AI security:** only web security, auth, secrets and threat modelling, plus one agent-security topic. **There is no cybersecurity track.**
- **Databases and CS fundamentals:** partial (SQL, indexes, transactions; computer architecture, operating systems, networking).
- **DSA:** one topic plus one interview topic.
- **Low-level design:** none.
- **System design:** topics exist, but there's no structured practice.

**Missing learner features:** quizzes, coding practice with automatic checking, a browser Python environment, an AI tutor, progress tracking that is structured and syncs across devices, and a place for the learner's work to show up on the site (`study/` isn't connected to the UI).

**Missing platform capabilities:**
- a content format that is easy to edit, with schema validation
- link checking
- tests
- a single deployment method
- a server component, needed for the AI tutor (to keep the API key off the browser) and for sync or future users

## 9. Decisions worth keeping
- **Static, local-first frontend on GitHub Pages:** free, fast, works offline, and suits one learner.
- **The curriculum data model** (topic → ideas, resources by type, prerequisites, estimated time) and the existing curated content.
- **Floor/Ceiling tracks and phase order**, the topic map, the Knowledge tree, notes with export and import, the three reading modes.
- **Escaping text through `esc()`** and avoiding `eval`.
- **The daily-drop design:** a standard-library script, no API key, public data source.
- **Python as the platform's server language** (`update_daily.py`, and FastAPI for any future backend), which matches the learner's main language.
- **Names:** "Engineer's Atlas", `Engineer_Atlas`, and module and route names stay as they are. Nothing gets renamed without your approval.

## 10. Recommended changes, with reasons
1. **Commit the generator and the content source** into the repo (for example `src/` and `content/`), and generate `index.html` with one command. This removes the biggest risk and makes changes reviewable.
2. **Split content from code.**
   - Move the curriculum into readable data files with a written schema: tracks, modules, lessons, resources, quizzes, exercises.
   - Add a validation script plus a link and video checker that runs in CI. Content becomes the main thing you edit, and broken links get caught automatically.
3. **Keep one deployment method** (the Actions workflow), and update `README.md` to match. This ends the duplicate, racing deploys.
4. **Add minimal quality checks:**
   - Python linting (`ruff`) and tests for the scripts
   - one automated browser smoke test that loads every main page and fails on console errors
   This catches the kind of blank-page crash seen before.
5. **Build the browser Python environment with Pyodide** (Python compiled to run in the browser). It runs Python in the page with no server, which keeps hosting static and avoids having to sandbox code on a server.
6. **Add a small backend only when it's needed**, for the AI tutor and cross-device sync. A FastAPI service with SQLite would suffice for one user and can move to Postgres later. The tutor must call the model from the server, with rate and cost limits, and never expose the key in the browser.
7. **Make the user data model ready for more users without building login now.** Give progress and notes records a `user_id` and version from the start, and keep "local first, sync later". This avoids a rewrite later without adding complexity now.
8. **Decide where the personal journal lives.** Either move `study/` to a private repo, or connect it to the site deliberately as "My plan".
9. **Have one source of truth for the learning path.** The site's tracks and the daily plans should read the same curriculum files.

## 11. Prioritized roadmap (planning only; nothing gets implemented until you approve)
| Priority | Work | Why first |
|---|---|---|
| **P0** | Recover the generator, engine and content into the repo; one deployment method; update the README | Without this, nothing else can be built safely |
| **P1** | Content format and schema, validation, link checking in CI, smoke test, linting | Your curriculum and free-resource catalogue goes in here |
| **P2** | Restructure the curriculum into the intended tracks (Python and backend; AI/ML; production AI and agents; DevOps; cybersecurity and AI security; databases and CS; DSA, low-level and system design) once your catalogue arrives | Content first, features second |
| **P3** | Learning features that need no server: structured progress, quizzes (static data), coding exercises with Pyodide and automatic tests, notes connected to lessons | Most of the value, still free static hosting |
| **P4** | Small FastAPI backend: AI tutor (server-side key, limits, context from the current lesson), sync of progress and notes, single-user login | Needed only for the tutor and sync |
| **P5** | Readiness for more users (accounts, separating data per user) | Only if and when needed |

## 12. Decisions that need your input
1. **May I commit the generator, engine and content source into the repo?** Doing it is the first implementation step and needs your approval. It's urgent because the temporary folder can be cleared.
2. **Personal journal:** keep `study/` (including the Islamic studies notes and daily logs) in this public repo, move it to a private repo, or connect it to the site?
3. **Hosting for the tutor and sync:** stay static-only for now, or approve a small backend host? Which host is up to you, and so is the monthly budget for AI API usage.
4. **Login:** is "no login, single user, export/import" acceptable until a second user exists?
5. **Shared engine:** should Engineer's Atlas keep sharing its engine with Islamic Studies Atlas (one engine, two content sets), or should they be split?
6. **Frontend approach:** keep plain JavaScript (my recommendation for now), or adopt TypeScript or a framework when the interactive features start?
7. **Automation:** should the daily-drop bot and the morning-plan session keep pushing straight to `main`, or open pull requests instead?

## Repository unchanged
The repository was not changed. `git status --porcelain` shows 0 changes, `HEAD` is still `f026b1e`, and the branch is unchanged.
- I created, edited or deleted no files, installed nothing, ran no migrations, and made no commits or pushes.
- I used `ast.parse` for the syntax check instead of a method that would write cache files.
- The two GitHub API calls were read-only.
- One related note: in the earlier part of this conversation, before this audit, I did commit to this repo (the `study/` changes). The audit itself changed nothing.

I'll wait for your curriculum and free-resource catalogue before evaluating how it fits, and I won't start any implementation until you approve.