---
id: lesson.devops.actions-triggers-jobs-matrix
title: "GitHub Actions in depth: triggers, jobs and matrices"
type: text
track: devops
topics: [CI/CD, GitHub Actions]
est_min: 50
objectives:
  - Choose the events that start a workflow, including branch and path filters, manual runs with inputs and schedules.
  - Order jobs with `needs`, skip them with `if`, cancel outdated runs with `concurrency` and limit them with `timeout-minutes`.
  - Test across Python versions and operating systems with a matrix, using `exclude` and `include`, and predict how many jobs it creates.
prerequisites: [lesson.backend.deploy.ci-github-actions]
real_world: >
  A small project's CI is one job on every push. As a project grows, the workflow has to decide what runs
  when: fast checks on every pull request, the full test matrix before merging, an image build only on main,
  a weekly run that catches breakage from new dependency releases, and a button to run it by hand. Getting
  the triggers and job graph right keeps CI fast and cheap without skipping the checks that matter.
visual: |
  events ──► on: push (main, not docs-only) │ pull_request │ workflow_dispatch (button) │ schedule (cron)
                 │
                 ▼                    needs                      needs + if: push or input
  lint (1 job) ─────────► test matrix ──────────────────────────► image (1 job)
                          os × python-version = 2 × 3 = 6
                          − exclude windows + 3.12      = 5 jobs
                          + include slow-tests on (ubuntu, 3.13): adds a key, still 5 jobs
  concurrency: a new push to the same branch cancels the run that is still going
visual_alt: >
  Four kinds of event start the workflow: push to main unless only docs changed, pull requests, a manual
  button and a weekly schedule. The lint job runs first; the test job needs it and expands into a matrix
  of two operating systems times three Python versions, minus one excluded combination, giving five jobs;
  an include entry adds a slow-tests flag to one of them. The image job needs the tests and runs only on
  pushes or when asked. A newer run on the same branch cancels an older one.
visual_caption: Events decide when a workflow runs; needs, if and the matrix decide what runs.
references:
  - {resource: github-actions-docs, role: primary, note: "Read the pages on events that trigger workflows, using jobs, and running variations of jobs with a matrix."}
  - {resource: github-skills, role: secondary, note: Free hands-on courses that run in your own repository; do the GitHub Actions ones.}
  - {resource: yt-chai-devops, role: optional, note: Hindi DevOps series; use the GitHub Actions videos as a second explanation.}
