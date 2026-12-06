# DATABASE_DESIGN.md

## 1. Two kinds of data [Rec]
| Kind | Examples | Owner | Stored in |
|---|---|---|---|
| **Content** (authored, public, versioned) | tracks, topics, paths, stages, courses, chapters, lessons, resources, exercises, problems, quizzes, questions, projects, skills | Editor (Git) | YAML/Markdown in Git → compiled JSON. In Postgres only as a **read-only mirror** for the tutor's retrieval (M6) |
| **Learner data** (private) | progress, submissions, quiz attempts, notes, saved resources, enrollments, skill evidence, tutor sessions | The learner (`user_id`) | IndexedDB (M1–M5), Postgres (M6+); same shape in both |

Every content entity has a stable string ID (`lesson.python.async.event-loop`) that never changes after
publication. Learner data refers to content by these IDs, so content can move between files without
breaking progress.

## 2. Relationship diagram
```mermaid
erDiagram
  TRACK ||--o{ COURSE : groups
  TRACK ||--o{ TOPIC : contains
  COURSE ||--o{ CHAPTER : has
  CHAPTER ||--o{ LESSON : has
  LESSON }o--o{ TOPIC : tagged
  LESSON }o--o{ RESOURCE : "lesson_resource (position, start_s)"
  LESSON }o--o{ SKILL : teaches
  LESSON ||--o{ EXERCISE : has
  LESSON }o--o{ QUIZ_QUESTION : "quiz (position)"
  LESSON }o--o{ LESSON : "prerequisite"
  RESOURCE ||--o{ RESOURCE_ITEM : "playlist videos (position)"
  PROVIDER ||--o{ RESOURCE : publishes
  PATH ||--o{ PATH_STAGE : has
  PATH_STAGE ||--o{ STAGE_ITEM : "lists (position)"
  STAGE_ITEM }o--|| LESSON : "or course/chapter/assessment/project"
  CODING_PROBLEM }o--o{ TOPIC : "pattern"
  CODING_PROBLEM ||--o{ TEST_CASE : has
  PRACTICE_SHEET }o--o{ CODING_PROBLEM : lists
  ASSESSMENT }o--o{ QUIZ_QUESTION : includes
  ASSESSMENT }o--o{ CODING_PROBLEM : includes
  PROJECT }o--o{ SKILL : evidences

  USER ||--o{ PATH_ENROLLMENT : enrolls
  USER ||--o{ LESSON_PROGRESS : tracks
  USER ||--o{ SUBMISSION : submits
  USER ||--o{ QUIZ_ATTEMPT : answers
  USER ||--o{ ASSESSMENT_ATTEMPT : takes
  USER ||--o{ NOTE : writes
  USER ||--o{ SAVED_RESOURCE : saves
  USER ||--o{ REVISION_ITEM : schedules
  USER ||--o{ PROJECT_ATTEMPT : builds
  USER ||--o{ SKILL_EVIDENCE : earns
  USER ||--o{ TUTOR_SESSION : opens
  TUTOR_SESSION ||--o{ TUTOR_MESSAGE : has
```

## 3. Content entities (compiled from Git; key fields)
- **provider**(id, name, url, kind[university|channel|docs|platform])
- **resource**(id, provider_id, title, url, type[playlist|video|doc|course|book|lab|repo], subject,
  difficulty, language[en|hi], free_status[free|free_account|free_audit|freemium|paid], access_caveats,
  prerequisites[], duration_min, quality_note, last_verified_at, verify_status[ok|broken|changed|unverified])
- **resource_item**(resource_id, position, external_id, title, duration_s): ordered playlist videos,
  in their original order [C]
- **track**, **topic**(id, track_id, title)
- **course**(id, track_id, title, level) → **chapter**(id, course_id, position) → **lesson**(id,
  chapter_id, position, type, the 12 template fields, est_min, review_by)
- **lesson_prerequisite**(lesson_id, requires_lesson_id): acyclic, checked at build time
- **lesson_resource**(lesson_id, resource_id | resource_item, position, start_s, role[primary|alt|deep])
- **path** → **path_stage**(position, completion_rule) → **stage_item**(position, item_type, item_id,
  optional, ceiling)
- **exercise**(id, lesson_id, kind[guided|independent|debugging|assignment], prompt, starter_code)
- **coding_problem**(id, title, difficulty, pattern_topic_id, prompt, starter_code, time_limit_ms) →
  **test_case**(problem_id, visible, input, expected, weight)
- **quiz_question**(id, kind[mcq|multi|short], stem, options, answer, explanation, skill_id)
- **assessment**(id, kind[diagnostic|stage_gate|mock], items[], pass_rule)
- **project**(id, title, brief, milestones[], rubric[], skills[])
- **skill**(id, title, track_id)

