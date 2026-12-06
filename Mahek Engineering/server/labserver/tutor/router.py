"""HTTP endpoints for the tutor."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from ..deps import csrf_check, current_user, get_db
from ..models import User
from .service import Ask, TutorError, TutorService

router = APIRouter(prefix="/api/tutor", tags=["tutor"])


class HistoryItem(BaseModel):
    role: str = Field(pattern="^(learner|tutor)$")
    text: str = Field(max_length=4000)


class AskBody(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    mode: str = Field(default="chat", pattern="^(chat|hint|solution|review)$")
    lesson_id: str | None = Field(default=None, max_length=200)
    problem_id: str | None = Field(default=None, max_length=200)
    project_id: str | None = Field(default=None, max_length=200)
    code: str | None = Field(default=None, max_length=20_000)
    error: str | None = Field(default=None, max_length=4000)
    test_results: str | None = Field(default=None, max_length=4000)
    history: list[HistoryItem] = Field(default_factory=list, max_length=10)
    confirm_solution: bool = False


def get_tutor(request: Request) -> TutorService:
    return request.app.state.tutor


@router.get("/status")
def status(db: DBSession = Depends(get_db), tutor: TutorService = Depends(get_tutor),
           user: User = Depends(current_user)) -> dict:
    return tutor.status(db)


@router.post("/ask", dependencies=[Depends(csrf_check)])
def ask(body: AskBody, db: DBSession = Depends(get_db), tutor: TutorService = Depends(get_tutor),
        user: User = Depends(current_user)):
    try:
        return tutor.ask(db, user, Ask(**body.model_dump(exclude={"history"}),
                                       history=[h.model_dump() for h in body.history]))
    except TutorError as exc:
        return JSONResponse({"detail": {"code": exc.code, "message": exc.message}}, status_code=exc.status)