walkthrough: |
  # Work in a scratch git repository (actionlint looks for .github/workflows in a git project).
  # Tools, installed once inside a virtual environment: pip install actionlint-py==1.7.12.25 pyyaml==6.0.3
  # Lines starting with $ are typed; the rest is output.
  $ git init -q
  # file: .github/workflows/ci.yml
  name: CI

  on:
    push:
      branches: [main]
      paths-ignore: ["docs/**", "**/*.md"]
    pull_request:
    workflow_dispatch:
      inputs:
        build-image:
          description: Also build the Docker image
          type: boolean
          default: false
    schedule:
      - cron: "17 3 * * 1"   # 03:17 UTC every Monday

  permissions:
    contents: read

  concurrency:
    group: ci-${{ github.ref }}
    cancel-in-progress: true

  jobs:
    lint:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v6
        - uses: actions/setup-python@v6
          with:
            python-version: "3.13"
        - run: pip install ruff==0.17.6
        - run: ruff check .

    test:
      needs: lint
      name: test (${{ matrix.os }}, Python ${{ matrix.python-version }})
      runs-on: ${{ matrix.os }}
      timeout-minutes: 15
      strategy:
        fail-fast: false
        matrix:
          os: [ubuntu-latest, windows-latest]
          python-version: ["3.12", "3.13", "3.14"]
          exclude:
            - os: windows-latest
              python-version: "3.12"
          include:
            - os: ubuntu-latest
              python-version: "3.13"
              slow-tests: true
      steps:
        - uses: actions/checkout@v6
        - uses: actions/setup-python@v6
          with:
            python-version: ${{ matrix.python-version }}
        - run: pip install -r requirements-dev.txt
        - run: python -m pytest -q
        - name: Slow tests (one combination only)
          if: ${{ matrix.slow-tests }}
          run: python -m pytest -q -m slow

    image:
      needs: test
      if: github.event_name == 'push' || inputs.build-image
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v6
        - run: docker build --target test .
        - run: docker build -t visits:${{ github.sha }} .

  # No output means actionlint found no problem.
  $ actionlint
  $ echo $?
  0
  # Two typical mistakes: a job name typo in needs, and a misspelled matrix key.
  $ sed -e 's/needs: lint/needs: lnt/' -e 's/matrix.python-version }}$/matrix.pyhton-version }}/' .github/workflows/ci.yml > .github/workflows/broken.yml
  $ actionlint .github/workflows/broken.yml
  .github/workflows/broken.yml:35:3: job "test" needs job "lnt" which does not exist in this workflow [job-needs]
     |
  35 |   test:
     |   ^~~~~
  .github/workflows/broken.yml:56:31: property "pyhton-version" is not defined in object type {os: string; python-version: number; slow-tests: bool} [expression]
     |
  56 |           python-version: ${{ matrix.pyhton-version }}
     |                               ^~~~~~~~~~~~~~~~~~~~~
  $ rm .github/workflows/broken.yml

  # Reading a workflow from Python has one trap: YAML 1.1 reads the bare key `on` as the boolean True.
  $ python3 -c 'import yaml; print(list(yaml.safe_load(open(".github/workflows/ci.yml"))))'
  ['name', True, 'permissions', 'concurrency', 'jobs']

  # How many test jobs will the matrix create? A small model of the documented rules:
  # file: expand_matrix.py
  import itertools

  import yaml


  def expand(matrix: dict) -> list[dict]:
      keys = [k for k in matrix if k not in ("include", "exclude")]
      combos = [dict(zip(keys, values)) for values in itertools.product(*(matrix[k] for k in keys))]
      for ex in matrix.get("exclude", []):        # exclude runs first
          combos = [c for c in combos if not all(c.get(k) == v for k, v in ex.items())]
      for inc in matrix.get("include", []):
          # add the entry's extra keys to every combination it does not contradict ...
          hits = [c for c in combos if all(c[k] == inc[k] for k in keys if k in inc)]
          for c in hits:
              c.update(inc)
          if not hits:                           # ... or, if it fits none, add it as a new job
              combos.append(dict(inc))
      return combos


  workflow = yaml.safe_load(open(".github/workflows/ci.yml"))
  jobs = expand(workflow["jobs"]["test"]["strategy"]["matrix"])
  for job in jobs:
      print(job)
  print(len(jobs), "jobs")

  $ python3 expand_matrix.py
  {'os': 'ubuntu-latest', 'python-version': '3.12'}
  {'os': 'ubuntu-latest', 'python-version': '3.13', 'slow-tests': True}
  {'os': 'ubuntu-latest', 'python-version': '3.14'}
  {'os': 'windows-latest', 'python-version': '3.13'}
  {'os': 'windows-latest', 'python-version': '3.14'}
  5 jobs
guided_exercise: >
  Recreate the workflow in a scratch repository, install actionlint into a virtual environment and get a
  clean run. Then predict, before running `expand_matrix.py`, how many jobs each change gives, and check:
  (a) add `macos-latest` to `os`; (b) add an include entry `{os: ubuntu-latest, python-version: "3.15",
  experimental: true}` (it matches no combination, so it becomes a new job); (c) remove the `exclude`. Then
  break the workflow in two more ways and read actionlint's messages: write the cron as `"17 3 * * 8"`, and
  use `${{ inputs.build-image }}` in a job that has no `workflow_dispatch` input of that name (rename the
  input). If you have a GitHub repository, push the workflow, start it with the "Run workflow" button and
  push twice quickly to see the first run cancelled by `concurrency`.
