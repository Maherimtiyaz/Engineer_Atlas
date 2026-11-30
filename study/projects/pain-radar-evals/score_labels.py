"""Week 1 · Day 3 — score the pipeline against your labels. Standard library only.

    python score_labels.py evals/labels.csv

Precision: of the posts the pipeline called pain, how many really were?
Recall:    of the posts that really were pain, how many did the pipeline catch?
"""
from __future__ import annotations

import csv
import sys


def prf(rows: list[dict], pred_col: str) -> tuple[float, float, float, dict]:
    tp = fp = fn = tn = 0
    for r in rows:
        truth, pred = r["is_pain"] == "1", r[pred_col] == "1"
        tp += truth and pred
        fp += (not truth) and pred
        fn += truth and not pred
        tn += (not truth) and not pred
    p = tp / (tp + fp) if tp + fp else 0.0
    rc = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * p * rc / (p + rc) if p + rc else 0.0
    return p, rc, f1, {"TP": tp, "FP": fp, "FN": fn, "TN": tn}


def mae(rows: list[dict], pred: str, truth: str) -> str:
    pairs = [(float(r[pred]), float(r[truth])) for r in rows if r[pred] and r[truth]]
    if not pairs:
        return "n/a"
    return f"{sum(abs(a - b) for a, b in pairs) / len(pairs):.2f} (on {len(pairs)} posts)"


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else "evals/labels.csv"
    rows = [r for r in csv.DictReader(open(path, encoding="utf-8")) if r["is_pain"] in ("0", "1")]
    print(f"{len(rows)} labelled posts, {sum(r['is_pain'] == '1' for r in rows)} are real pain\n")
    print(f"{'stage':<22}{'precision':>10}{'recall':>8}{'F1':>6}   counts")
    for name, col in [("regex pre-filter", "regex_hit"), ("full pipeline (LLM)", "llm_is_pain")]:
        p, r, f1, c = prf(rows, col)
        print(f"{name:<22}{p:>10.2f}{r:>8.2f}{f1:>6.2f}   {c}")
    print(f"\nUrgency error (MAE, 0-10 scale): {mae(rows, 'llm_urgency', 'my_urgency')}")
    print(f"WTP error     (MAE, 0-10 scale): {mae(rows, 'llm_wtp', 'my_wtp')}")
    print("\nMissed pain (fix these first):")
    for r in rows:
        if r["is_pain"] == "1" and r["llm_is_pain"] != "1":
            print(f"  [{r['subreddit']}] {r['text'][:90]}")


if __name__ == "__main__":
    main()
