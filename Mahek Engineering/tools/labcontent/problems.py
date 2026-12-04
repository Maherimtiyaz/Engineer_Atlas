"""`labcontent check-problems`: prove every problem's tests are right.

For each problem, in a separate Python process with a time limit:
- the reference solution must pass every test;
- for a debugging challenge, the buggy starter code must fail at least one test (or time out).
Only our own authored code is run here; learner code is never executed by this tool.
"""

from __future__ import annotations

import json
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_CHILD = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
from labcontent.harness import run_cases
problem = json.load(sys.stdin)
print(json.dumps(run_cases(problem.pop("_source"), problem), default=repr))
"""


@dataclass
class ProblemCheck:
    id: str
    ok: bool
    detail: str


def _run(source: str, problem: dict[str, Any], timeout: float) -> list[dict[str, Any]] | None:
    """None means the run timed out or crashed."""
    payload = json.dumps({**problem, "_source": source})
    tools_dir = str(Path(__file__).resolve().parent.parent)
    try:
        proc = subprocess.run([sys.executable, "-I", "-c", _CHILD, tools_dir], input=payload, capture_output=True,
                              text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None
    if proc.returncode != 0:
        return None
    return json.loads(proc.stdout)


def check_problem(p: dict[str, Any], timeout: float = 10) -> ProblemCheck:
    spec = {k: p.get(k) for k in ("function", "helpers", "compare", "tests")}
    ref = _run(p["reference"], spec, timeout)
    if ref is None:
        return ProblemCheck(p["id"], False, "reference solution crashed or timed out")
    failed = [r for r in ref if not r["passed"]]
    if failed:
        r = failed[0]
        why = r.get("error") or r.get("actual")
        return ProblemCheck(p["id"], False, f"reference fails test {r['case'] + 1}: {why}")
    if p.get("kind") == "debug":
        buggy = _run(p["starter"], spec, timeout=3)
        if buggy is not None and all(r["passed"] for r in buggy):
            return ProblemCheck(p["id"], False, "the buggy starter passes every test, so the tests miss the bug")
    return ProblemCheck(p["id"], True, f"{len(ref)} tests pass")


def check_all(problems: list[dict[str, Any]]) -> list[ProblemCheck]:
    return [check_problem(p) for p in problems]
