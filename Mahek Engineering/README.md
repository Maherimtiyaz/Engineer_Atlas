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
└── inputs/          verbatim copies of inputs recovered from this session
```
