---
id: lesson.sef.debugging.venv-ruff-and-mypy
title: Project tooling - virtual environments with uv, ruff and mypy
type: text
track: python
topics: [Python foundations, Type hints, Packaging]
est_min: 50
objectives:
  - Explain what a virtual environment is, create one with `python -m venv`, and run a project with `uv init`, `uv add --dev`, `uv run` and `uv sync`.
  - Find unused imports, unused variables and unsorted imports with `ruff check`, fix the safe ones with `--fix`, and format code with `ruff format`.
  - Catch a `None` bug before running the code with `mypy`, and know that mypy skips functions that have no type hints.
prerequisites: [lesson.sef.debugging.tracebacks-and-failing-tests, lesson.sef.testing.fixtures-and-parametrize]
real_world: >
  On a team, every project pins its own dependencies in a virtual environment so "works on my machine" means
  the same thing everywhere, and CI runs a linter, a type checker and the tests on every pull request. These
  tools catch a whole class of bugs - a typo, a forgotten import, a value that can be None - in seconds,
  before any reviewer or user sees them.
visual: |
  notes-tool/
  ├── pyproject.toml   ── project name, dependencies, [tool.ruff] and [tool.pytest] settings
  ├── uv.lock          ── exact versions of every package (commit it)
  ├── .venv/           ── the virtual environment: its own python + packages (never commit it)
  ├── notes.py
  └── tests/test_notes.py

  uv run ruff check .   ──► style and simple bugs     (unused import, unused variable)  no code is run
  uv run mypy notes.py  ──► type bugs                  (None where a dict is needed)     no code is run
  uv run pytest         ──► behaviour                  (does it return the right thing?) runs the code
visual_alt: >
  A project folder named notes-tool holds pyproject.toml with the project's dependencies and tool settings,
  uv.lock with exact package versions which should be committed, a .venv folder with the virtual environment
  which should not be committed, notes.py and tests/test_notes.py. Three commands check it: uv run ruff check
  finds style problems and simple bugs such as unused imports without running the code; uv run mypy finds type
  bugs such as using None where a dict is needed, also without running the code; uv run pytest runs the code
  and checks its behaviour.
visual_caption: Linters and type checkers read the code; tests run it. Use all three.
references:
  - {resource: python-tutorial, role: primary, note: "Read chapter 12, 'Virtual Environments and Packages'."}
  - {resource: pep-484, role: secondary, note: "Background on type hints and what a type checker does with them."}
  - {resource: missing-semester, role: optional, note: "The 2020 lecture 'Debugging and Profiling' has a part on static analysis tools such as linters."}
walkthrough: |
  # Run with Python 3.13, uv 0.11, ruff 0.17.6 and mypy 2.4.1. Exact messages can change between versions.

  # 1. The plain-Python way: a virtual environment is a folder with its own python and packages.
  $ python3 -m venv .venv
  $ . .venv/bin/activate              # on Windows: .venv\Scripts\activate
  $ which python
  /home/you/classic/.venv/bin/python
  $ python -m pip install pytest      # installs into .venv only, not system-wide
  $ deactivate

  # 2. The uv way: uv creates the venv, records dependencies and locks exact versions.
  $ uv init --app --name notes-tool notes-tool
  Initialized project `notes-tool` at `/home/you/notes-tool`
  $ cd notes-tool
  $ uv add --dev pytest ruff mypy     # creates .venv and uv.lock, and adds a [dependency-groups] dev list
  $ uv run pytest --version           # runs the tool from the project's .venv; no activate needed
  pytest 9.2.0
  # A teammate who clones the repository runs `uv sync` to get the same versions from uv.lock.

  # Append to pyproject.toml:
  [tool.ruff.lint]
  select = ["E", "F", "I"]   # pycodestyle errors, pyflakes, import sorting

  [tool.pytest.ini_options]
  pythonpath = ["."]         # so tests/ can import notes.py from the project root

  # notes.py (with three kinds of problem in it)
  import os
  import json


  USERS = {1: {"name": "Asha"}, 2: {"name": "Ben"}}


  def find_user(user_id: int) -> dict[str, str] | None:
      return USERS.get(user_id)


  def greeting(user_id: int) -> str:
      user = find_user(user_id)
      return "Hello, " + user["name"]


  def count_words(text: str) -> int:
      words = text.split()
      total = len(words)
      return len(text.split())


  if __name__ == "__main__":
      print(greeting(3))

  $ uv run ruff check --output-format concise .
  notes.py:1:1: I001 [*] Import block is un-sorted or un-formatted
  notes.py:1:8: F401 [*] `os` imported but unused
  notes.py:2:8: F401 [*] `json` imported but unused
  notes.py:19:5: F841 Local variable `total` is assigned to but never used
  Found 4 errors.
  [*] 3 fixable with `--fix` (1 unsafe fix available with `--fix --unsafe-fixes`).

  $ uv run mypy notes.py
  notes.py:14: error: Value of type "dict[str, str] | None" is not indexable  [index]
  Found 1 error in 1 file (checked 1 source file)

  $ uv run python notes.py            # mypy was right: user 3 does not exist
  ...
  TypeError: 'NoneType' object is not subscriptable

  # The fix: remove the unused imports and variable, and handle None.
  def greeting(user_id: int) -> str:
      user = find_user(user_id)
      if user is None:
          return "Hello, stranger"
      return "Hello, " + user["name"]


  def count_words(text: str) -> int:
      return len(text.split())

  # tests/test_notes.py
  from notes import count_words, greeting


  def test_known_user():
      assert greeting(1) == "Hello, Asha"


  def test_unknown_user():
      assert greeting(3) == "Hello, stranger"


  def test_count_words():
      assert count_words("  two   words ") == 2

  $ uv run ruff check .
  All checks passed!
  $ uv run mypy notes.py
  Success: no issues found in 1 source file
  $ uv run pytest -q
  ...                                                                      [100%]
  3 passed in 0.01s