independent_exercise: >
  Write a second workflow, `nightly.yml`, that runs only on a schedule and by hand, tests the latest three
  Python versions on Ubuntu with `fail-fast: false`, and has a final job that runs `if: failure()` after the
  test job and prints which versions failed (hint: give it `needs: test`). Check it with actionlint and
  extend `expand_matrix.py` with a function that prints the job names the way the `name:` line would show
  them.
quiz:
  - id: q.devcicd.1
    stem: "A matrix has `os: [ubuntu-latest, windows-latest]` and `python-version: [\"3.12\", \"3.13\", \"3.14\"]`, and one exclude entry for windows with 3.12. How many jobs run?"
    options: ["6", "3", "2", "5"]
    answer: 3
    explanation: Two times three is six combinations; the exclude removes one.
  - id: q.devcicd.2
    stem: "What does `concurrency` with `group: ci-${{ github.ref }}` and `cancel-in-progress: true` do?"
    options: ["Runs all jobs at the same time", "When a new run starts for the same branch or ref, the older run still in progress is cancelled", "Limits the workflow to one job", "Retries failed jobs"]
    answer: 1
    explanation: Only the newest commit's result matters, so cancelling outdated runs saves time and runner minutes.
  - id: q.devcicd.3
    stem: "The image job has `needs: test`. One of the five matrix jobs of test fails. What happens to image?"
    options: ["It runs anyway", "It is skipped, because a job it needs did not succeed (unless its `if` uses a function such as always())", "It runs five times", "It waits forever"]
    answer: 1
    explanation: "`needs` means the dependency must succeed. Status functions such as `failure()` or `always()` in `if` change that."
  - id: q.devcicd.4
    stem: Why does a Python script that reads a workflow with `yaml.safe_load` find the key `True` instead of `on`?
    options: ["GitHub renames it", "The file is invalid", "PyYAML follows YAML 1.1, where a bare `on` is a boolean; GitHub's own parser treats it as the key name", "Python strings cannot be `on`"]
    answer: 2
    explanation: Read it with `workflow.get("on", workflow.get(True))`, or quote the key as `"on":` if your tools need it.
assignment: >
  Rework the CI of your own project (or the visits app) into lint, test and image jobs: lint first, a test
  matrix over at least two Python versions, the image build only on pushes to main or a manual run with an
  input, path filters so documentation-only changes skip CI, a concurrency group, and job timeouts. Check it
  with actionlint, push it, and paste the run summary showing the job graph.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Triggers

`on` lists the events that start a workflow. `push` and `pull_request` take `branches` and `paths` (or
`paths-ignore`) filters, so a docs-only change need not run the tests. `workflow_dispatch` adds a "Run
workflow" button, with typed `inputs` that jobs read as `inputs.NAME`. `schedule` takes cron lines in UTC;
GitHub may start scheduled runs late when it is busy, so avoid the top of the hour. Major versions of actions
such as `actions/checkout` move on over time: check each action's page for its current major version, and
let a tool such as Dependabot propose updates.

## The job graph

Jobs run in parallel unless `needs` orders them, and a job is skipped when a job it needs fails. `if` adds
conditions using expressions such as `github.event_name == 'push'` or `github.ref == 'refs/heads/main'`;
status functions such as `failure()` and `always()` run clean-up or reporting jobs after failures.
`timeout-minutes` stops a stuck job long before the default limit, and `concurrency` cancels outdated runs
of the same branch.

## Matrices

`strategy.matrix` runs one job per combination of its lists. `exclude` removes combinations first; then each
`include` entry adds its extra keys to every combination it does not contradict, or becomes a new job if it
fits none. `fail-fast: false` lets the other combinations finish when one fails, so you see every failing
version at once. Use `${{ matrix.KEY }}` in `runs-on`, step inputs, `if` conditions and the job `name`. Check
workflows locally with actionlint before you push; it catches typos in job names, keys and expressions.
