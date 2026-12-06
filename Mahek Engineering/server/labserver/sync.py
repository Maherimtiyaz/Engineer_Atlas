"""Sync of learner data between browsers, with conflicts listed instead of overwritten.

Each record is one row of a browser table (KINDS), identified by (kind, key), with a server version.
A browser pushes a change together with the version it last saw (base_version):
- the server's version equals base_version (or the record is new) → accepted, version + 1;
- the server has moved on and holds different data → a conflict: nothing is overwritten, the server's copy is
  returned, and the learner chooses which to keep (choosing "keep mine" pushes again with the newer version);
- the server has moved on but holds the same data → accepted as already in sync.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DBSession

from .deps import cookie_name, csrf_check, current_user, get_db, get_settings
from .models import HintState, Record, TutorTurn, User

router = APIRouter(prefix="/api", tags=["sync"])

# The browser's IndexedDB tables that sync. "meta" carries only the current path (see the app's sync.ts).
KINDS = frozenset({
    "progress", "notes", "saved", "quizAttempts", "enrollments", "assessmentAttempts", "videoProgress",
    "submissions", "revisions", "meta", "projectAttempts",
})
MAX_CHANGES = 500
MAX_RECORD_BYTES = 64_000
DELETE_CONFIRMATION = "delete my data"


class Change(BaseModel):
    kind: str
    key: str = Field(min_length=1, max_length=300)
    base_version: int = Field(ge=0)
    data: dict[str, Any] | None = None  # None means the record was deleted in the browser


class PushBody(BaseModel):
    changes: list[Change] = Field(max_length=MAX_CHANGES)


class DeleteBody(BaseModel):
    confirm: str


def _record_out(r: Record) -> dict:
    return {"kind": r.kind, "key": r.key, "data": r.data, "deleted": r.deleted, "version": r.version,
            "updated_at": r.updated_at.isoformat()}


@router.get("/sync")
def pull(user: User = Depends(current_user), db: DBSession = Depends(get_db)) -> dict:
    rows = db.execute(select(Record).where(Record.user_id == user.id).order_by(Record.kind, Record.key)).scalars()
    return {"records": [_record_out(r) for r in rows]}


@router.post("/sync", dependencies=[Depends(csrf_check)])
def push(body: PushBody, user: User = Depends(current_user), db: DBSession = Depends(get_db)) -> dict:
    for c in body.changes:
        if c.kind not in KINDS:
            raise HTTPException(422, detail={"code": "bad_kind", "message": f"Unknown record kind {c.kind!r}."})
        if c.data is not None and len(json.dumps(c.data)) > MAX_RECORD_BYTES:
            raise HTTPException(413, detail={"code": "too_large", "message": f"Record {c.kind}/{c.key} is too large."})
    results = []
    now = datetime.now(UTC)
    for c in body.changes:
        cur = db.execute(
            select(Record).where(Record.user_id == user.id, Record.kind == c.kind, Record.key == c.key)
            .with_for_update()
        ).scalar_one_or_none()
        deleted = c.data is None
        if cur is None:
            cur = Record(user_id=user.id, kind=c.kind, key=c.key, data=c.data, deleted=deleted, version=1,
                         updated_at=now)
            db.add(cur)
            results.append({"kind": c.kind, "key": c.key, "status": "ok", "version": 1})
        elif cur.version == c.base_version:
            cur.data, cur.deleted, cur.version, cur.updated_at = c.data, deleted, cur.version + 1, now
            results.append({"kind": c.kind, "key": c.key, "status": "ok", "version": cur.version})
        elif cur.deleted == deleted and cur.data == c.data:
            results.append({"kind": c.kind, "key": c.key, "status": "ok", "version": cur.version})
        else:
            results.append({"kind": c.kind, "key": c.key, "status": "conflict", "server": _record_out(cur)})
    db.commit()
    return {"results": results}


@router.get("/me/export")
def export(user: User = Depends(current_user), db: DBSession = Depends(get_db)) -> dict:
    """Everything the server holds about the signed-in learner."""
    records = db.execute(select(Record).where(Record.user_id == user.id).order_by(Record.kind, Record.key)).scalars()
    turns = db.execute(select(TutorTurn).where(TutorTurn.user_id == user.id).order_by(TutorTurn.id)).scalars()
    hints = db.execute(select(HintState).where(HintState.user_id == user.id)).scalars()
    return {
        "format": "mahek-lab-server-export",
        "exported_at": datetime.now(UTC).isoformat(),
        "user": {"login": user.login, "github_id": user.github_id, "created_at": user.created_at.isoformat()},
        "records": [_record_out(r) for r in records],
        "tutor_turns": [{
            "created_at": t.created_at.isoformat(), "mode": t.mode, "hint_level": t.hint_level,
            "lesson_id": t.lesson_id, "problem_id": t.problem_id, "model": t.model, "model_calls": t.model_calls,
            "input_tokens": t.input_tokens, "output_tokens": t.output_tokens, "cost_usd": float(t.cost_usd),
            "outcome": t.outcome, "citations": t.citations} for t in turns],
        "hint_states": [{
            "problem_id": h.problem_id, "level": h.level,
            "solution_shown_at": h.solution_shown_at.isoformat() if h.solution_shown_at else None} for h in hints],
    }


@router.delete("/me", dependencies=[Depends(csrf_check)])
def delete_me(body: DeleteBody, user: User = Depends(current_user), db: DBSession = Depends(get_db),
              settings=Depends(get_settings)) -> Any:
    """Delete the account and every row that belongs to it (sessions, records, tutor history, hints)."""
    if body.confirm != DELETE_CONFIRMATION:
        raise HTTPException(422, detail={"code": "confirm", "message": f'Send confirm: "{DELETE_CONFIRMATION}".'})
    db.execute(delete(User).where(User.id == user.id))
    db.commit()
    resp = JSONResponse({"deleted": True})
    resp.delete_cookie(cookie_name(settings), path="/", secure=settings.secure_cookies, httponly=True, samesite="lax")
    return resp