guided_exercise: >
  Follow the walkthrough in an empty folder. Before the fix, run `uv run ruff check --fix .` and see it remove
  the two unused imports, leaving only the F841 warning, which it will not fix on its own
  because deleting the line could change behaviour. Then run mypy and read its one error. Remove the
  `pythonpath` line from pyproject.toml and run `uv run pytest` to see `ModuleNotFoundError: No module named
  'notes'`, then put it back.
independent_exercise: >
  Save this as `ex.py` and predict which tool reports what before running both: a function
  `average(values: list[float]) -> float` that returns `sum(values) / len(values)`, a function
  `label(score: float) -> str` that returns "pass" only when `score >= 50`, and a last line
  `print(average("123"))`. mypy should report a missing return statement and an incompatible argument type,
  while ruff (with the settings above) reports nothing. Then remove all type hints from a copy of `greeting`
  and run mypy again: it reports no issues, because by default it does not check inside functions without
  annotations.
quiz:
  - id: q.debugf.9
    stem: Why does each project get its own virtual environment?
    options: ["Python cannot run without one", "It makes code run faster", "It is needed to use git", "So each project has its own package versions, isolated from other projects and from the system Python"]
    answer: 3
    explanation: Two projects can need different versions of the same package. A venv keeps them apart, and a lock file makes the versions repeatable.
  - id: q.debugf.10
    stem: "Which files from a uv project belong in git?"
    options: ["pyproject.toml and uv.lock, but not .venv", ".venv only", "All three", "None of them"]
    answer: 0
    explanation: The lock file lets everyone rebuild the same environment with `uv sync`. The .venv folder is machine-specific and can always be recreated.
  - id: q.debugf.11
    stem: "`find_user` returns `dict[str, str] | None`, and `greeting` does `user[\"name\"]` without a check. Which tool reports this before the code ever runs?"
    options: ["ruff check", "mypy", "pytest, even without a test for unknown users", "pip"]
    answer: 1
    explanation: mypy follows the declared types and sees that None cannot be indexed. ruff checks style and simple mistakes; pytest only finds it if a test calls greeting with an unknown id.
  - id: q.debugf.12
    stem: "ruff reports `F401 [*] 'os' imported but unused`. What does the [*] mean?"
    options: ["The error is critical", "The rule is experimental", "ruff can fix it automatically with --fix", "The line is in a test file"]
    answer: 2
    explanation: Fixable rules are marked [*]. Fixes that could change behaviour are only applied with --unsafe-fixes.
assignment: >
  Take one of your own small projects, set it up with `uv init` (or add a `pyproject.toml`), add pytest, ruff
  and mypy as dev dependencies, and get `uv run ruff check .`, `uv run mypy .` and `uv run pytest` all passing.
  Add type hints to at least three functions so mypy has something to check, and fix whatever it finds.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Virtual environments and uv

A virtual environment is a folder (usually `.venv`) with its own Python interpreter and its own installed
packages. `python -m venv .venv` makes one, and after `activate`, `pip install` puts packages there instead of
system-wide. uv does the same work faster and records it: `uv init` creates `pyproject.toml`, `uv add` adds a
dependency and writes exact versions to `uv.lock`, `uv run` runs a command inside the project's environment,
and `uv sync` rebuilds that environment from the lock file. Commit `pyproject.toml` and `uv.lock`; ignore
`.venv`.

## Linting and formatting with ruff

`ruff check .` reads your code without running it and reports likely mistakes: unused imports and variables,
undefined names, unsorted imports. Rules marked `[*]` can be fixed with `ruff check --fix .`. `ruff format .`
rewrites the layout in one consistent style, so code review is about logic, not spacing. Choose the rule set
in `[tool.ruff.lint]` in `pyproject.toml` so everyone, and CI, uses the same one.

## Type checking with mypy

mypy reads your type hints and checks that the code agrees with them. Its most useful catch is `None`: if a
function returns `dict | None`, mypy makes you handle `None` before you use the result. It does not run the
code, so it can still miss wrong logic, and by default it skips functions with no annotations at all. Linters,
type checkers and tests catch different bugs; CI usually runs all three.
