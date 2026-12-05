"""Alembic environment: migrations run against LAB_DATABASE_URL."""

from __future__ import annotations

from alembic import context
from sqlalchemy import create_engine

from labserver.config import from_env
from labserver.models import Base

target_metadata = Base.metadata


def run() -> None:
    url = context.config.attributes.get("url") or from_env().database_url
    engine = create_engine(url)
    with engine.connect() as conn:
        context.configure(connection=conn, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


run()
