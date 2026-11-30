"""Week 1 · Day 1 — pull a random sample of posts into a CSV you label by hand.

Put this file in reddit-pain-radar-worker/scripts/ and run from the worker folder:
    uv run python scripts/sample_for_labeling.py --n 100 --out evals/labels.csv

It samples from ALL fetched posts, including the ones the regex pre-filter
skipped. That matters: if you only label what the pipeline kept, you can never
see what it missed (recall).
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from radar.db.models import RawPost
from radar.db.session import get_session_factory

COLUMNS = [
    # filled by the script (what the pipeline decided)
    "reddit_id", "subreddit", "text", "regex_hit", "llm_is_pain",
    "llm_theme", "llm_urgency", "llm_wtp",
    # filled by YOU (the truth)
    "is_pain", "my_urgency", "my_wtp", "notes",
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--n", type=int, default=100)
    parser.add_argument("--out", default="evals/labels.csv")
    args = parser.parse_args()

    with get_session_factory()() as session:
        posts = session.scalars(
            select(RawPost)
            .options(selectinload(RawPost.signals), selectinload(RawPost.subreddit))
            .order_by(func.random())
            .limit(args.n)
        ).all()

        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        with out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=COLUMNS)
            writer.writeheader()
            for post in posts:
                themed = [s for s in post.signals if s.llm_theme]
                best = max(themed, key=lambda s: s.composite_score or 0, default=None)
                writer.writerow({
                    "reddit_id": post.reddit_id,
                    "subreddit": post.subreddit.name,
                    "text": (post.title + " — " + (post.body or ""))[:400].replace("\n", " "),
                    "regex_hit": int(bool(post.signals)),
                    "llm_is_pain": int(bool(themed)),
                    "llm_theme": best.llm_theme if best else "",
                    "llm_urgency": best.urgency_score if best else "",
                    "llm_wtp": best.wtp_score if best else "",
                    "is_pain": "", "my_urgency": "", "my_wtp": "", "notes": "",
                })
    print(f"Wrote {len(posts)} posts to {out}. Now fill is_pain (1/0), my_urgency and my_wtp (0-10).")


if __name__ == "__main__":
    main()
