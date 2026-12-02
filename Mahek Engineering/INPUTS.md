# Inputs

Searched on 2026-12-02 (repository at commit `f026b1e`, branch `claude/peaceful-goodall-1akrfq`).

## Where I searched
- Every tracked file in the repository (`git grep`) for "Phase 0", "Deep Research", "Chai aur Code", "audit".
- All of `/home/user` (every checkout and loose file), excluding `.git`, `node_modules` and virtual environments.
- This session's temporary folders (`/tmp/claude-0/...`, including the scratchpad).
- The whole container filesystem for files named like `*research*`, `*phase*0*`, `*requirement*`,
  `*audit*`, and every `*.pdf` / `*.docx`.
- The full transcript of this Claude session, for any message in which these documents were pasted.

## Results

| # | Input | Status | Exact location | Complete contents accessible? |
|---|---|---|---|---|
| 1 | Original Phase 0 product and architecture requirements | **FOUND** (copied here) | `inputs/phase0-requirements.md`. Pasted by the learner on 2026-12-02 11:37 UTC; copied verbatim. | Yes, 13,650 characters, complete |
| 2 | Deep Research report (free resources and curriculum) | **FOUND** (copied here); claims **unverified** | `inputs/deep-research-report.md`. Pasted by the learner on 2026-12-02 11:37 UTC; copied verbatim. Its citation markers have no links attached, and most resources have no exact URL. | Yes, 35,097 characters, complete |
| 3a | Repository audit report | **FOUND** (copied here) | `inputs/audit-report-2026-12-02.md`. Originally an assistant message in this session (2026-12-02 08:22 UTC); copied verbatim. | Yes, 17,104 characters, complete |
| 3b | The learner's brief that defined the audit and the product scope | **FOUND** (copied here) | `inputs/brief-repository-audit-2026-12-02.md` (learner message, 2026-12-02 08:19 UTC) | Yes, complete |
| 3c | The learner's brief for the Phase 0 reconciliation | **FOUND** (copied here) | `inputs/brief-phase0-reconciliation-2026-12-02.md` (learner message, 2026-12-02 09:01 UTC) | Yes, complete |
| 3d | Generator recovery finding | **FOUND** (session fact) | Build sources in this session's scratchpad: `/tmp/claude-0/-home-user/4910b50b-0220-50e4-b829-974acd60ad72/scratchpad/atlas/` (`combine2.py`, `app6.js`, templates) and data in `/home/user/atlas-build/`. The repository's `index.html` is byte-identical to the last generator output. A copy was given to the learner as `atlas-build.zip`. | Yes, but in temporary storage that can be deleted |

## Files found but not relevant
These came up in the search and are **not** inputs to this task:
- `/tmp/claude-0/sh/hady.pdf`: academic paper on Ibn Ḥajar's *Hady al-sārī* (Islamic Studies site research).
- `/root/.claude/projects/.../tool-results/webfetch-…-grqo34.pdf`: a translated talk (Islamic Studies site research).
- `/tmp/claude-0/s/t.pdf`: the paper "Serializable Snapshot Isolation in PostgreSQL" (curriculum link check).
- Repository and build files that mention "Chai aur Code" or "deep research": curriculum data
  (`index.html`, `daily.json`, `/home/user/atlas-build/ea2_agents.json`), not research reports.

## Status
All inputs are available (updated 2026-12-02 11:37 UTC). Inputs 1 and 2 were first missing from the
09:01 UTC brief and were pasted at 11:37 UTC.
