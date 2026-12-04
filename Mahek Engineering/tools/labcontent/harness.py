"""Test harness for coding problems (M4).

One source of truth for how a problem's tests run:
- `labcontent check-problems` runs every reference solution against its tests (so tests are known-correct);
- the app offers a downloadable pytest file built from `runner_source()`, which runs the learner's
  `solution.py` against the same cases locally (M4), and later inside the browser with Pyodide (M5).

Cases are function calls: `args` (a list) and `expected`. Optional helpers convert plain lists to linked lists
or binary trees, and a comparison mode handles answers whose order does not matter.
"""

from __future__ import annotations

import json
from typing import Any

COMPARE_MODES = {"exact", "unordered", "unordered_nested", "float"}
HELPERS = {"linked_list", "binary_tree"}

# Kept as plain source so it can be embedded in generated test files and run anywhere (CPython or Pyodide).
HELPER_SOURCE = '''
import json
from collections import deque


class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next


class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right


def to_linked_list(values):
    head = None
    for v in reversed(values):
        head = ListNode(v, head)
    return head


def from_linked_list(node, limit=100_000):
    out = []
    while node is not None and len(out) < limit:
        out.append(node.val)
        node = node.next
    return out


def to_tree(values):
    """Level-order list with None for gaps, e.g. [2, 1, 3] or [1, None, 2]."""
    if not values or values[0] is None:
        return None
    root = TreeNode(values[0])
    queue, i = deque([root]), 1
    while queue and i < len(values):
        node = queue.popleft()
        if i < len(values) and values[i] is not None:
            node.left = TreeNode(values[i])
            queue.append(node.left)
        i += 1
        if i < len(values) and values[i] is not None:
            node.right = TreeNode(values[i])
            queue.append(node.right)
        i += 1
    return root


def from_tree(root):
    out, queue = [], deque([root])
    while queue:
        node = queue.popleft()
        if node is None:
            out.append(None)
            continue
        out.append(node.val)
        queue.append(node.left)
        queue.append(node.right)
    while out and out[-1] is None:
        out.pop()
    return out


def convert_in(value, helper):
    if helper == "linked_list" and isinstance(value, list):
        return to_linked_list(value)
    if helper == "binary_tree" and isinstance(value, list):
        return to_tree(value)
    return value


def convert_out(value, helper):
    # Duck-typed: the learner's own ListNode / TreeNode classes work as long as they have the same fields.
    if helper == "linked_list" and (value is None or (hasattr(value, "val") and hasattr(value, "next"))):
        return from_linked_list(value)
    if helper == "binary_tree" and (value is None or (hasattr(value, "left") and hasattr(value, "right"))):
        return from_tree(value)
    return value


def _norm(x):
    return json.dumps(x, sort_keys=True)


def same(actual, expected, mode):
    if mode == "unordered":
        return isinstance(actual, list) and sorted(map(_norm, actual)) == sorted(map(_norm, expected))
    if mode == "unordered_nested":
        if not isinstance(actual, list):
            return False
        a = sorted(_norm(sorted(x, key=_norm)) for x in actual)
        e = sorted(_norm(sorted(x, key=_norm)) for x in expected)
        return a == e
    if mode == "float":
        return isinstance(actual, (int, float)) and abs(actual - expected) <= 1e-6
    return actual == expected
'''


def run_cases(solution_source: str, problem: dict[str, Any]) -> list[dict[str, Any]]:
    """Run every case in-process. Only for trusted code (our own reference solutions)."""
    ns: dict[str, Any] = {"json": json}
    exec(HELPER_SOURCE, ns)  # noqa: S102 - trusted, authored helper code
    exec(solution_source, ns)  # noqa: S102 - trusted reference solution; learner code never runs here
    fn = ns[problem["function"]]
    helper = problem.get("helpers")
    mode = problem.get("compare", "exact")
    results = []
    for i, case in enumerate(problem.get("tests") or []):
        args = [ns["convert_in"](json.loads(json.dumps(a)), helper) for a in case["args"]]
        try:
            actual = ns["convert_out"](fn(*args), helper)
            ok = ns["same"](actual, case["expected"], mode)
            results.append({"case": i, "passed": bool(ok), "actual": actual})
        except Exception as exc:  # report, do not crash the checker
            results.append({"case": i, "passed": False, "error": f"{type(exc).__name__}: {exc}"})
    return results


def runner_source(problem: dict[str, Any], include_hidden: bool = True) -> str:
    """A self-contained pytest file that imports the learner's solution.py and runs the cases."""
    cases = [c for c in problem.get("tests") or [] if include_hidden or c.get("visible")]
    # One readable case per line. JSON is embedded in a raw triple-quoted string unless that would be unsafe.
    rows = [json.dumps({"args": c["args"], "expected": c["expected"]}, ensure_ascii=False) for c in cases]
    lines = ",\n".join("    " + row for row in rows)
    payload = "[\n" + lines + "\n]"
    literal = f"r'''{payload}'''" if "'''" not in payload and not payload.endswith("\\") else repr(payload)
    return f'''"""Tests for: {problem["title"]} (Mahek's Engineering Lab)

Put your function in solution.py next to this file, then run:  python -m pytest -q {problem_test_filename(problem)}
"""
import json

import pytest

from solution import {problem["function"]}
{HELPER_SOURCE}
CASES = json.loads({literal})
HELPER = {problem.get("helpers")!r}
MODE = {problem.get("compare", "exact")!r}


@pytest.mark.parametrize("case", CASES, ids=[f"case{{i + 1}}" for i in range(len(CASES))])
def test_{problem["function"]}(case):
    args = [convert_in(json.loads(json.dumps(a)), HELPER) for a in case["args"]]
    actual = convert_out({problem["function"]}(*args), HELPER)
    assert same(actual, case["expected"], MODE), f"got {{actual!r}}, expected {{case['expected']!r}}"
'''


def problem_test_filename(problem: dict[str, Any]) -> str:
    return f"test_{problem['id'].removeprefix('problem.').replace('-', '_')}.py"
