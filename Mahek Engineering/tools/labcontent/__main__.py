"""Command line: `labcontent validate <content>` or `labcontent build <content> <out>`."""

from __future__ import annotations

import argparse
import sys

from .compile import compile_content
from .load import load_content
from .validate import ValidationError, collect_errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="labcontent")
    sub = parser.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("validate", help="check the content and report every error")
    v.add_argument("content")
    b = sub.add_parser("build", help="validate, then compile to JSON")
    b.add_argument("content")
    b.add_argument("out")
    imp = sub.add_parser("atlas-import", help="write a review file from the Engineer's Atlas index.html")
    imp.add_argument("index_html")
    imp.add_argument("out")
    args = parser.parse_args(argv)

    if args.cmd == "atlas-import":
        from .atlas_import import write_review
        summary = write_review(args.index_html, args.out)
        print("review file written: " + ", ".join(f"{v} {k}" for k, v in summary.items()))
        return 0


    content = load_content(args.content)
    if args.cmd == "validate":
        errors = collect_errors(content)
        for e in errors:
            print(f"error: {e}", file=sys.stderr)
        print(f"{len(errors)} error(s)")
        return 1 if errors else 0
    try:
        stats = compile_content(content, args.out)
    except ValidationError as exc:
        print(exc, file=sys.stderr)
        return 1
    print("built " + ", ".join(f"{v} {k}" for k, v in stats.items()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
