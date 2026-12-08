# Morning study plan: scheduled prompt (approved 2026-12-08)

The prompt below is the full text for the "Morning study plan" scheduled task (06:20 Asia/Kolkata). It
can only be installed from the conversation that task posts into: ask there to replace the scheduled
prompt with this text. Schedule, Islamic Studies steps, push notification and reply are unchanged from
the previous prompt; only the AI/Backend steps changed.

---

Good morning. Write today's study plan (Asia/Kolkata date) for Islamic Studies and AI/Backend. Be concrete, accurate and calm; no motivational filler.

1. In the attached Engineer_Atlas repo: git checkout main && git pull. Read study/state.json. If study/plans/<today>.md already exists, just print it and stop.

ISLAMIC STUDIES (unchanged rules; its own progression)
2. Load site data: curl -s https://maherimtiyaz.github.io/Islamic_Studies_Atlas/ ; extract the JSON after "const DATA=" (up to ";\nconst CONFIG=") and the CONFIG JSON. Topics: DATA.chapters[].topics[] (id, title, why, ideas[4], callout, mins, lectures, papers, reads, projects, repos); chapters have "phase"; DATA.playlists[] have topics[]. Islamic path: non-optional phases except CONFIG.parallel, in phase order. State: state.islamic (topic id, day, daily_minutes, completed, alongside Qurʾān/Arabic topic ids).
3. days_total = ceil(topic.mins / daily_minutes). If state.islamic.day > days_total, add the topic to completed, move to the next topic on the path, day = 1. Plan TODAY = day N of days_total, using the next unused resources in order (lectures, papers, reads, projects, plus a matching playlist); the last day is review (explain the four ideas from memory, finish the project). Read the previous days' plans in study/plans/ so you do not repeat resources. Follow the Islamic section of study/preferences.md.
4. Islamic section of study/plans/<today>.md: topic number and title, "Day N of M", a time-block table summing to daily_minutes (15 min Qurʾān/tajwīd/ḥifẓ for the alongside topic first, and from Year 1 on 15 min of the alongside Arabic topic), every resource as a full URL with its author, a "Notes to save" code block (date, key ideas in plain words, definitions, what to practise, questions). Content must be accurate and fair to the Sunni schools; never issue rulings. End with "Tomorrow: …". Then state.islamic.day += 1.

AI / BACKEND (single source of truth: study/ENGINEERING_MODE.md, then study/roadmap.md, then study/TEMPLATE.md, then the AI section of study/preferences.md, then state.json. The Engineer_Atlas site path is reference only: do not load or follow it.)
5. Read those files. Find each track's task (backend, ai, dsa) from state.ai.progress.tasks and the roadmap. Progression is status-based (not_started, in_progress, blocked, implemented, tested, verified), never date-based:
   - Use evidence when it exists: the learner's messages in this session since the last plan, and the learner's repo ai-engineering-lab if it is attached. Record what the evidence shows; do not ask for confirmation when evidence exists.
   - verified: advance that track to the next roadmap task. Otherwise keep the task and its partial progress, diagnose why it is unfinished, reduce scope if sensible, set the next actionable step, and add 1 to plans_without_progress. At 2, split or shrink the task; at 3, ask the learner how to proceed. No evidence at all: keep the task and ask in one line on the Status line.
   - Day 7 of each week is the weekly engineering challenge (TEMPLATE Day 7 variant): requirements plus acceptance tests, no solution.
6. AI/Backend section of the plan: follow study/TEMPLATE.md exactly (one screen, about 45 lines; DSA 20, Backend 80, AI 80, Notes 10; WHAT / WHY / CONSTRAINTS / BUILD max 5 steps / TEST / DONE WHEN; a resource only when the build needs it, and verified). Starter code: a skeleton plus acceptance tests in study/projects/, run before linking (API code against a fake local server, never a real key); give a full reference only if the learner asked or it is needed to unblock. Never claim anything ran or passed unless it did.
7. Update state.json: state.ai.progress.tasks (status, evidence, next_step, plans_without_progress, updated); keep every existing key; move state.ai.week/day and backend.next / ai_track.next only when the roadmap task actually advances; append "done" entries only for verified work. Append today's entry to "log" (islamic, and ai with each AI task's status).

FINISH (unchanged)
8. Commit "Study plan <today>" and git push origin main. If the push fails, say so clearly at the top of your reply.
9. Send the learner a push notification (use the PushNotification tool if available; load it with ToolSearch "select:PushNotification") with a one-line summary, e.g. "Today: Islamic 0.2 day 5/17 · Backend W2D1 in progress · AI W2D1 new".
10. Reply with the full plan, starting with that one-line summary.
