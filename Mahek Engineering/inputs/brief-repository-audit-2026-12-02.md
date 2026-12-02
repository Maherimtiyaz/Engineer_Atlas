<!-- The learner's own brief that requested the repository audit, reproduced verbatim from the session transcript (2026-12-02 08:19 UTC). Source of the stated product scope. -->

Act as the senior software architect and engineering lead for this project.
We are building Engineering Atlas, a browser-based engineering learning platform. The repository already exists. Your first responsibility is to understand its current state before proposing implementation work.
Step 1 — Inspect the existing repository
Perform a thorough, read-only audit of the repository.
Inspect:

* Repository structure and existing application entry points.
* README, project documentation, architecture notes, and any `CLAUDE.md` or `AGENTS.md` instructions.
* Frontend and backend frameworks, languages, and dependencies.
* Existing database configuration, schemas, migrations, and data models.
* Authentication and authorization, if implemented.
* Existing UI pages, components, routes, and design system.
* Existing APIs and backend modules.
* Testing setup, linting, formatting, and CI/CD configuration.
* Environment configuration examples, without exposing or printing secret values.
* Current Git branch, working-tree status, and recent commit history.

Do not assume the repository is empty or that any previously proposed architecture has already been implemented.
Step 2 — Understand the current state
Determine:

1. What has already been built?
2. What currently works?
3. What is incomplete or partially implemented?
4. What is missing for the intended product?
5. Are there architectural problems or technical risks?
6. Is the existing technology stack appropriate, or should any decisions be reconsidered?
7. Which existing components, files, and decisions should be preserved?

Distinguish confirmed findings from assumptions. Reference actual file paths wherever possible.
Step 3 — Compare against the intended product
The intended platform is a structured engineering learning environment with:

* Python and backend engineering.
* AI and machine learning.
* Production AI and agent engineering.
* DevOps and developer tools.
* Cybersecurity and AI security.
* Databases and computer science fundamentals.
* DSA, low-level design, and system design.
* Video courses, curated learning resources, projects, quizzes, coding practice, notes, and progress tracking.
* An AI learning tutor.
* A browser-based Python coding environment.

The platform should initially serve one learner but have an architecture that can support additional users in the future without introducing unnecessary complexity.
Python is the primary learning language. Do not add Java, Go, JavaScript, TypeScript, or Rust as learner curriculum tracks. TypeScript may still be used for platform implementation if the existing architecture warrants it.
Do not rename the product, repository, or existing modules without approval.
Step 4 — Produce an audit report
Return a structured report with these sections:

1. Executive summary of the repository.
2. Existing architecture and technology stack.
3. Implemented features and their status.
4. Existing database and data model.
5. Frontend and backend assessment.
6. Testing and deployment status.
7. Security and technical risks.
8. Missing product capabilities.
9. Decisions that should be preserved.
10. Recommended changes, with reasons.
11. Prioritized implementation roadmap.
12. Questions or decisions that genuinely require my input.

For each finding, give evidence from the repository. Do not report a feature as implemented merely because a directory, dependency, or placeholder exists.
Strict operating constraints
This is an audit and planning task only.

* Do not create, edit, delete, rename, or move files.
* Do not write code or generate implementation scaffolding.
* Do not install or update dependencies.
* Do not run database migrations or modify databases.
* Do not change environment variables or configuration.
* Do not create or switch branches.
* Do not commit, push, or modify Git history.
* Do not deploy anything.
* Do not access unrelated repositories or projects.
* Do not expose secrets, API keys, tokens, or personal information.

You may run non-mutating inspection and verification commands when safe. Avoid commands that could modify the working tree or external systems.
At the end, explicitly confirm whether the repository remained unchanged.
Important: Do not start implementation after the audit. Wait for my next instruction. I will provide the independently researched curriculum and free-resource catalogue after this assessment. You will then evaluate how it should fit into the existing architecture before we approve implementation.