# PRODUCT_REQUIREMENTS.md

## 1. Product
**Working name:** Mahek's Engineering Lab [C: Phase 0 §1]. **Relationship to Engineer's Atlas: open
decision D1.** [Rec] Treat it as the successor product, built in `Mahek Engineering/`, reusing the Atlas
curriculum through an importer. The existing Atlas site keeps running unchanged until the learner decides
otherwise [C: brief M].

**Purpose:** make the learner an independent Backend + AI Engineer through structured paths, free
resources, coding exercises, quizzes, projects and practical assessments [C].

**Users:** one learner first; the data model supports more learners later [C].

**Learner profile [C]:** intermediate Python (OOP, async), intermediate backend, finished DeepLearning.AI's
LangGraph course; interested in AI engineering, RAG, agents, MCP, LangGraph, voice agents, practical
security and AI security. Works on Windows, VS Code, Git, Python, Node.js, Claude Code.
→ **Requirement:** start with diagnostics, not beginner lessons.

**Out of scope [C]:** community, public profiles, leaderboards, certificates, town halls, cohorts,
subscriptions, unnecessary gamification. **No learner tracks in Java, Go, JavaScript/TypeScript or Rust** [C].

## 2. Navigation [C: §3]
Primary: Dashboard · Learning Paths · Popular Topics · Video Courses · CS Fundamentals · Practice ·
Projects · My Progress. Utilities: My Notes · Saved Resources · Search · AI Tutor.

Every screen must answer [C]: what am I learning, where am I, what have I finished, what next.
[Rec] A persistent header strip shows the current path → stage → lesson and a single **Continue** button.

## 3. Functional requirements
IDs are referenced by the roadmap. Priority: **P1** = MVP, **P2** = next, **P3** = later.

### Curriculum and content
| ID | Requirement | Pri | Source |
|---|---|---|---|
| F1 | 10 learning paths, each with stages, prerequisites, courses, chapters, lessons, resources, exercises, assessments, projects, completion criteria | P1 (4 paths), P2 (all 10) | C §7 |
| F2 | One lesson can belong to several paths with no duplicated content | P1 | C §7 |
| F3 | Popular Topics: the 10 categories and their topic lists in §4 of the Phase 0 brief | P1 | C §4 |
| F4 | CS Fundamentals: Networks, Operating Systems, DBMS, with curated playlists and original notes | P1 | C §5 |
| F5 | Lesson template with all 12 parts (objectives … completion criteria); a part may be marked "not applicable" | P1 | C §8 |
| F6 | Lesson types: video, text, technical note, coding exercise | P1 | C §8 |
| F7 | Video Courses: playlists stored as ordered items in their original order, with the metadata in §6 | P1 | C §6 |
| F8 | Every resource carries: name, provider, URL, subject, difficulty, language, free/paid status, prerequisites, playlist position, last verified date; plus format, access caveats, duration, quality note | P1 | C §6 + R |
| F9 | Only links and permitted metadata are stored; all notes and exercises are original | P1 | C §6 |
| F10 | Import the existing Atlas curriculum (126 topics, about 1,700 links) where it maps to the new structure | P2 | C audit |

### Practice and assessment
| ID | Requirement | Pri | Source |
|---|---|---|---|
| F11 | Diagnostic assessment per path to find gaps and suggest a starting stage | P1 | C §2 |
| F12 | Quizzes: multiple choice and conceptual questions, with explanations of wrong answers | P1 | C §9 |
| F13 | Python coding problems with visible and hidden tests, grouped by DSA pattern (13 patterns) | P1 | C §9 |
| F14 | Debugging challenges, practice sheets, revision lists | P2 | C §9 |
| F15 | Submissions and test results kept as history | P1 | C §9 |
| F16 | Conceptual and practical assessment tracked separately | P1 | C §9 |

### Coding environment
| ID | Requirement | Pri | Source |
|---|---|---|---|
| F17 | In-browser editor (Monaco) with run and check | P1 | C §10 |
| F18 | Mode A: browser Python (Pyodide), with time limits and no access to the page | P1 | C §10 |
| F19 | Mode B: isolated server-side execution, only after its isolation is tested | P3 (decision D6) | C §10 |

### AI tutor
| ID | Requirement | Pri | Source |
|---|---|---|---|
| F20 | Explain, analyse code, help debug, progressive hints, extra practice, explain wrong answers, recommend lessons, find gaps, guide projects | P2 (M6) | C §11 |
| F21 | Answers about the curriculum use retrieval from our own content and cite lessons/resources | P2 | C §11 |
| F22 | Provider-independent model adapter; API keys never in the browser | P2 | C §11, §14 |

### Progress, notes, projects
| ID | Requirement | Pri | Source |
|---|---|---|---|
| F23 | Progress per lesson, chapter, course, stage, path; dashboard with next step | P1 | C §3 |
| F24 | Skills and skill evidence (a quiz score, a passed problem, a project) | P2 | C §12 |
| F25 | Notes per lesson, searchable, exportable; saved resources | P1 | C §3 |
| F26 | Projects with briefs, milestones, rubric, self-assessment, link to the learner's repo | P2 | C §15 M8 |
| F27 | Search across lessons, topics, resources, notes | P1 | C §3 |
| F28 | Work offline for content and browser exercises; sync across devices once the backend exists | P1 (offline), P2 (sync) | Rec |

## 4. Non-functional requirements
| ID | Requirement |
|---|---|
| N1 | Security: threat model and least privilege (see `CODE_EXECUTION_SECURITY.md`, `SYSTEM_ARCHITECTURE.md` §6) |
| N2 | Privacy: the learner's notes, code and progress never go into the public repository; any AI provider that receives them is named in settings |
| N3 | Cost: M1–M5 run at $0/month; total under a budget the learner sets (D5) |
| N4 | Accessibility: keyboard navigation, visible focus, WCAG 2.1 AA contrast, three reading modes (from Atlas) |
| N5 | Performance: first page under 2 s on broadband; the Pyodide runtime loads only when an exercise opens |
| N6 | Maintainability: content changes are reviewable diffs; CI validates content and checks links |
| N7 | Reliability: no data loss; local data survives reloads; export/import available from M1 |

## 5. MVP definition [Rec]
**MVP = M1–M5a.** A static app with no server, running at $0/month:
- **Paths:** 4 paths with diagnostics — Python Backend Engineer, AI Engineer with Python,
  DSA and Interview Preparation, and Software Engineering Fundamentals (Git, Linux, testing).
- **Content:** CS Fundamentals with 3 subjects; Video Courses with the verified Tier 1 catalogue;
  lessons with all 12 parts.
- **Practice:** quizzes, about 40 Python problems across the 13 DSA patterns, run in Pyodide.
- **Learner tools:** notes, saved resources, search, Dashboard, My Progress — all stored locally,
  with export and import.

**Not in the MVP:** AI tutor (M6), sync and login (M6), server execution (M5b, decision D6),
skills evidence and projects workflow (M7–M8), and the remaining 6 paths (added from M2 onward as
content is written).

## 6. Feature prioritization (impact × effort) [Rec]
| | Low effort | High effort |
|---|---|---|
| **High impact** | Paths + lesson template, quizzes, notes, progress, Video Courses, search | Pyodide exercises with tests, diagnostics, AI tutor |
| **Low impact** | Saved resources, reading modes, export | Server execution, multi-user accounts, skill graph visualisation |
