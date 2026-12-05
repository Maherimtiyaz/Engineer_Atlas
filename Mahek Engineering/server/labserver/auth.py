"""Sign-in with GitHub (decision D4), limited to an allowlist of GitHub account IDs.

Flow: /api/auth/github/login sets a random state in a short-lived cookie and redirects to GitHub. GitHub
redirects back to /api/auth/github/callback with a code; we check the state, swap the code for a token,
read the account's numeric ID, and sign in only if that ID is allowlisted. The GitHub token is used once and
discarded: we keep only the ID and login. The session is a random token in an HttpOnly cookie; the
database keeps its SHA-256 hash.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DBSession

from .config import Settings
from .deps import (
    SESSION_DAYS,
    cookie_name,
    csrf_check,
    current_user,
    current_user_or_none,
    get_db,
    get_settings,
    hash_token,
)
from .models import Session, User

router = APIRouter(prefix="/api", tags=["auth"])

STATE_COOKIE = "lab_oauth_state"
GITHUB_AUTHORIZE = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN = "https://github.com/login/oauth/access_token"
GITHUB_USER = "https://api.github.com/user"


def _redirect_uri(settings: Settings) -> str:
    return f"{settings.public_url}/api/auth/github/callback"


def _app_url(settings: Settings, result: str) -> str:
    return f"{settings.public_url}/#/tutor?signin={result}"


def start_session(db: DBSession, response: Response, settings: Settings, user: User) -> None:
    token = secrets.token_urlsafe(32)
    db.add(Session(token_hash=hash_token(token), user_id=user.id,
                   expires_at=datetime.now(UTC) + timedelta(days=SESSION_DAYS)))
    db.commit()
    response.set_cookie(cookie_name(settings), token, max_age=SESSION_DAYS * 86400, httponly=True,
                        secure=settings.secure_cookies, samesite="lax", path="/")


def upsert_user(db: DBSession, github_id: int, login: str) -> User:
    user = db.execute(select(User).where(User.github_id == github_id)).scalar_one_or_none()
    if user is None:
        user = User(github_id=github_id, login=login)
        db.add(user)
    else:
        user.login = login
    db.commit()
    return user


@router.get("/auth/github/login")
def github_login(settings: Settings = Depends(get_settings)) -> RedirectResponse:
    if not settings.github_configured:
        raise HTTPException(503, detail={"code": "signin_not_configured",
                                         "message": "GitHub sign-in is not configured on this server."})
    state = secrets.token_urlsafe(24)
    query = urlencode({"client_id": settings.github_client_id, "redirect_uri": _redirect_uri(settings),
                       "state": state, "scope": "", "allow_signup": "false"})
    resp = RedirectResponse(f"{GITHUB_AUTHORIZE}?{query}", status_code=302)
    resp.set_cookie(STATE_COOKIE, state, max_age=600, httponly=True, secure=settings.secure_cookies,
                    samesite="lax", path="/api/auth")
    return resp


@router.get("/auth/github/callback")
def github_callback(request: Request, code: str = "", state: str = "", db: DBSession = Depends(get_db),
                    settings: Settings = Depends(get_settings)) -> RedirectResponse:
    expected = request.cookies.get(STATE_COOKIE)
    if not settings.github_configured or not code or not expected or not secrets.compare_digest(state, expected):
        return _finish(settings, "failed")
    transport = getattr(request.app.state, "github_transport", None)
    try:
        with httpx.Client(transport=transport, timeout=10) as client:
            tok = client.post(GITHUB_TOKEN, headers={"Accept": "application/json"}, data={
                "client_id": settings.github_client_id, "client_secret": settings.github_client_secret,
                "code": code, "redirect_uri": _redirect_uri(settings)})
            access = tok.json().get("access_token") if tok.status_code == 200 else None
            if not access:
                return _finish(settings, "failed")
            me = client.get(GITHUB_USER, headers={"Authorization": f"Bearer {access}",
                                                  "Accept": "application/vnd.github+json"})
            if me.status_code != 200:
                return _finish(settings, "failed")
            profile = me.json()
    except (httpx.HTTPError, ValueError):
        return _finish(settings, "failed")
    github_id, login = int(profile.get("id", 0)), str(profile.get("login", ""))[:100]
    if github_id not in settings.allowed_github_ids:
        return _finish(settings, "denied")
    user = upsert_user(db, github_id, login)
    resp = _finish(settings, "ok")
    start_session(db, resp, settings, user)
    return resp


def _finish(settings: Settings, result: str) -> RedirectResponse:
    resp = RedirectResponse(_app_url(settings, result), status_code=302)
    resp.delete_cookie(STATE_COOKIE, path="/api/auth")
    return resp


@router.post("/auth/dev-login", dependencies=[Depends(csrf_check)])
def dev_login(response: Response, db: DBSession = Depends(get_db), settings: Settings = Depends(get_settings)) -> dict:
    """Local development and tests only: sign in as a fixed local account, no GitHub involved."""
    if not settings.dev_login_enabled:
        raise HTTPException(404)
    user = upsert_user(db, 0, "local-dev")
    start_session(db, response, settings, user)
    return {"login": user.login}


@router.post("/auth/logout", dependencies=[Depends(csrf_check)])
def logout(request: Request, response: Response, db: DBSession = Depends(get_db),
           settings: Settings = Depends(get_settings)) -> dict:
    token = request.cookies.get(cookie_name(settings))
    if token:
        db.execute(delete(Session).where(Session.token_hash == hash_token(token)))
        db.commit()
    response.delete_cookie(cookie_name(settings), path="/", secure=settings.secure_cookies, httponly=True,
                           samesite="lax")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user)) -> dict:
    return {"login": user.login, "github_id": user.github_id}


@router.get("/session")
def session_info(user: User | None = Depends(current_user_or_none), settings: Settings = Depends(get_settings)) -> dict:
    """What the app needs to draw the sign-in area. Never fails for a signed-out browser."""
    return {
        "signed_in": user is not None,
        "login": user.login if user else None,
        "github_signin": settings.github_configured,
        "dev_login": settings.dev_login_enabled,
    }
