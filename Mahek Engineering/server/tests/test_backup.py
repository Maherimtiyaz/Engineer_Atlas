"""M9: a backup restores into an empty database with every row, and a bad restore is refused."""

from __future__ import annotations

import json
import os
import shutil

import pytest
from sqlalchemy import create_engine, text

from labserver.__main__ import main
from labserver.backup import BackupError, backup, manifest_path, restore, table_counts
from tests.conftest import TEST_URL

RESTORE_URL = os.environ.get("LAB_RESTORE_DATABASE_URL", "postgresql+psycopg://lab:lab@localhost:5432/lab_restore")

pytestmark = pytest.mark.skipif(shutil.which("pg_dump") is None, reason="needs the PostgreSQL client tools")


@pytest.fixture
def empty_target():
    eng = create_engine(RESTORE_URL)
    with eng.begin() as c:
        c.execute(text("DROP SCHEMA public CASCADE"))
        c.execute(text("CREATE SCHEMA public"))
    eng.dispose()
    return RESTORE_URL


def some_data(signed_in):
    changes = [{"kind": "notes", "key": f"n{i}", "base_version": 0, "data": {"id": f"n{i}", "body": "x"}}
               for i in range(3)]
    assert signed_in.post("/api/sync", json={"changes": changes}).status_code == 200


def test_backup_then_restore_into_an_empty_database(signed_in, engine, empty_target, tmp_path):
    some_data(signed_in)
    dump = tmp_path / "lab.dump"
    m = backup(TEST_URL, dump)
    assert m["counts"]["records"] == 3 and m["counts"]["users"] == 1 and m["counts"]["sessions"] == 1
    assert m["schema_revision"] and len(m["sha256"]) == 64
    assert json.loads(manifest_path(dump).read_text())["sha256"] == m["sha256"]

    r = restore(dump, empty_target)
    assert r["counts"] == m["counts"] == table_counts(empty_target)
    with create_engine(empty_target).connect() as c:
        assert sorted(c.execute(text("SELECT key FROM records")).scalars()) == ["n0", "n1", "n2"]

    # Restoring again would overwrite: the target now has tables, so it is refused and left alone.
    with pytest.raises(BackupError, match="not empty"):
        restore(dump, empty_target)
    assert table_counts(empty_target) == m["counts"]
    with pytest.raises(BackupError, match="already exists"):
        backup(TEST_URL, dump)


def test_a_damaged_dump_or_a_missing_manifest_is_refused(signed_in, engine, empty_target, tmp_path):
    dump = tmp_path / "lab.dump"
    backup(TEST_URL, dump)
    data = bytearray(dump.read_bytes())
    data[-10] ^= 0xFF
    dump.write_bytes(bytes(data))
    with pytest.raises(BackupError, match="SHA-256"):
        restore(dump, empty_target)
    manifest_path(dump).unlink()
    with pytest.raises(BackupError, match="manifest"):
        restore(dump, empty_target)
    assert table_counts(empty_target) == {}


def test_cli(signed_in, engine, empty_target, tmp_path, monkeypatch, capsys):
    some_data(signed_in)
    monkeypatch.setenv("LAB_DATABASE_URL", TEST_URL)
    dump = tmp_path / "cli.dump"
    assert main(["backup", "--out", str(dump)]) == 0
    assert "records 3" in capsys.readouterr().out
    assert main(["restore", str(dump), "--into", empty_target]) == 0
    assert "every table's row count matches" in capsys.readouterr().out
    assert main(["restore", str(dump), "--into", empty_target]) == 1
    assert "not empty" in capsys.readouterr().err
