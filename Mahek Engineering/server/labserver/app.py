"""The FastAPI application. The API lives under /api; when LAB_STATIC_DIR is set, the built app is served at /
from the same origin, so the session cookie is first-party and the page's CSP (connect-src 'self') needs no
change."""

from __future__ import annotations

import html
import re
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from . import auth, sync
from .config import Settings, from_env
from .content import ContentIndex
from .db import make_engine, session_factory
from .tutor import router as tutor_router
from .tutor.adapter import AnthropicAdapter, FakeAdapter, ModelAdapter
from .tutor.service import TutorService

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
}
# API responses are JSON: nothing in them should ever load or run.
API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
HSTS = "max-age=31536000; includeSubDomains"
# Larger than any real request (a sync batch is at most 400 small records); stops oversized bodies early.
MAX_BODY_BYTES = 8_000_000
_META_CSP = re.compile(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)"')


def _length(request: Request) -> int:
    value = request.headers.get("content-length", "0").strip()
    return int(value) if value.isdigit() else MAX_BODY_BYTES + 1  # a malformed length is refused


def page_csp(static_dir: str | None) -> str:
    """The app's own CSP, taken from the built index.html (vite.config.ts writes it), plus frame-ancestors,
    which only works as a header. One source of truth: the static build and the server send the same policy."""
    index = Path(static_dir) / "index.html" if static_dir else None
    if index is None or not index.exists():
        return API_CSP
    m = _META_CSP.search(index.read_text(encoding="utf-8"))
    if m is None:
        raise RuntimeError(f"{index} has no Content-Security-Policy meta tag: build the app with `npm run build`")
    return f"{html.unescape(m.group(1))}; frame-ancestors 'none'"


def make_adapter(settings: Settings) -> ModelAdapter | None:
    if settings.tutor_provider == "anthropic":
        return AnthropicAdapter(settings.tutor_model)
    if settings.tutor_provider == "fake":
        return FakeAdapter()
    return None


def create_app(settings: Settings | None = None, adapter: ModelAdapter | None = None,
               use_default_adapter: bool = True) -> FastAPI:
    settings = settings or from_env()
    engine = make_engine(settings.database_url)
    app = FastAPI(title="Mahek's Engineering Lab API", docs_url="/api/docs" if settings.env != "production" else None,
                  redoc_url=None, openapi_url="/api/openapi.json" if settings.env != "production" else None)
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessionmaker = session_factory(engine)
    index = ContentIndex(settings.content_dir)
    if adapter is None and use_default_adapter:
        adapter = make_adapter(settings)
    app.state.tutor = TutorService(settings, index, adapter)

    csp = page_csp(settings.static_dir)

    @app.middleware("http")
    async def headers(request: Request, call_next):
        is_api = request.url.path.startswith("/api/")
        if request.headers.get("transfer-encoding", "").lower() == "chunked":
            response = JSONResponse({"detail": {"code": "length_required", "message": "Send a Content-Length."}},
                                    status_code=411)
        elif _length(request) > MAX_BODY_BYTES:
            response = JSONResponse({"detail": {"code": "too_large", "message": "The request is too large."}},
                                    status_code=413)
        else:
            response = await call_next(request)
        for k, v in SECURITY_HEADERS.items():
            response.headers.setdefault(k, v)
        response.headers["Content-Security-Policy"] = API_CSP if is_api else csp
        if settings.env == "production":
            response.headers["Strict-Transport-Security"] = HSTS
        if is_api:
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health() -> dict:
        with engine.connect() as c:
            c.execute(text("select 1"))
        return {"ok": True, "service": "mahek-lab"}

    app.include_router(auth.router)
    app.include_router(sync.router)
    app.include_router(tutor_router.router)
    if settings.static_dir:
        app.mount("/", StaticFiles(directory=settings.static_dir, html=True), name="app")
    return app
