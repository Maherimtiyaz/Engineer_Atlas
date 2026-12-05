"""Shared FastAPI dependencies: settings, database session, the signed-in user, and the CSRF check."""

from __future__ import annotations

import hashlib
from collections.abc import Iterator
from datetime import UTC, datetime

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session as DBSession

from .config import Settings
from .models import Session, User

SESSION_DAYS = 30
CSRF_HEADER = "X-Lab-CSRF"


def cookie_name(settings: Settings) -> str:
    # The __Host- prefix makes the browser refuse the cookie unless it is Secure, host-only and Path=/.
    return "__Host-lab_session" if settings.secure_cookies else "lab_session"


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_db(request: Request) -> Iterator[DBSession]:
    with request.app.state.sessionmaker() as s:
        yield s


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current_user_or_none(request: Request, db: DBSession = Depends(get_db),
                         settings: Settings = Depends(get_settings)) -> User | None:
    token = request.cookies.get(cookie_name(settings))
    if not token:
        return None
    row = db.execute(
        select(User).join(Session, Session.user_id == User.id)
        .where(Session.token_hash == hash_token(token), Session.expires_at > datetime.now(UTC))
    ).scalar_one_or_none()
    return row


def current_user(user: User | None = Depends(current_user_or_none)) -> User:
    if user is None:
        raise HTTPException(401, detail={"code": "signed_out", "message": "Sign in first."})
    return user


def csrf_check(request: Request, settings: Settings = Depends(get_settings)) -> None:
    """For state-changing requests: a custom header (a cross-site form cannot send one, and a cross-site fetch
    with it needs a CORS preflight we never answer) plus, when the browser sends Origin, our own origin."""
    if request.headers.get(CSRF_HEADER) != "1":
        raise HTTPException(403, detail={"code": "csrf", "message": "Missing request header."})
    origin = request.headers.get("origin")
    allowed = {settings.public_url, str(request.base_url).rstrip("/")}
    if origin and origin.rstrip("/") not in allowed:
        raise HTTPException(403, detail={"code": "csrf", "message": "Cross-site request refused."})
