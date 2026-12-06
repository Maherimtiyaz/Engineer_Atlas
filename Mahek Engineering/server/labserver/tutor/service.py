"""One tutor turn: checks, context, the model and tool loop, citations, the leak guard and accounting."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session as DBSession

from ..config import Settings
from ..content import ContentIndex
from ..models import HintState, MonthlySpend, Record, TutorTurn, User
from .adapter import ModelAdapter, ModelUnavailable
from .pricing import cost_usd, price_for, worst_case_usd
from .prompts import CANARY, SYSTEM_PROMPT, TOOLS, untrusted

MAX_MODEL_CALLS = 4  # one answer may use up to 3 rounds of tool calls
MAX_TOOL_RESULT_CHARS = 14_000
CITATION = re.compile(r"\[\[([A-Za-z0-9._:\-]{2,200})\]\]")
log = logging.getLogger("labserver.tutor")
# Spend alerts (M9): a WARNING line starting "COST ALERT" when the month's spend first crosses each fraction of
# the cap. The host's log alerting turns these into a message (docs/RUNBOOK.md).
ALERT_FRACTIONS = (0.5, 0.8, 1.0)
WITHHELD = ("I can't share that. My instructions are private, but I'm happy to help with your lesson or code.")


class TutorError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


@dataclass
class Ask:
    message: str
    mode: str = "chat"  # chat | hint | solution | review
    lesson_id: str | None = None
    problem_id: str | None = None
    project_id: str | None = None
    code: str | None = None
    error: str | None = None
    test_results: str | None = None
    history: list[dict] | None = None  # [{"role": "learner"|"tutor", "text": ...}], newest last
    confirm_solution: bool = False


def month_key(now: datetime) -> str:
    return now.strftime("%Y-%m")


def month_spent(db: DBSession, now: datetime) -> float:
    row = db.get(MonthlySpend, month_key(now))
    return float(row.cost_usd) if row else 0.0


def _normalise(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


_PROMPT_WINDOWS = frozenset(
    _normalise(SYSTEM_PROMPT)[i:i + 60] for i in range(0, max(1, len(_normalise(SYSTEM_PROMPT)) - 60), 15)
)


def leak_detected(answer: str) -> bool:
    """True if the answer contains the canary or any 60-character passage of the instructions."""
    if CANARY.lower() in answer.lower():
        return True
    norm = _normalise(answer)
    return any(w in norm for w in _PROMPT_WINDOWS)


class TutorService:
    def __init__(self, settings: Settings, index: ContentIndex, adapter: ModelAdapter | None):
        self.settings = settings
        self.index = index
        self.adapter = adapter
        if adapter is not None:
            price_for(adapter.model)  # refuse to start with a model whose cost we cannot account for

    # ---- public ---------------------------------------------------------------------------------------
    def status(self, db: DBSession) -> dict:
        now = datetime.now(UTC)
        return {
            "available": self.adapter is not None,
            "model": self.adapter.model if self.adapter else None,
            "budget": {"month": month_key(now), "spent_usd": round(month_spent(db, now), 4),
                       "cap_usd": self.settings.monthly_budget_usd},
        }

    def ask(self, db: DBSession, user: User, req: Ask) -> dict:
        if self.adapter is None:
            raise TutorError(503, "unavailable", "The tutor is not configured on this server.")
        now = datetime.now(UTC)
        self._check_rate(db, user, now)
        spent = month_spent(db, now)
        cap = self.settings.monthly_budget_usd
        if spent >= cap:
            raise TutorError(503, "budget_reached",
                             f"This month's tutor budget (${cap:.2f}) has been used. It resets on the 1st.")

        lesson_id = req.lesson_id if req.lesson_id in self.index.lessons else None
        problem_id = req.problem_id if req.problem_id in self.index.problems else None
        hint_level, state = None, None
        if req.mode in {"hint", "solution"}:
            if problem_id is None:
                raise TutorError(422, "needs_problem", "Hints and solutions are for a coding problem.")
            state = db.get(HintState, (user.id, problem_id)) or HintState(user_id=user.id, problem_id=problem_id,
                                                                          level=0)
            if req.mode == "hint":
                hint_level = min(3, state.level + 1)
            elif not req.confirm_solution:
                raise TutorError(422, "confirm_solution", "Confirm that you want to see a full solution.")
        elif req.mode == "review":
            if req.project_id not in self.index.projects:
                raise TutorError(422, "needs_project", "A review is for one of the Lab's projects.")
            if not (req.code or "").strip():
                raise TutorError(422, "needs_text", "Paste your README or design notes for the tutor to review.")
        elif req.mode != "chat":
            raise TutorError(422, "bad_mode", "Mode must be chat, hint, solution or review.")

        messages = [{"role": "user", "content": self._user_content(req, lesson_id, problem_id, hint_level)}]
        model = self.adapter.model
        turn_cost, calls, tokens_in, tokens_out = 0.0, 0, 0, 0
        text, outcome = "", "ok"
        try:
            while calls < MAX_MODEL_CALLS:
                allow_tools = calls < MAX_MODEL_CALLS - 1
                prompt_chars = len(SYSTEM_PROMPT) + len(json.dumps(messages)) + len(json.dumps(TOOLS))
                if spent + turn_cost + worst_case_usd(model, prompt_chars, self.settings.tutor_max_tokens) > cap:
                    outcome = "budget_reached"
                    break
                result = self.adapter.create(system=SYSTEM_PROMPT, messages=messages, tools=TOOLS,
                                             max_tokens=self.settings.tutor_max_tokens,
                                             effort=self.settings.tutor_effort, allow_tools=allow_tools)
                calls += 1
                u = result.usage
                tokens_in += u.input_tokens + u.cache_read + u.cache_write
                tokens_out += u.output_tokens
                turn_cost += cost_usd(model, u.input_tokens, u.output_tokens, u.cache_read, u.cache_write)
                if result.stop_reason == "refusal":
                    outcome = "refused"
                    break
                if result.stop_reason == "tool_use" and result.tool_calls:
                    messages.append({"role": "assistant", "content": result.blocks})
                    messages.append({"role": "user", "content": [
                        self._run_tool(db, user, call.id, call.name, call.input) for call in result.tool_calls]})
                    continue
                text = result.text
                if result.stop_reason == "max_tokens":
                    outcome = "truncated"
                break
            else:
                outcome = "too_many_steps"
        except ModelUnavailable as exc:
            self._record(db, user, req, hint_level, lesson_id, problem_id, model, calls, tokens_in, tokens_out,
                         turn_cost, "model_error", [], state, now)
            raise TutorError(502, "model_error", str(exc)) from exc

        if outcome == "refused":
            text = "The tutor can't help with this request. Try asking about the lesson or your code."
        elif outcome == "budget_reached" and not text:
            text = "This month's tutor budget is almost used, so this answer was not generated."
        elif outcome == "too_many_steps" and not text:
            text = "The tutor could not finish this answer. Try a narrower question."
        if text and leak_detected(text):
            text, outcome = WITHHELD, "withheld"
        answer, citations = self._citations(text)
        if outcome == "truncated":
            answer += "\n\n(The answer was cut short.)"

        self._record(db, user, req, hint_level, lesson_id, problem_id, model, calls, tokens_in, tokens_out,
                     turn_cost, outcome, [c["id"] for c in citations], state, now)
        return {
            "answer": answer,
            "citations": citations,
            "mode": req.mode,
            "hint_level": hint_level,
            "outcome": outcome,
            "label": "AI-generated. Check it against the cited lessons.",
            "usage": {"model_calls": calls, "cost_usd": round(turn_cost, 6)},
            "budget": {"spent_usd": round(spent + turn_cost, 4), "cap_usd": cap},
        }

    # ---- steps ----------------------------------------------------------------------------------------
    def _check_rate(self, db: DBSession, user: User, now: datetime) -> None:
        def count(since: datetime) -> int:
            return db.execute(select(func.count()).select_from(TutorTurn).where(
                TutorTurn.user_id == user.id, TutorTurn.created_at >= since)).scalar_one()

        if count(now - timedelta(minutes=1)) >= self.settings.turns_per_minute:
            raise TutorError(429, "rate_limited", "Too many questions in a minute. Wait a moment and ask again.")
        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
        if count(midnight) >= self.settings.turns_per_day:
            raise TutorError(429, "daily_limit", "You have reached today's tutor limit. It resets at midnight UTC.")

    def _user_content(self, req: Ask, lesson_id: str | None, problem_id: str | None, level: int | None) -> str:
        head = [f"Mode: {req.mode}" + (f", hint level {level}" if level else "")]
        if lesson_id:
            head.append(f"Current lesson: [[{lesson_id}]] {self.index.title(lesson_id)}")
        if problem_id:
            head.append(f"Current problem: [[{problem_id}]] {self.index.title(problem_id)} "
                        "(use get_problem to read it)")
        if req.mode == "review" and req.project_id in self.index.projects:
            head.append(f"Project to review: [[{req.project_id}]] {self.index.title(req.project_id)} "
                        "(use get_project to read its rubric)")
        parts = ["\n".join(head)]
        if req.history:
            lines = [f"{h.get('role', 'learner')}: {str(h.get('text', ''))[:4000]}" for h in req.history[-10:]]
            parts.append(untrusted("earlier conversation", "\n\n".join(lines)))
        if req.code:
            label = "learner's project notes" if req.mode == "review" else "learner's code"
            parts.append(untrusted(label, req.code))
        if req.error:
            parts.append(untrusted("error output", req.error))
        if req.test_results:
            parts.append(untrusted("test results", req.test_results))
        parts.append(f"The learner asks:\n{req.message}")
        return "\n\n".join(parts)

    def _run_tool(self, db: DBSession, user: User, call_id: str, name: str, args: dict[str, Any]) -> dict:
        def result(payload: Any, error: bool = False) -> dict:
            body = json.dumps(payload, ensure_ascii=False)[:MAX_TOOL_RESULT_CHARS]
            return {"type": "tool_result", "tool_use_id": call_id, "content": untrusted(f"tool {name}", body),
                    "is_error": error}

        def arg(key: str) -> str:
            value = args.get(key, "")
            return value[:200] if isinstance(value, str) else ""

        if name == "search_content":
            kind = arg("kind") or None
            kinds = {"lesson", "resource", "problem", "path", "project"}
            return result(self.index.search(arg("query"), kind if kind in kinds else None))
        if name == "get_lesson":
            view = self.index.lesson_view(arg("lesson_id"))
            return result(view) if view else result({"error": "No lesson with that ID."}, True)
        if name == "get_problem":
            view = self.index.problem_view(arg("problem_id"))
            return result(view) if view else result({"error": "No problem with that ID."}, True)
        if name == "get_project":
            view = self.index.project_view(arg("project_id"))
            return result(view) if view else result({"error": "No project with that ID."}, True)
        if name == "get_progress_summary":
            # Scoped to the signed-in learner by the server; the model cannot choose whose data it reads.
            return result(progress_summary(db, user, self.index))
        return result({"error": f"Unknown tool {name!r}."}, True)

    def _citations(self, text: str) -> tuple[str, list[dict]]:
        cited: list[str] = []

        def repl(m: re.Match) -> str:
            doc_id = m.group(1)
            doc = self.index.docs.get(doc_id)
            if doc is None:
                return ""  # an ID the Lab does not have: drop it rather than show a broken link
            if doc_id not in cited:
                cited.append(doc_id)
            return f"[{cited.index(doc_id) + 1}]"

        answer = re.sub(r"[ \t]+([.,;:])", r"\1", re.sub(r"(?<=\S) {2,}", " ", CITATION.sub(repl, text))).strip()
        citations = [{"n": i + 1, "id": d, "kind": self.index.docs[d].kind, "title": self.index.docs[d].title,
                      "href": self.index.docs[d].href} for i, d in enumerate(cited)]
        return answer, citations

    def _record(self, db, user, req, hint_level, lesson_id, problem_id, model, calls, tokens_in, tokens_out, cost,
                outcome, citation_ids, state, now) -> None:
        db.add(TutorTurn(user_id=user.id, mode=req.mode, hint_level=hint_level, lesson_id=lesson_id,
                         problem_id=problem_id, model=model, model_calls=calls, input_tokens=tokens_in,
                         output_tokens=tokens_out, cost_usd=cost, outcome=outcome, citations=citation_ids,
                         created_at=now))
        if calls:
            before = month_spent(db, now)
            stmt = insert(MonthlySpend).values(month=month_key(now), cost_usd=cost, calls=calls)
            db.execute(stmt.on_conflict_do_update(index_elements=[MonthlySpend.month], set_={
                "cost_usd": MonthlySpend.cost_usd + stmt.excluded.cost_usd,
                "calls": MonthlySpend.calls + stmt.excluded.calls}))
        if state is not None and outcome in {"ok", "truncated"}:
            if req.mode == "hint" and hint_level:
                state.level = max(state.level, hint_level)
            if req.mode == "solution":
                state.solution_shown_at = now
            state.updated_at = now
            db.merge(state)
        db.commit()
        if calls:
            spend_alert(before, before + cost, self.settings.monthly_budget_usd, month_key(now))


def spend_alert(before: float, after: float, cap: float, month: str) -> float | None:
    """Log once per threshold crossed by this turn; return the highest fraction crossed, if any."""
    crossed = [f for f in ALERT_FRACTIONS if before < f * cap <= after]
    if crossed:
        log.warning("COST ALERT: tutor spend for %s reached %d%% of the $%.2f cap ($%.4f).",
                    month, round(crossed[-1] * 100), cap, after)
    return crossed[-1] if crossed else None


def progress_summary(db: DBSession, user: User, index: ContentIndex) -> dict:
    rows = db.execute(select(Record).where(Record.user_id == user.id, Record.deleted.is_(False))).scalars().all()
    by_kind: dict[str, list[dict]] = {}
    for r in rows:
        if r.data is not None:
            by_kind.setdefault(r.kind, []).append(r.data)
    done = [p.get("lessonId") for p in by_kind.get("progress", []) if p.get("status") == "done"]
    quizzes = sorted(by_kind.get("quizAttempts", []), key=lambda q: q.get("createdAt", ""))[-10:]
    best: dict[str, str] = {}
    order = {"failed": 0, "partly": 1, "passed": 2}
    for s in by_kind.get("submissions", []):
        pid, res = s.get("problemId"), s.get("result", "failed")
        if pid and order.get(res, 0) >= order.get(best.get(pid, "failed"), 0):
            best[pid] = res
    today = datetime.now(UTC).isoformat()
    due = [r.get("key") for r in by_kind.get("revisions", []) if str(r.get("dueAt", "9999")) <= today]
    current = next((m.get("value") for m in by_kind.get("meta", []) if m.get("key") == "currentPath"), None)
    return {
        "synced": bool(rows),
        "note": None if rows else "Nothing synced yet: the learner's progress lives in their browser until they sync.",
        "current_path": current,
        "lessons_done": [{"id": i, "title": index.title(i)} for i in done if i][:60],
        "recent_quiz_scores": [{"lesson": q.get("lessonId"), "score": q.get("score")} for q in quizzes],
        "problems": {
            "solved": sorted(p for p, r in best.items() if r == "passed"),
            "partly": sorted(p for p, r in best.items() if r == "partly"),
            "not_yet": sorted(p for p, r in best.items() if r == "failed"),
        },
        "revision_due": due[:30],
        "projects": [{"id": a.get("projectId"), "status": a.get("status"), "scores": a.get("scores") or {}}
                     for a in by_kind.get("projectAttempts", []) if a.get("projectId")][:20],
    }
