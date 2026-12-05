"""Settings, read once from environment variables (see server/README.md for the full list).

No secret has a default. ANTHROPIC_API_KEY is read by the Anthropic SDK itself and never stored here.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_CONTENT_DIR = HERE.parent.parent / "app" / "public" / "data"


def _int_set(raw: str) -> frozenset[int]:
    return frozenset(int(x) for x in raw.replace(" ", "").split(",") if x)


@dataclass(frozen=True)
class Settings:
    env: str = "development"  # development | test | production
    database_url: str = "postgresql+psycopg://lab:lab@localhost:5432/lab_dev"
    public_url: str = "http://localhost:5173"  # where the learner opens the app; the API is served under /api
    github_client_id: str = ""
    github_client_secret: str = ""
    allowed_github_ids: frozenset[int] = field(default_factory=frozenset)
    content_dir: Path = DEFAULT_CONTENT_DIR
    static_dir: Path | None = None  # the built app (app/dist); served at / when set
    tutor_provider: str = "anthropic"  # anthropic | fake | none
    tutor_model: str = "claude-haiku-5-5"
    tutor_effort: str = "medium"
    tutor_max_tokens: int = 4000
    monthly_budget_usd: float = 10.0
    turns_per_minute: int = 6
    turns_per_day: int = 150

    @property
    def secure_cookies(self) -> bool:
        return self.public_url.startswith("https://")

    @property
    def dev_login_enabled(self) -> bool:
        return self.env in {"development", "test"}

    @property
    def github_configured(self) -> bool:
        return bool(self.github_client_id and self.github_client_secret and self.allowed_github_ids)

    def check(self) -> None:
        if self.env not in {"development", "test", "production"}:
            raise ValueError(f"LAB_ENV must be development, test or production, not {self.env!r}")
        if self.env == "production":
            if not self.public_url.startswith("https://"):
                raise ValueError("LAB_PUBLIC_URL must be https:// in production")
            if not self.github_configured:
                raise ValueError("Production needs LAB_GITHUB_CLIENT_ID, LAB_GITHUB_CLIENT_SECRET and "
                                 "LAB_ALLOWED_GITHUB_IDS")
            if self.tutor_provider == "fake":
                raise ValueError("The fake tutor model is for tests only")
        if self.tutor_effort not in {"low", "medium", "high", "xhigh", "max"}:
            raise ValueError("LAB_TUTOR_EFFORT must be low, medium, high, xhigh or max")
        if self.monthly_budget_usd <= 0:
            raise ValueError("LAB_MONTHLY_BUDGET_USD must be positive")


def from_env(env: dict[str, str] | None = None) -> Settings:
    e = os.environ if env is None else env
    static = e.get("LAB_STATIC_DIR")
    s = Settings(
        env=e.get("LAB_ENV", "development"),
        database_url=e.get("LAB_DATABASE_URL", Settings.database_url),
        public_url=e.get("LAB_PUBLIC_URL", Settings.public_url).rstrip("/"),
        github_client_id=e.get("LAB_GITHUB_CLIENT_ID", ""),
        github_client_secret=e.get("LAB_GITHUB_CLIENT_SECRET", ""),
        allowed_github_ids=_int_set(e.get("LAB_ALLOWED_GITHUB_IDS", "")),
        content_dir=Path(e.get("LAB_CONTENT_DIR", str(DEFAULT_CONTENT_DIR))),
        static_dir=Path(static) if static else None,
        tutor_provider=e.get("LAB_TUTOR_PROVIDER", "anthropic"),
        tutor_model=e.get("LAB_TUTOR_MODEL", Settings.tutor_model),
        tutor_effort=e.get("LAB_TUTOR_EFFORT", Settings.tutor_effort),
        tutor_max_tokens=int(e.get("LAB_TUTOR_MAX_TOKENS", Settings.tutor_max_tokens)),
        monthly_budget_usd=float(e.get("LAB_MONTHLY_BUDGET_USD", Settings.monthly_budget_usd)),
        turns_per_minute=int(e.get("LAB_TURNS_PER_MINUTE", Settings.turns_per_minute)),
        turns_per_day=int(e.get("LAB_TURNS_PER_DAY", Settings.turns_per_day)),
    )
    s.check()
    return s