## 4. Learner entities (IndexedDB → Postgres; every row has `user_id`, `updated_at`, `version`)
| Table | Key fields | Indexes |
|---|---|---|
| user | id (uuid), email, display_name, created_at | unique(email) |
| path_enrollment | user_id, path_id, started_at, diagnostic_attempt_id | pk(user_id, path_id) |
| lesson_progress | user_id, lesson_id, status[not_started|in_progress|done|skipped_known], completed_at | pk(user_id, lesson_id) |
| resource_item_progress | user_id, resource_id, position, watched_at | pk(user_id, resource_id, position) |
| submission | id, user_id, problem_id or exercise_id, code, language='python', mode[browser|server], passed, results_json, runtime_ms, created_at | (user_id, problem_id, created_at desc) |
| quiz_attempt | id, user_id, lesson_id or assessment_id, answers_json, score, created_at | (user_id, created_at desc) |
| assessment_attempt | id, user_id, assessment_id, section_scores_json, created_at | (user_id, assessment_id) |
| note | id, user_id, lesson_id (nullable), title, body_md, created_at, updated_at, reviewed_at | (user_id, updated_at desc); full-text index on body (Postgres) |
| saved_resource | user_id, resource_id, created_at | pk(user_id, resource_id) |
| revision_item | user_id, item_type, item_id, due_at, interval_days | (user_id, due_at) |
| project_attempt | id, user_id, project_id, repo_url, self_scores_json, status | (user_id, project_id) |
| skill_evidence | id, user_id, skill_id, source_type, source_id, score, created_at | (user_id, skill_id) |
| tutor_session / tutor_message | id, user_id, lesson_id; role, content, tokens_in, tokens_out, cost_usd, created_at | (user_id, created_at) |

Progress for chapters, courses, stages and paths is **computed** from `lesson_progress`, never stored.
That keeps it from drifting when a path changes.

## 5. Ownership, isolation, retention
- **Ownership:** the learner owns all learner data; the app only reads and writes rows with its own
  `user_id`. With Supabase, Row Level Security policies enforce `user_id = auth.uid()`.
- **Export / delete:** full JSON export at any time; account deletion removes every learner row.
- **Retention:**
  - Submissions: keep the last 20 per problem, older ones summarised.
  - Tutor messages: kept 180 days, then deleted. Token and cost totals are kept, aggregated.
  - Logs: 30 days, never containing code bodies or notes.
- **Content mirror** in Postgres is rebuilt from the compiled JSON at deploy time; it is never edited in
  place.

## 6. As built at M6 (2026-12-05): one generic records table
Code: `server/labserver/models.py`, migration `server/migrations/versions/0001_initial_tables.py`.
Instead of one Postgres table per learner entity (§4), the server stores learner data in one table:

`records(user_id, kind, key, data jsonb, deleted, version, updated_at)`, primary key `(user_id, kind, key)`.

`kind` is one of the browser's tables (progress, notes, saved, quizAttempts, enrollments,
assessmentAttempts, videoProgress, submissions, revisions, meta). `key` is the record's natural key
(for tables with automatic IDs in the browser, for example `lessonId|createdAt`).

Why:
- The browser (IndexedDB) stays the source of truth for the learning features; the server only keeps a
  synced copy, export and delete. It never queries inside the records, so per-entity columns would add
  migrations without adding behaviour.
- One sync rule for everything: each change carries the version the browser last saw. A stale change is
  returned as a **conflict** and never overwrites the server copy; the learner chooses.
- Deletions are kept as tombstones (`deleted = true`) so other browsers learn about them.

Other tables: `users` (GitHub account ID and login; no email is stored), `sessions` (only the SHA-256
hash of the cookie token), `tutor_turns` (mode, tokens, cost, outcome; no question or code text),
`hint_states`, `monthly_spend` (kept after account deletion so the budget cannot be reset).

Not yet built: per-entity tables, Row Level Security (there is one allowed account and every query is
scoped by `user_id` in code), and the retention jobs in §5 (submissions are not trimmed yet).
Limits: 500 changes per sync request, 64 KB per record.

## 7. M7 (2026-12-05): skill evidence is computed, not stored
The planned `skill_evidence` table (§4) is not built. Evidence is derived on demand from quiz attempts,
submissions and assessment attempts (`app/src/lib/skills.ts`), the same way path progress is computed, so it
cannot drift from the records it summarises and needs no sync rule of its own. Stage-check attempts are rows in
`assessmentAttempts` (one stage result, verdict `passed` or `not_yet`) and sync like diagnostics. A diagnostic's
Known/Gap/New verdicts are read only from that diagnostic's own attempts, so a later stage check cannot replace
them.

## 8. M8 (2026-12-06): project attempts
A new browser table `projectAttempts` (Dexie schema version 6), one row per project, keyed by `projectId`:
`status` (`in_progress` | `complete`), `repoUrl` (https only), `milestones` (id → ticked), `scores` (criterion
id → level), `reflection`, `startedAt`, `completedAt` (set on completion, cleared on reopening), `updatedAt`,
`version`. It syncs as the record kind `projectAttempts` in the generic records table (§6), so the server needs
no migration. Export files are version 5 and include it; on import the newer `updatedAt` wins. Skill evidence
from projects is computed like the rest (§7), never stored.