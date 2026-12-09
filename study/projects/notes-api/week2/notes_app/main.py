"""main.py — builds the app, reads settings, and maps our errors to status codes."""
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .config import settings
from .errors import NoteConflict, NoteNotFound
from .routes import router

app = FastAPI(title=settings.app_name)
app.include_router(router)


@app.exception_handler(NoteNotFound)
def not_found(request: Request, exc: NoteNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": f"Note {exc.note_id} not found"})


@app.exception_handler(NoteConflict)
def conflict(request: Request, exc: NoteConflict) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": exc.reason})


@app.get("/health")
def health() -> dict:
    return {"app": settings.app_name, "max_notes": settings.max_notes}
