"""Database tables. Every table holding learner data has user_id, and every query filters by it."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    github_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    login: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Session(Base):
    """A signed-in browser. Only a SHA-256 hash of the cookie value is stored."""

    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Record(Base):
    """One synced learner record: a row of one of the browser's IndexedDB tables (see sync.KINDS)."""

    __tablename__ = "records"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(40), primary_key=True)
    key: Mapped[str] = mapped_column(String(300), primary_key=True)
    data: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    version: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorTurn(Base):
    """Metadata of one tutor answer. No question text and no code are stored (privacy, AI_TUTOR_DESIGN §6)."""

    __tablename__ = "tutor_turns"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    mode: Mapped[str] = mapped_column(String(20))
    hint_level: Mapped[int | None] = mapped_column(Integer, nullable=True)
    lesson_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    problem_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    model: Mapped[str] = mapped_column(String(80))
    model_calls: Mapped[int] = mapped_column(Integer)
    input_tokens: Mapped[int] = mapped_column(Integer)
    output_tokens: Mapped[int] = mapped_column(Integer)
    cost_usd: Mapped[float] = mapped_column(Numeric(12, 6))
    outcome: Mapped[str] = mapped_column(String(30))
    citations: Mapped[list] = mapped_column(JSONB, default=list)


class HintState(Base):
    __tablename__ = "hint_states"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    problem_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    level: Mapped[int] = mapped_column(Integer, default=0)
    solution_shown_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MonthlySpend(Base):
    """Server-wide AI spend per calendar month (UTC). Not personal data, so deleting an account keeps it:
    otherwise deleting and recreating an account would reset the budget."""

    __tablename__ = "monthly_spend"
    month: Mapped[str] = mapped_column(String(7), primary_key=True)  # "2026-12"
    cost_usd: Mapped[float] = mapped_column(Numeric(12, 6), default=0)
    calls: Mapped[int] = mapped_column(Integer, default=0)


__all__ = ["Base", "User", "Session", "Record", "TutorTurn", "HintState", "MonthlySpend"]
