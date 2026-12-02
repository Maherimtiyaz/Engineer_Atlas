<!-- The learner's own brief for the Phase 0 reconciliation, reproduced verbatim from the session transcript (2026-12-02 09:01 UTC). It refers to two documents that were not attached. -->

We have completed the initial repository audit for Engineering Atlas.
I am now providing three inputs:

1. The repository audit report describing the existing implementation.
2. The original Phase 0 product and architecture requirements.
3. The independent Deep Research report covering free educational resources and curriculum recommendations.

Your next assignment is to reconcile these three inputs and produce an updated, repository-aware Phase 0 plan.
1. Source-of-truth rules
Use the following priority:

* My explicitly stated product decisions are requirements.
* The repository audit is the evidence of what currently exists.
* The original Phase 0 prompt describes the intended product vision and proposed capabilities.
* The Deep Research report provides candidate educational resources, which must be independently verified before import.

Do not assume that the original architecture proposal is automatically correct.
Do not assume that every recommendation in the research report is accurate or ready for implementation.
2. Understand the existing application
Preserve existing functionality wherever technically reasonable.
Evaluate how to evolve the current application without unnecessarily rebuilding it.
Pay particular attention to:

* The existing learning paths and curriculum.
* The topic, chapter and resource data model.
* Existing notes and progress functionality.
* The daily learning feed.
* The existing GitHub Pages deployment.
* The existing build generator and missing source files.
* The public repository's `study/` directory and its privacy implications.

The missing generator is a high-priority risk. Determine whether the original source files are recoverable from the existing working environment. Do not assume recovery is possible until verified.
3. Reconcile the product vision
Compare the original requirements against the existing functionality.
Produce a clear feature-by-feature status:

* Already implemented.
* Partially implemented.
* Needs improvement.
* Not implemented.
* Not necessary for the initial release.

Preserve the existing product identity and repository naming unless I explicitly approve a change.
4. Integrate the educational research
Evaluate the research report against the current curriculum.
Identify:

* New topics that should be added.
* Existing topics that need better resources.
* Duplicate resources.
* Missing prerequisites.
* Resources with unclear or limited free access.
* Resources without exact verified URLs.
* Potentially outdated or incomplete course material.

CampusX and Chai aur Code should remain important providers where appropriate, but the platform must not depend exclusively on them.
Prioritize genuinely free, high-quality resources from universities, official documentation, reputable educators, open-source projects and practical labs.
Do not import or redistribute copyrighted course content. Store links and permitted metadata.
Preserve the original order of verified playlists.
5. Reevaluate the architecture
Compare at least these approaches:
A. Incrementally improving the existing static application.
B. Keeping the frontend static/local-first and introducing a small backend only when necessary.
C. Migrating to the broader proposed architecture using Next.js, FastAPI and PostgreSQL.
Assess maintainability, security, cost, development effort, existing functionality and future requirements.
Pay particular attention to the browser coding environment and AI tutor. Do not compromise code execution isolation or expose model API keys in the browser.
Recommend the least complex architecture that can properly support the intended product.
Do not recommend a complete rewrite without strong evidence.
6. Deliver an updated Phase 0 package
Produce:

1. Updated product requirements.
2. Updated user journeys.
3. Existing versus proposed feature matrix.
4. Updated curriculum architecture.
5. Verified resource catalogue assessment.
6. Updated system architecture.
7. Updated data model.
8. AI tutor design.
9. Browser coding environment security design.
10. Technology decision comparison.
11. Updated implementation roadmap.
12. Risks, dependencies and open decisions.

Include architecture diagrams and milestone acceptance criteria where useful.
Clearly distinguish confirmed repository facts, research-backed findings, assumptions and recommendations.
7. Strict restrictions
This remains a planning and assessment task.

* Do not edit or create repository files.
* Do not reorganize the existing application.
* Do not install packages.
* Do not make database changes.
* Do not change Git branches.
* Do not commit or push.
* Do not deploy.
* Do not import resources.
* Do not delete existing features or content.
* Do not access unrelated repositories.

Present the updated plan for review and wait for my explicit approval before implementation.