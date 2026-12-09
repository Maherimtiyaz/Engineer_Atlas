"""Acceptance tests for service.py. They call the service directly: no HTTP, no TestClient.

    pytest tests/test_service.py -v
"""
import pytest

from notes_app import service, storage
from notes_app.config import settings
from notes_app.errors import NoteConflict, NoteNotFound
from notes_app.models import Note


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    storage.reset()
    monkeypatch.setattr(settings, "max_notes", 3)


def test_create_returns_new_ids():
    assert service.create_note(Note(title="a")) == 1
    assert service.create_note(Note(title="b")) == 2


def test_duplicate_title_ignores_case():
    service.create_note(Note(title="SQL joins"))
    with pytest.raises(NoteConflict):
        service.create_note(Note(title="sql JOINS"))


def test_limit_from_settings():
    for t in "abc":
        service.create_note(Note(title=t))
    with pytest.raises(NoteConflict):
        service.create_note(Note(title="d"))
    assert storage.count() == 3          # the failed create saved nothing


def test_list_search_and_limit():
    service.create_note(Note(title="sql joins"))
    service.create_note(Note(title="http", body="SQL later"))
    service.create_note(Note(title="python"))
    assert [i for i, _ in service.list_notes(q="sql")] == [1, 2]
    assert len(service.list_notes(limit=2)) == 2
    assert len(service.list_notes()) == 3


def test_get_missing_raises():
    with pytest.raises(NoteNotFound):
        service.get_note(42)


def test_update_keeps_own_title_but_rejects_others():
    service.create_note(Note(title="a"))
    service.create_note(Note(title="b"))
    service.update_note(1, Note(title="a", body="new body"))     # same note, same title: fine
    assert service.get_note(1).body == "new body"
    with pytest.raises(NoteConflict):
        service.update_note(1, Note(title="B"))
    with pytest.raises(NoteNotFound):
        service.update_note(99, Note(title="z"))


def test_delete():
    service.create_note(Note(title="a"))
    service.delete_note(1)
    with pytest.raises(NoteNotFound):
        service.delete_note(1)


def test_service_has_no_http_code():
    import inspect
    source = inspect.getsource(service)
    assert "fastapi" not in source and "HTTPException" not in source and "status_code" not in source, \
        "service.py must not import FastAPI or use HTTP errors"
