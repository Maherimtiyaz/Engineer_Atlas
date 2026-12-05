"""Tests run against a real PostgreSQL database (LAB_TEST_DATABASE_URL). Its tables are dropped and rebuilt
with the Alembic migrations at the start of the run, and emptied before every test."""

from __future__ import annotations

import os
from dataclasses import replace
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from labserver.app import create_app
from labserver.config import Settings
from labserver.tutor.adapter import FakeAdapter

ROOT = Path(__file__).resolve().parents[1]
TEST_URL = os.environ.get("LAB_TEST_DATABASE_URL", "postgresql+psycopg://lab:lab@localhost:5432/lab_test")
TABLES = ["tutor_turns", "hint_states", "records", "sessions", "users", "monthly_spend"]


def alembic_config() -> Config:
    cfg = Config(str(ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(ROOT / "migrations"))
    cfg.attributes["url"] = TEST_URL
    return cfg


@pytest.fixture(scope="session")
def engine():
    eng = create_engine(TEST_URL)
    with eng.begin() as c:
        c.execute(text("DROP SCHEMA public CASCADE"))
        c.execute(text("CREATE SCHEMA public"))
    command.upgrade(alembic_config(), "head")
    yield eng
    eng.dispose()


@pytest.fixture(autouse=True)
def clean(engine):
    with engine.begin() as c:
        c.execute(text(f"TRUNCATE {', '.join(TABLES)} RESTART IDENTITY CASCADE"))
    yield


@pytest.fixture
def settings() -> Settings:
    return Settings(env="test", database_url=TEST_URL, public_url="http://testserver", tutor_provider="fake")


@pytest.fixture
def fake() -> FakeAdapter:
    return FakeAdapter()


@pytest.fixture
def make_client(settings, fake):
    def make(adapter=fake, use_default_adapter=True, base_url="http://testserver", **overrides) -> TestClient:
        app = create_app(replace(settings, **overrides), adapter=adapter, use_default_adapter=use_default_adapter)
        client = TestClient(app, base_url=base_url)
        client.headers["X-Lab-CSRF"] = "1"
        return client

    return make


@pytest.fixture
def client(make_client) -> TestClient:
    return make_client()


@pytest.fixture
def signed_in(client) -> TestClient:
    assert client.post("/api/auth/dev-login").status_code == 200
    return client
