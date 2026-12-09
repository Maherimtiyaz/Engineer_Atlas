---
id: lesson.backend.deploy.ci-github-actions
title: Continuous integration with GitHub Actions
type: text
track: devops
topics: [CI/CD, GitHub Actions]
est_min: 45
objectives:
  - Explain what continuous integration checks on every push and pull request, and why it must be automatic.
  - Write a GitHub Actions workflow that installs pinned dependencies and runs ruff and pytest.
  - Run the same checks locally before pushing, and read a failing lint or test step.
prerequisites: [lesson.backend.deploy.containerise-fastapi]
real_world: >
  Teams protect the main branch with CI: a pull request cannot be merged until the workflow is green. It
  catches the unused import, the badly formatted file and the broken endpoint before a reviewer looks at
  the change, and long before a user does.
visual: |
  git push / pull request
          │
          ▼
  GitHub Actions runner (fresh ubuntu-latest machine)
    1. checkout code
    2. set up Python 3.13
    3. pip install -r requirements-dev.txt
    4. ruff check .            ── fails? ──► red ✗, later steps skipped
    5. ruff format --check .   ── fails? ──► red ✗
    6. pytest -q               ── fails? ──► red ✗
          │ all passed
          ▼
     green ✓  ──►  the pull request can be merged
visual_alt: >
  A git push or pull request starts a GitHub Actions run on a fresh ubuntu-latest machine. The steps run in
  order: check out the code, set up Python 3.13, install the dev requirements, run ruff check, run ruff
  format check, and run pytest. If any step fails the run turns red and later steps are skipped. If all pass
  the run is green and the pull request can be merged.
visual_caption: Each step must pass before the next one runs; any failure turns the run red.
references:
  - {resource: github-actions-docs, role: primary, note: "Start with the quickstart, then keep the workflow syntax reference open while you write the file."}
  - {resource: pytest-docs, role: secondary, note: "Look up the `pythonpath` and `testpaths` options in the configuration reference."}
walkthrough: |
  # Same app as the Docker lesson, plus three files:

  # requirements-dev.txt   (the app's packages plus the tools CI needs, all pinned)
  -r requirements.txt
  pytest==9.2.0
  httpx2==2.18.0
  ruff==0.17.6

  # pyproject.toml   (lets plain `pytest` import the `app` package from the project root)
  [tool.pytest.ini_options]
  pythonpath = ["."]
  testpaths = ["tests"]

  # .github/workflows/ci.yml
  name: CI

  on:
    push:
      branches: [main]
    pull_request:

  permissions:
    contents: read

  jobs:
    test:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v7
        - uses: actions/setup-python@v7
          with:
            python-version: "3.13"
            cache: pip
        - name: Install dependencies
          run: pip install -r requirements-dev.txt
        - name: Lint
          run: ruff check .
        - name: Check formatting
          run: ruff format --check .
        - name: Test
          run: pytest -q

  # tests/conftest.py   (CI has no real database; give the required setting a test value)
  import os

  # Set before app.main is imported, because it reads settings at import time.
  os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://lab:lab@localhost/test")

  # Run the same steps locally, in a fresh virtual environment, before you push:
  $ pip install -r requirements-dev.txt
  $ ruff check .
  All checks passed!
  $ ruff format --check .
  5 files already formatted
  $ pytest -q
  3 passed, 1 warning in 0.35s

  # Add an unused `import os` at the top of app/main.py and lint again (output shortened):
  $ ruff check .
  I001 [*] Import block is un-sorted or un-formatted
   --> app/main.py:1:1
  F401 [*] `os` imported but unused
   --> app/main.py:1:8
  Found 2 errors.
  [*] 2 fixable with `--fix`.
  $ echo $?
  1
  # A non-zero exit code is what turns the CI step red.
guided_exercise: >
  Add `requirements-dev.txt`, `pyproject.toml`, `tests/conftest.py` and the workflow to your Docker-lesson
  project. Run the four local commands and get them all passing. Then remove the `[tool.pytest.ini_options]`
  section and run `pytest -q` again: collection fails with `ModuleNotFoundError: No module named 'app'`. Put
  it back. Finally add the unused import, confirm `ruff check .` exits with 1, and fix it with
  `ruff check --fix .`.
independent_exercise: >
  Check your workflow file before you push it: parse it with `yaml.safe_load` in Python and list the step
  names, then misspell `runs-on` as `run-on` and see that a workflow linter such as `actionlint` reports the
  missing `runs-on`. Then push the project to a GitHub repository of your own, open a pull request with a
  deliberately failing test, and find the red step and its log in the Actions tab.
quiz:
  - id: q.deploy.5
    stem: What does CI give a team that running tests locally does not?
    options: ["Faster tests", "It replaces code review", "The same checks run automatically, on a clean machine, for every push and pull request, so nobody can forget or skip them", "It deploys the app to users"]
    answer: 2
    explanation: Local runs depend on the developer remembering and on their machine. CI runs every time, from a fresh checkout, and its result is visible on the pull request.
  - id: q.deploy.6
    stem: "The `Lint` step fails. What happens to the `Test` step that comes after it in the same job?"
    options: ["It is skipped, and the run is marked as failed", "It runs anyway", "It runs twice", "GitHub retries the lint step until it passes"]
    answer: 0
    explanation: Steps run in order and a failing step stops the job by default. Fix lint first, push again, and the whole job reruns.
  - id: q.deploy.7
    stem: Why does the workflow install from a requirements file with pinned versions (`ruff==0.17.6`) instead of `pip install ruff pytest`?
    options: ["Pinned installs are required by GitHub", "Unpinned installs are not cached", "pip cannot install two packages at once", "So CI uses the same versions as your machine; an unpinned tool can release a new version with new rules and turn CI red without any change to your code"]
    answer: 3
    explanation: Pinning makes runs repeatable. You upgrade a tool on purpose, in its own commit, and see what changes.
assignment: >
  Add CI to your bookmarks API: a workflow that runs `ruff check`, `ruff format --check` and `pytest` on every
  push to main and every pull request, with all tools pinned in `requirements-dev.txt`. Show a red run caused
  by a failing test and the green run after the fix.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What CI is for

Continuous integration means every change is checked automatically as soon as it is pushed. A workflow
starts a fresh machine, checks out the code, installs the pinned dependencies and runs your linters and
tests. A green run is the minimum bar for merging; a red run points at the exact step and log line that
failed.

## Anatomy of a workflow

A workflow is a YAML file in `.github/workflows/`. `on` says which events start it, `jobs` holds one or more
jobs, `runs-on` picks the machine, and `steps` run in order. `uses:` runs a published action, such as
checking out the code or installing Python; `run:` runs a shell command. `permissions: contents: read` gives
the workflow's token only the access it needs.

## Make CI boring

CI should run the same commands you run locally, so a red run is never a surprise. Pin tool versions, keep
the commands in one place, and make tests independent of real services: here `conftest.py` supplies a test
`DATABASE_URL`. A failing command returns a non-zero exit code, and that is all CI needs to turn red.
