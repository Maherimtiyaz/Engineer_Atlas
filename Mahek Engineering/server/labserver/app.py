"""The FastAPI application. The API lives under /api; when LAB_STATIC_DIR is set, the built app is served at /
from the same origin, so the session cookie is first-party and the page's CSP (connect-src 'self') needs no
change."""

from __future__ import annotations

from fastapi import FastAPI, Request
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
    # Added to (not replacing) the page's own meta CSP: a header policy is needed for frame-ancestors.
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Cross-Origin-Opener-Policy": "same-origin",
}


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

    @app.middleware("http")
    async def headers(request: Request, call_next):
        response = await call_next(request)
        for k, v in SECURITY_HEADERS.items():
            response.headers.setdefault(k, v)
        if request.url.path.startswith("/api/"):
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
