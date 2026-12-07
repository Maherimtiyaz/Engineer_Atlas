"""Week 1 Day 6 — first pytest tests for the Notes API.

    pip install pytest
    pytest -v            # run from the day5/ folder
Each test starts with an empty store (see the `client` fixture).
"""
import pytest
from fastapi.testclient import TestClient

from notes_app import storage
from notes_app.config import settings
from notes_app.main import app


@pytest.fixture
def client(monkeypatch):
    storage._notes.clear()                       # fresh, empty store for every test
    monkeypatch.setattr(storage, "_next_id", 1)
    monkeypatch.setattr(settings, "max_notes", 3)  # same limit no matter what .env says
    return TestClient(app)


def test_create_returns_201_and_id(client):
    r = client.post("/notes", json={"title": "sql", "body": "joins"})
    assert r.status_code == 201
    assert r.json() == {"id": 1, "title": "sql", "body": "joins"}


def test_empty_title_is_422(client):
    assert client.post("/notes", json={"title": ""}).status_code == 422


def test_missing_note_is_404(client):
    r = client.get("/notes/99")
    assert r.status_code == 404
    assert r.json()["detail"] == "Note 99 not found"


def test_duplicate_title_is_409(client):
    client.post("/notes", json={"title": "sql"})
    assert client.post("/notes", json={"title": "SQL"}).status_code == 409


def test_note_limit_is_409(client):
    for t in ["a", "b", "c"]:
        client.post("/notes", json={"title": t})
    r = client.post("/notes", json={"title": "d"})
    assert r.status_code == 409
    assert "limit" in r.json()["detail"]


def test_search_and_limit(client):
    client.post("/notes", json={"title": "sql joins"})
    client.post("/notes", json={"title": "http", "body": "sql later"})
    client.post("/notes", json={"title": "python"})
    assert len(client.get("/notes?q=sql").json()) == 2
    assert len(client.get("/notes?limit=1").json()) == 1


def test_delete_then_get_is_404(client):
    client.post("/notes", json={"title": "temp"})
    assert client.delete("/notes/1").status_code == 204
    assert client.get("/notes/1").status_code == 404
