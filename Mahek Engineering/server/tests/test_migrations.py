from __future__ import annotations

from alembic import command
from sqlalchemy import inspect

from .conftest import alembic_config


def test_migrations_downgrade_and_upgrade_cleanly(engine):
    cfg = alembic_config()
    command.downgrade(cfg, "base")
    assert set(inspect(engine).get_table_names()) <= {"alembic_version"}
    command.upgrade(cfg, "head")
    assert {"users", "sessions", "records", "tutor_turns", "hint_states", "monthly_spend"} <= set(
        inspect(engine).get_table_names())
