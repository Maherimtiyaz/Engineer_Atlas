---
id: lesson.sef.advanced.packaging-typing-property-tests
title: Code quality at scale - packaging, strict mypy, pre-commit and Hypothesis
type: text
track: python
topics: [Packaging, Type hints, Testing]
est_min: 70
objectives:
  - Lay out a package with `src/` and a `pyproject.toml` (metadata, a console script, a build backend and dev dependencies), build it with `uv build`, and test the installed wheel outside the project.
  - Run mypy with `strict = true`, and fix untyped functions and `Any` values that leak out of `json.load` by checking data at the boundary.
  - Run ruff and mypy on every commit with local pre-commit hooks, and handle a hook that changes files.
  - Write property-based tests with Hypothesis, choose strategies that reach the bug, and make a failing run repeatable.
prerequisites: [lesson.sef.debugging.venv-ruff-and-mypy, lesson.sef.testing.fixtures-and-parametrize]
real_world: >
  A script that one person runs becomes a library ten services import. At that point "it works on my
  machine" is not enough: the package has to install cleanly, its types are a contract other code relies on,
  every commit is checked the same way, and tests must cover inputs nobody thought to write down. Teams
  enforce this with pyproject.toml, a strict type checker, hooks that run before code leaves a laptop, and
  property-based tests that search for the input that breaks a rule.
