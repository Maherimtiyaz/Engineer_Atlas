# Daily plan template (the morning task must follow this exactly)

Rules: the AI/Backend part fits on one screen (max ~45 lines). No tables, no code blocks except
one-line commands. Code lives in study/projects/, not in the plan. Plain words.
How tasks are chosen and when they advance: `study/ENGINEERING_MODE.md` (it outranks this file).
Starter code = skeleton + acceptance tests; the learner writes the core logic.
One link per block at most, and only when today's build needs it (otherwise "none needed").

---
## 💻 Day N (Week W) — <one-line theme>

**Status:** Backend <task: status> · AI <task: status> · DSA <problem: status>
**Yesterday → today:** <one sentence; if a task is unfinished, say why and what was cut>

### 1. DSA — 20 min
**Solve:** LeetCode <number> <title> on your platform. **Stuck after 10 min?** <verified NeetCode link>

### 2. Backend — 80 min
**WHAT:** <the feature>  **WHY:** <its engineering purpose, one line>
**CONSTRAINTS:** <technical requirements, one line>
**Resource (if needed):** <one link and the exact part, or "none needed">
**BUILD:**
1. <step>
2. <step>
3. <step>   (max 5 steps; skeleton/tests link if any)
**TEST:** <command or request to run, e.g. "pytest tests/test_service.py">
**DONE WHEN:** <observable acceptance check>

### 3. AI — 80 min
**WHAT:** <the feature>  **WHY:** <one line>
**CONSTRAINTS:** <one line>
**Resource (if needed):** <one link, or "none needed">
**BUILD:**
1. <step>
2. <step>
3. <step>   (max 5 steps)
**TEST:** <how to check>
**DONE WHEN:** <observable acceptance check>

### 4. Notes — 10 min
1. <why-question about today's backend decision>
2. <why-question about today's AI decision>
3. What broke today, and how did I find the cause?

**Commit** to `ai-engineering-lab`. **Report:** paste test output or say what passed.
**Tomorrow:** <one line; depends on today's DONE WHEN>

---
## Day 7 variant — weekly engineering challenge (replaces blocks 2 and 3)

### 2+3. Challenge — 160 min
**WHAT:** <one small system using this week's skills>
**REQUIREMENTS:** <3–6 bullet-free lines: behaviour, inputs, outputs, error cases>
**CONSTRAINTS:** <stack, limits, what not to use>
**ACCEPTANCE TESTS:** <link to tests in study/projects/challenges/week-W/, or the exact checks>
**DELIVER:** the code, passing tests, and 5 lines: your design, one trade-off, one thing you'd change.
No solution is given. Ask for a hint only after 30 minutes stuck on the same failure.
**DONE WHEN:** acceptance tests pass and the 5 lines are written. Review and next week's remediation follow.
