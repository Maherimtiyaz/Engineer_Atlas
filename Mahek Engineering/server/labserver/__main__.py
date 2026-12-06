"""labserver CLI: serve | migrate | eval | backup | restore | spend."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def migrate() -> None:
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(HERE.parent / "alembic.ini"))
    cfg.set_main_option("script_location", str(HERE.parent / "migrations"))
    command.upgrade(cfg, "head")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="labserver")
    sub = parser.add_subparsers(dest="cmd", required=True)
    serve = sub.add_parser("serve", help="run the API (and the built app if LAB_STATIC_DIR is set)")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    sub.add_parser("migrate", help="create or upgrade the database tables")
    ev = sub.add_parser("eval", help="run the tutor evaluation against the configured model (costs money)")
    ev.add_argument("--file", default=str(HERE.parent / "evals" / "tutor_eval.yaml"))
    ev.add_argument("--only", nargs="*", help="run only these case IDs")
    ev.add_argument("--yes", action="store_true", help="skip the cost confirmation")
    ev.add_argument("--out", help="write the full results as JSON to this file")
    bk = sub.add_parser("backup", help="dump the database (LAB_DATABASE_URL) with a manifest of row counts")
    bk.add_argument("--out", required=True, help="the dump file to write, e.g. backups/lab-2026-12-06.dump")
    rs = sub.add_parser("restore", help="restore a dump into an EMPTY database and check it against its manifest")
    rs.add_argument("dump")
    rs.add_argument("--into", required=True, help="database URL of a new, empty database")
    sub.add_parser("spend", help="show tutor spend per month against the cap")
    args = parser.parse_args(argv)

    if args.cmd == "migrate":
        migrate()
        print("Database is up to date.")
        return 0
    if args.cmd == "serve":
        import logging

        import uvicorn

        # Our own log lines (cost alerts included) go to stderr, where the host collects them.
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

        from .app import create_app

        uvicorn.run(create_app(), host=args.host, port=args.port, proxy_headers=True, server_header=False)
        return 0
    if args.cmd in {"backup", "restore"}:
        from .backup import BackupError, backup, restore
        from .config import from_env

        try:
            if args.cmd == "backup":
                m = backup(from_env().database_url, Path(args.out))
                print(f"Backup written: {args.out} ({m['bytes']} bytes, revision {m['schema_revision']}).")
                print("Rows: " + ", ".join(f"{t} {n}" for t, n in m["counts"].items()))
            else:
                r = restore(Path(args.dump), args.into)
                print(f"Restored and checked: every table's row count matches the backup of {r['backup_created_at']}.")
        except BackupError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        return 0
    if args.cmd == "spend":
        from sqlalchemy import select

        from .config import from_env
        from .db import make_engine, session_factory
        from .models import MonthlySpend

        settings = from_env()
        with session_factory(make_engine(settings.database_url))() as db:
            rows = db.execute(select(MonthlySpend).order_by(MonthlySpend.month.desc()).limit(12)).scalars().all()
        print(f"Monthly cap: ${settings.monthly_budget_usd:.2f}")
        for r in rows:
            pct = float(r.cost_usd) / settings.monthly_budget_usd * 100
            print(f"{r.month}: ${float(r.cost_usd):.4f} ({pct:.0f}%), {r.calls} model calls")
        if not rows:
            print("No tutor spend recorded.")
        return 0
    if args.cmd == "eval":
        from .evals import run_eval

        return run_eval(Path(args.file), only=args.only, assume_yes=args.yes, out=args.out)
    return 1


if __name__ == "__main__":
    sys.exit(main())
