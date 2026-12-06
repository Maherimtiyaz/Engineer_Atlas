"""Database backups and a checked restore (M9).

`labserver backup --out FILE` writes a pg_dump custom-format file and FILE.manifest.json: the dump's SHA-256,
the schema revision and the row count of every table at the time of the dump.

`labserver restore FILE --into URL` checks the dump against its manifest, refuses any target database that
already has tables (it never overwrites data), restores, and compares every table's row count with the
manifest. A restore that does not match fails loudly. Run it against a scratch database to test a backup, and
against a new empty database to recover.

The database password never appears on a command line: it is passed to pg_dump and pg_restore in PGPASSWORD.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

from .models import Base

TABLES = sorted(t.name for t in Base.metadata.sorted_tables) + ["alembic_version"]


class BackupError(Exception):
    pass


def _pg_env(url: str) -> dict[str, str]:
    u = make_url(url)
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    env.update({"PGHOST": u.host or "localhost", "PGPORT": str(u.port or 5432), "PGUSER": u.username or "",
                "PGDATABASE": u.database or ""})
    if u.password:
        env["PGPASSWORD"] = u.password
    if "sslmode" in u.query:
        env["PGSSLMODE"] = str(u.query["sslmode"])
    return env


def _run(cmd: list[str], url: str) -> None:
    try:
        done = subprocess.run(cmd, env=_pg_env(url), capture_output=True, text=True, check=False)
    except FileNotFoundError as exc:
        raise BackupError(f"{cmd[0]} is not installed: install the PostgreSQL client tools (version 16)") from exc
    if done.returncode != 0:
        raise BackupError(f"{cmd[0]} failed: {done.stderr.strip()[:2000]}")


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def table_counts(url: str) -> dict[str, int]:
    engine = create_engine(url)
    try:
        with engine.connect() as c:
            present = set(inspect(c).get_table_names())
            return {t: c.execute(text(f'SELECT count(*) FROM "{t}"')).scalar_one() for t in TABLES if t in present}
    finally:
        engine.dispose()


def schema_revision(url: str) -> str | None:
    engine = create_engine(url)
    try:
        with engine.connect() as c:
            if "alembic_version" not in inspect(c).get_table_names():
                return None
            return c.execute(text("SELECT version_num FROM alembic_version")).scalar()
    finally:
        engine.dispose()


def manifest_path(dump: Path) -> Path:
    return dump.with_name(dump.name + ".manifest.json")


def backup(url: str, out: Path) -> dict:
    out = Path(out)
    if out.exists():
        raise BackupError(f"{out} already exists: choose a new file name")
    out.parent.mkdir(parents=True, exist_ok=True)
    _run(["pg_dump", "--format=custom", "--no-owner", "--no-privileges", "--file", str(out)], url)
    manifest = {
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "sha256": sha256(out),
        "bytes": out.stat().st_size,
        "schema_revision": schema_revision(url),
        "counts": table_counts(url),
    }
    manifest_path(out).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def restore(dump: Path, into_url: str) -> dict:
    dump = Path(dump)
    mpath = manifest_path(dump)
    if not mpath.exists():
        raise BackupError(f"{mpath} not found: a dump is restored only with its manifest")
    manifest = json.loads(mpath.read_text(encoding="utf-8"))
    if sha256(dump) != manifest["sha256"]:
        raise BackupError("The dump does not match its manifest (SHA-256 differs): it is damaged or was changed")
    engine = create_engine(into_url)
    try:
        with engine.connect() as c:
            existing = inspect(c).get_table_names()
    finally:
        engine.dispose()
    if existing:
        raise BackupError(f"The target database is not empty ({len(existing)} tables). Restore only into a new, "
                          "empty database; nothing was changed")
    _run(["pg_restore", "--no-owner", "--no-privileges", "--exit-on-error", "--dbname", make_url(into_url)
          .database or "", str(dump)], into_url)
    counts = table_counts(into_url)
    if counts != manifest["counts"]:
        raise BackupError(f"Row counts after restore {counts} differ from the backup {manifest['counts']}")
    revision = schema_revision(into_url)
    if revision != manifest["schema_revision"]:
        raise BackupError(f"Schema revision after restore {revision} differs from {manifest['schema_revision']}")
    return {"counts": counts, "schema_revision": revision, "backup_created_at": manifest["created_at"]}
