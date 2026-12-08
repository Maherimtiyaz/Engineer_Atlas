# Study plans

Every morning a scheduled Claude task writes `plans/YYYY-MM-DD.md` with the day's
Islamic Studies and AI/Backend plan (time blocks, resources, notes to save) and
advances `state.json`.

To change where you are, edit `state.json` (topic ids are the ones in the site URLs,
e.g. `#t-howcomp`), or reply to that morning's session with what you finished.

## Folders
- `plans/` — one plan per day (Islamic + AI)
- `notes/` — notes from every plan, compiled by topic
- `reference.md` — long articles moved out of the daily plans, for later reading
- `ENGINEERING_MODE.md` — how AI/Backend work is designed, verified and advanced (outranks the files below)
- `MORNING_PROMPT.md` — the approved text of the morning task's scheduled prompt
- `preferences.md` — how the daily plans should be written (the morning task follows it)
- `projects/` — code built during study (`backend-basics/` and `chat-cli/` for Week 1; `list-growth/`; `mcp-notes-server/`)
- `roadmap.md` — the two-track roadmap (Backend + AI Engineering) the AI plans follow
