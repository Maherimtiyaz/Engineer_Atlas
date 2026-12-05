"""labserver CLI: serve | migrate | eval."""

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
    args = parser.parse_args(argv)

    if args.cmd == "migrate":
        migrate()
        print("Database is up to date.")
        return 0
    if args.cmd == "serve":
        import uvicorn

        from .app import create_app

        uvicorn.run(create_app(), host=args.host, port=args.port, proxy_headers=True)
        return 0
    if args.cmd == "eval":
        from .evals import run_eval

        return run_eval(Path(args.file), only=args.only, assume_yes=args.yes, out=args.out)
    return 1


if __name__ == "__main__":
    sys.exit(main())