visual: |
  slugkit/
  ├── pyproject.toml          [project] + [project.scripts] + [build-system] + [tool.mypy] strict
  ├── .pre-commit-config.yaml local hooks: ruff check --fix, ruff format, mypy src tests
  ├── src/slugkit/            the package (tests cannot import it by accident from the repo root)
  │   ├── __init__.py  core.py  cli.py
  └── tests/test_slugify.py   examples  +  properties checked on generated inputs

  git commit ──► hooks ──► pass? ──► commit recorded          uv build ──► dist/*.whl ──► fresh venv
                    └── fail or files changed: fix, git add, commit again        └── run `slugkit` from /tmp
visual_alt: >
  A project tree: pyproject.toml holds project metadata, a console script, the build system and strict mypy
  settings; .pre-commit-config.yaml defines local hooks for ruff check, ruff format and mypy; the package
  lives in src/slugkit with __init__.py, core.py and cli.py; tests/test_slugify.py holds example tests and
  property tests. Below, a commit runs the hooks first and is recorded only if they pass; if a hook fails or
  changes files you fix, re-add and commit again. uv build makes a wheel in dist, which is installed into a
  fresh virtual environment and run from /tmp.
visual_caption: The same checks run on every commit, and the thing you test is the thing you ship.
references:
  - {resource: python-tutorial, role: primary, note: "Read 'Packages' in chapter 6, 'Modules', for how a package directory and imports fit together."}
  - {resource: pytest-docs, role: secondary, note: "Read 'Good Integration Practices' for test layout and why a src layout tests the installed package."}
  - {resource: pep-484, role: optional, note: "Background on what a type checker may assume about Any and unannotated functions."}
walkthrough: |
  # Run with Python 3.13 and uv 0.11 on Linux; uv resolved mypy 2.4.1, ruff 0.17.6, pytest 9.2.0,
  # Hypothesis 6.170.35 and pre-commit 4.7.0. Messages can change between versions, and hashes always differ.
  # 1. A src-layout package: the code lives in src/, so tests can only import the installed package.
  $ mkdir -p slugkit/src/slugkit slugkit/tests && cd slugkit && git init -q
  $ cat > pyproject.toml <<'EOF'
  [project]
  name = "slugkit"
  version = "0.1.0"
  description = "Turn titles into URL slugs."
  readme = "README.md"
  requires-python = ">=3.12"
  dependencies = []          # a library states ranges here; exact pins belong in uv.lock

  [project.scripts]
  slugkit = "slugkit.cli:main"   # installs a `slugkit` command that calls main()

  [dependency-groups]
  dev = ["pytest>=8", "hypothesis>=6", "mypy>=1.10", "ruff>=0.5", "pre-commit>=3"]

  [build-system]
  requires = ["uv_build>=0.11,<0.12"]
  build-backend = "uv_build"

  [tool.mypy]
  strict = true

  [tool.ruff.lint]
  select = ["E", "F", "I", "UP", "B"]
  EOF
  $ echo "# slugkit" > README.md && printf '.venv/\ndist/\n__pycache__/\n.hypothesis/\n.mypy_cache/\n' > .gitignore
  $ cat > src/slugkit/__init__.py <<'EOF'
  """Turn titles into URL slugs."""

  from slugkit.core import slugify

  __all__ = ["slugify"]
  EOF
  $ cat > src/slugkit/core.py <<'EOF'
  import re
  import unicodedata

  _NON_ALNUM = re.compile(r"[^a-z0-9]+")


  def slugify(text: str, max_len: int = 50) -> str:
      ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
      slug = _NON_ALNUM.sub("-", ascii_text.lower()).strip("-")
      return slug[:max_len]
  EOF
  $ cat > src/slugkit/cli.py <<'EOF'
  import argparse
  import json

  from slugkit import slugify


  def load_titles(path):
      with open(path) as f:
          return json.load(f)


  def main(argv: list[str] | None = None) -> int:
      parser = argparse.ArgumentParser(prog="slugkit")
      parser.add_argument("titles", nargs="*")
      parser.add_argument("--from-json", metavar="FILE")
      args = parser.parse_args(argv)
      titles = list(args.titles)
      if args.from_json:
          titles += load_titles(args.from_json)
      for title in titles:
          print(slugify(title))
      return 0
  EOF
  $ cat > tests/test_slugify.py <<'EOF'
  import re

  from hypothesis import given, settings
  from hypothesis import strategies as st

  from slugkit import slugify

  SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
  # Title-like text: letters, digits, spaces and punctuation, so cuts often land near a separator.
  TITLES = st.text(alphabet="ab1 -,!é", max_size=40)


  def is_slug(s: str) -> bool:
      return s == "" or SLUG.fullmatch(s) is not None


  def test_examples() -> None:
      assert slugify("Hello, World!") == "hello-world"
      assert slugify("Crème brûlée") == "creme-brulee"


  @settings(max_examples=300)
  @given(TITLES, st.integers(min_value=1, max_value=30))
  def test_slug_shape(text: str, max_len: int) -> None:
      slug = slugify(text, max_len)
      assert len(slug) <= max_len
      assert is_slug(slug), repr(slug)


  @given(st.text())
  def test_idempotent(text: str) -> None:
      assert slugify(slugify(text)) == slugify(text)
  EOF
  $ uv sync -q && uv run pytest -q --tb=short -p no:cacheprovider --hypothesis-seed=0
  .F.                                                                      [100%]
  =================================== FAILURES ===================================
  _______________________________ test_slug_shape ________________________________
  tests/test_slugify.py:23: in test_slug_shape
      @given(TITLES, st.integers(min_value=1, max_value=30))
                     ^^^
  tests/test_slugify.py:27: in test_slug_shape
      assert is_slug(slug), repr(slug)
  E   AssertionError: '1-'
  E   assert False
  E    +  where False = is_slug('1-')
  E   Failing test case: test_slug_shape(
  E       text='1-1',
  E       max_len=2,
  E   )
  =========================== short test summary info ============================
  FAILED tests/test_slugify.py::test_slug_shape - AssertionError: '1-'
  1 failed, 2 passed in 1.40s
  # Hypothesis generated inputs, found one that breaks the property and shrank it to a small failing case.
  # --hypothesis-seed=0 makes this run repeatable; without it each run explores different inputs.
  # The bug: cutting to max_len can stop right after a hyphen. Fix: strip hyphens again after the cut.
  $ sed -i 's/    return slug\[:max_len\]/    return slug[:max_len].rstrip("-")/' src/slugkit/core.py
  $ uv run pytest -q -p no:cacheprovider
  ...                                                                      [100%]
  3 passed in 0.27s
  # 2. mypy in strict mode: no untyped functions, and no Any leaking out of a typed function.
  $ uv run mypy src tests
  src/slugkit/cli.py:7: error: Function is missing a type annotation  [no-untyped-def]
  src/slugkit/cli.py:19: error: Call to untyped function "load_titles" in typed context  [no-untyped-call]
  Found 2 errors in 1 file (checked 4 source files)
  # Fix: annotate, and check the shape of the JSON at the boundary instead of trusting it.
  $ cat > src/slugkit/cli.py <<'EOF'
  import argparse
  import json


  from slugkit import slugify


  def load_titles(path: str) -> list[str]:
      with open(path) as f:
          data = json.load(f)  # typed as Any: mypy cannot know what the file holds
      if not isinstance(data, list) or not all(isinstance(t, str) for t in data):
          raise ValueError(f"{path}: expected a JSON list of strings")
      return data


  def main(argv: list[str] | None = None) -> int:
      parser = argparse.ArgumentParser(prog="slugkit")
      parser.add_argument("titles", nargs="*")
      parser.add_argument("--from-json", metavar="FILE")
      args = parser.parse_args(argv)
      titles: list[str] = list(args.titles)
      if args.from_json:
          titles += load_titles(args.from_json)
      for title in titles:
          print(slugify(title))
      return 0
  EOF
  $ uv run mypy src tests
  Success: no issues found in 4 source files
  # 3. pre-commit: run the same checks on every commit. Local hooks reuse the project's own pinned tools.
  $ cat > .pre-commit-config.yaml <<'EOF'
  repos:
    - repo: local
      hooks:
        - id: ruff-check
          name: ruff check
          entry: uv run ruff check --fix
          language: system
          types: [python]
        - id: ruff-format
          name: ruff format
          entry: uv run ruff format
          language: system
          types: [python]
        - id: mypy
          name: mypy --strict
          entry: uv run mypy src tests
          language: system
          types: [python]
          pass_filenames: false   # type-check the whole project, not only the changed files
  EOF
  $ uv run pre-commit install
  pre-commit installed at .git/hooks/pre-commit
  $ git add . && git commit -qm "Add slugkit"
  ruff check...............................................................Failed
  - hook id: ruff-check
  - exit code: 1
  - files were modified by this hook

  E501 Line too long (96 > 88)
    --> tests/test_slugify.py:9:89
     |
   8 | SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
   9 | # Title-like text: letters, digits, spaces and punctuation, so cuts often land near a separator.
     |                                                                                         ^^^^^^^^
  10 | TITLES = st.text(alphabet="ab1 -,!é", max_size=40)
     |

  Found 2 errors (1 fixed, 1 remaining).

  ruff format..............................................................Passed
  mypy --strict............................................................Passed
  # The commit was stopped. ruff fixed the import block itself (so the file changed: review and re-add it),
  # and one line is too long, which needs a person. Shorten it, re-add, and commit again.
  $ sed -i 's/^# Title-like text: letters, digits, spaces and punctuation, so cuts often land near a separator.$/# Title-like text, so cuts often land near a separator./' tests/test_slugify.py
  $ git diff --stat
   src/slugkit/cli.py    | 1 -
   tests/test_slugify.py | 2 +-
   2 files changed, 1 insertion(+), 2 deletions(-)
  $ git add . && git commit -qm "Add slugkit" && git log --oneline
  ruff check...............................................................Passed
  ruff format..............................................................Passed
  mypy --strict............................................................Passed
  c3c7b79 Add slugkit
  # 4. Build the package and prove the installed wheel works outside the project folder.
  $ uv build -q && ls dist
  slugkit-0.1.0-py3-none-any.whl
  slugkit-0.1.0.tar.gz
  $ unzip -l dist/slugkit-0.1.0-py3-none-any.whl | grep -E "slugkit/|entry_points"
          0  1980-01-01 00:00   slugkit/
         91  1980-01-01 00:00   slugkit/__init__.py
        790  1980-01-01 00:00   slugkit/cli.py
        309  1980-01-01 00:00   slugkit/core.py
         46  1980-01-01 00:00   slugkit-0.1.0.dist-info/entry_points.txt
  $ uv venv -q /tmp/slugkit-check && uv pip install -q --python /tmp/slugkit-check/bin/python dist/slugkit-0.1.0-py3-none-any.whl
  $ cd /tmp && /tmp/slugkit-check/bin/slugkit "Crème brûlée: a recipe" && rm -rf /tmp/slugkit-check
  creme-brulee-a-recipe
guided_exercise: >
  Run the walkthrough. Then measure how reliable a property test is. Undo the fix in core.py, delete the
  `@settings(max_examples=300)` line, and run `rm -rf .hypothesis && uv run pytest -q -k shape` ten times,
  counting failures. Hypothesis tries 100 examples by default; in 20 clean runs here it found the bug 16
  times, and with plain `st.text()` and max_len up to 80 only 8 times in 20. Put the settings line back
  (40 out of 40 here). Now run once without deleting `.hypothesis`: a failure found earlier is replayed first
  from that local database. Finally remove the two `isinstance` lines from load_titles and run mypy: strict
  mode reports `Returning Any from function declared to return "list[str]"`.
independent_exercise: >
  Add `format_duration(seconds: int) -> str` (for example 5400 becomes "1h30m0s") and
  `parse_duration(text: str) -> int` to slugkit. Write one property test that
  `parse_duration(format_duration(n)) == n` for `st.integers(min_value=0, max_value=10**7)`, and one that
  parse_duration raises ValueError for any text that does not match your format. Keep `uv run mypy src tests`
  clean under strict, commit through the hooks, rebuild the wheel, and check the new functions from a fresh
  virtual environment.
quiz:
  - id: q.sefadv.9
    stem: Why put the package in `src/slugkit/` instead of `slugkit/` at the project root?
    options:
      - "Python cannot import from the project root"
      - "Tests then import the installed package, so a file missing from the wheel or a wrong entry point fails in your tests instead of for your users"
      - "It makes the wheel smaller"
      - "mypy only checks code in src/"
    answer: 1
    explanation: With a flat layout the repository folder shadows the installed package, so tests can pass against files that never ship. The src layout removes that accident.
  - id: q.sefadv.10
    stem: "Under `strict = true`, `def load(path: str) -> list[str]: return json.load(open(path))` is reported. Which fix makes the type true at run time, not only for mypy?"
    options:
      - "Add `# type: ignore` to the line"
      - "Change the return type to Any"
      - "Check that the value is a list of strings and raise ValueError otherwise, then return it"
      - "Wrap it in `cast(list[str], ...)`"
    answer: 2
    explanation: json.load returns Any, so mypy cannot know what the file holds. cast and ignore silence the checker but keep the lie; a check at the boundary makes the declared type a fact.
  - id: q.sefadv.11
    stem: A pre-commit hook prints `files were modified by this hook` and the commit is not recorded. What do you do?
    options:
      - "Review the change the hook made, git add the files, and commit again"
      - "Commit with --no-verify, because the hook already fixed it"
      - "Uninstall pre-commit"
      - "Nothing; the commit was recorded with the fixes"
    answer: 0
    explanation: The fixes are in your working folder but not in the staging area. Re-adding them, after reading them, is what makes the commit contain what the hooks checked.
assignment: >
  Turn one of your own scripts into a src-layout package with a console script, strict mypy, local pre-commit
  hooks and at least two Hypothesis properties. Show `uv build` output, the wheel installed into a fresh
  virtual environment running your command, and one bug (or one wrong assumption) a property test or strict
  mypy found.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Packaging with pyproject.toml

`[project]` names the package, its version, the Python versions it supports and its runtime dependencies;
`[project.scripts]` turns a function into a command; `[build-system]` names the backend that builds the wheel.
A library states compatible ranges (`>=2,<3`) so it can live alongside other packages, while an application
pins exact versions in a lock file such as `uv.lock`. Keep code in `src/` so tests run against the installed
package, and before releasing install the built wheel into a fresh environment and run it from another folder:
that is the check that catches a missing file or a wrong entry point.

## Strict typing and hooks

`strict = true` turns on mypy's stricter checks, among them: every function must be annotated, untyped calls
are errors, and returning `Any` from a typed function is reported. The usual source of `Any` is a boundary such
as `json.load` or a request body; validate it there (by hand or with a model library) and the rest of the code
can trust its types. pre-commit runs hooks on staged files before each commit. Local hooks with `language:
system` use the project's own pinned tools, so a hook and CI agree; hooks from remote repositories pin their own
versions and need network access on first use. Hooks can be skipped with `--no-verify`, so CI must run the same
checks.

## Property-based testing

An example test checks one input you thought of; a property test states a rule (the output is a valid slug,
no longer than max_len; slugifying twice changes nothing) and Hypothesis generates inputs to break it, then
shrinks a failure to a small case. It is a search, not a proof: the strategy decides what it explores, so aim
it at the inputs that matter, raise `max_examples` for important properties, use `--hypothesis-seed` to repeat
a run, and keep a failing case as a normal example test once it is fixed.
