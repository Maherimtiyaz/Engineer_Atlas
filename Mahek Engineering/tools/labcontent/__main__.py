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
    chk = sub.add_parser("check-links", help="check every resource URL (YouTube playlists via oEmbed)")
    chk.add_argument("content")
    chk.add_argument("--update", action="store_true", help="write content/link-status.yaml")
    chk.add_argument("--report", help="write a Markdown report to this file")
    pls = sub.add_parser("playlists", help="expand YouTube playlists into ordered videos (needs YOUTUBE_API_KEY)")
    pls.add_argument("content")
    pls.add_argument("--only", help="expand only this resource id")
    cp = sub.add_parser("check-problems", help="run every reference solution against its tests")
    cp.add_argument("content")
    args = parser.parse_args(argv)

    if args.cmd == "check-problems":
        from .problems import check_all
        results = check_all(load_content(args.content).problems)
        for r in results:
            if not r.ok:
                print(f"FAIL {r.id}: {r.detail}", file=sys.stderr)
        print(f"{sum(r.ok for r in results)} of {len(results)} problems verified")
        return 0 if all(r.ok for r in results) else 1

    if args.cmd == "playlists":
        from .playlists import PlaylistError, expand_all
        content = load_content(args.content)
        try:
            counts = expand_all(args.content, content.resources, only=args.only)
        except PlaylistError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 1
        for rid, n in counts.items():
            print(f"{rid}: {n} videos")
        return 0

    if args.cmd == "check-links":
        from pathlib import Path

        from .links import check_resources, markdown_report, write_status
        content = load_content(args.content)
        results = check_resources(content.resources, content.providers)
        report = markdown_report(results)
        print(report)
        if args.report:
            Path(args.report).write_text(report, encoding="utf-8")
        if args.update:
            write_status(results, Path(args.content) / "link-status.yaml")
        # Broken or wrong-owner links fail the run; "blocked" sites need a person and do not fail it.
        return 1 if any(r.status in ("broken", "owner_mismatch") for r in results) else 0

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
