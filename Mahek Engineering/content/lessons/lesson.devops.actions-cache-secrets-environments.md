---
id: lesson.devops.actions-cache-secrets-environments
title: "GitHub Actions: caching, artifacts, secrets and environments"
type: text
track: devops
topics: [CI/CD, GitHub Actions]
est_min: 50
objectives:
  - Speed up workflows with `actions/cache` and a key built from `hashFiles`, and explain what `restore-keys` does on a cache miss.
  - Keep files produced by a job, such as a test report, with `actions/upload-artifact`.
  - Pass secrets and variables to one step through `env`, protect them with environments, and write scripts that read them without ever printing them.
prerequisites: [lesson.devops.actions-triggers-jobs-matrix]
real_world: >
  Every CI run starts on an empty machine, so without caching it downloads the same packages again and
  again. Deployment steps need passwords and tokens, and a leaked token in a public log is a real incident
  that has to be rotated and investigated. Environments with required reviewers are how teams make sure
  nobody, and no compromised pull request, can deploy to production without an approval.
visual: |
  job test (every push and pull request)
    actions/cache   key = pip-Linux-py3.13-<hash of requirements*.txt>
                    hit  ──► restore ~/.cache/pip, install is fast
                    miss ──► try restore-keys prefix "pip-Linux-py3.13-" ──► install ──► save under the new key
    pytest ──► reports/junit.xml ──► upload-artifact "test-report" (kept 7 days, even if tests fail)
        │ needs, only on push to main
        ▼
  job smoke-staging   environment: staging   (protection rules: required reviewers, allowed branches)
    env: SMOKE_TOKEN = ${{ secrets.SMOKE_TOKEN }}  (environment secret, masked as *** in logs)
         STAGING_URL = ${{ vars.STAGING_URL }}     (plain configuration variable)
    python scripts/smoke.py ──► GET STAGING_URL/health with the token
visual_alt: >
  The test job restores a pip cache whose key contains a hash of the requirements files, falling back to an
  older cache with the same prefix on a miss, runs the tests and uploads the report as an artifact even when
  tests fail. On pushes to main, a second job runs in the staging environment, which can require approval;
  it receives a secret token and a URL variable through env and runs a smoke test script.
visual_caption: Caches make runs fast; environments decide who may use which secrets.
references:
  - {resource: github-actions-docs, role: primary, note: "Read the pages on caching dependencies, storing workflow data as artifacts, using secrets, and managing environments for deployment."}
  - {resource: owasp-cheat-sheets, role: secondary, note: "Read the Secrets Management cheat sheet for why secrets belong in a secret store, not in code or logs."}
walkthrough: |
  # A scratch git repository again. Lines starting with $ are typed; the rest is output.
  $ git init -q
  # file: .github/workflows/test-and-smoke.yml
  name: Test and smoke-test staging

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
        - uses: actions/checkout@v6
        - uses: actions/setup-python@v6
          with:
            python-version: "3.13"
        - name: Cache pip downloads
          uses: actions/cache@v5
          with:
            path: ~/.cache/pip
            key: pip-${{ runner.os }}-py3.13-${{ hashFiles('requirements*.txt') }}
            restore-keys: |
              pip-${{ runner.os }}-py3.13-
        - run: pip install -r requirements-dev.txt
        - run: python -m pytest -q --junitxml=reports/junit.xml
        - name: Keep the test report
          if: ${{ always() }}
          uses: actions/upload-artifact@v7
          with:
            name: test-report
            path: reports/
            retention-days: 7

    smoke-staging:
      needs: test
      if: github.event_name == 'push'
      runs-on: ubuntu-latest
      environment:
        name: staging
        url: ${{ vars.STAGING_URL }}
      steps:
        - uses: actions/checkout@v6
        - name: Smoke test
          env:
            STAGING_URL: ${{ vars.STAGING_URL }}
            SMOKE_TOKEN: ${{ secrets.SMOKE_TOKEN }}
          run: python scripts/smoke.py

  $ actionlint
  $ echo $?
  0

  # The smoke test script. It reads both settings from the environment and never prints the token.
  # file: scripts/smoke.py
  import os
  import sys
  import urllib.error
  import urllib.request


  def main() -> int:
      url = os.environ.get("STAGING_URL")
      token = os.environ.get("SMOKE_TOKEN")
      missing = [name for name, value in (("STAGING_URL", url), ("SMOKE_TOKEN", token)) if not value]
      if missing:
          print(f"error: {', '.join(missing)} not set", file=sys.stderr)
          return 2
      request = urllib.request.Request(f"{url}/health", headers={"Authorization": f"Bearer {token}"})
      try:
          with urllib.request.urlopen(request, timeout=5) as response:
              print(f"smoke test passed: {url}/health returned {response.status}")
              return 0
      except urllib.error.HTTPError as e:
          print(f"smoke test failed: {url}/health returned {e.code}", file=sys.stderr)
          return 1


  if __name__ == "__main__":
      sys.exit(main())

  # To try it locally, a fake staging server whose /health wants one bearer token:
  # file: fake_staging.py
  import os
  from http.server import BaseHTTPRequestHandler, HTTPServer

  TOKEN = os.environ["EXPECTED_TOKEN"]


  class Handler(BaseHTTPRequestHandler):
      def do_GET(self):
          ok = self.path == "/health" and self.headers.get("Authorization") == f"Bearer {TOKEN}"
          self.send_response(200 if ok else 401)
          self.end_headers()
          self.wfile.write(b'{"status": "ok"}' if ok else b'{"error": "unauthorized"}')

      def log_message(self, *args):  # keep the terminal quiet
          pass


  HTTPServer(("127.0.0.1", 8090), Handler).serve_forever()

  $ EXPECTED_TOKEN=local-test-token python3 fake_staging.py &
  $ sleep 1
  $ export STAGING_URL=http://127.0.0.1:8090
  $ SMOKE_TOKEN=local-test-token python3 scripts/smoke.py; echo "exit code $?"
  smoke test passed: http://127.0.0.1:8090/health returned 200
  exit code 0
  $ SMOKE_TOKEN=wrong-token python3 scripts/smoke.py; echo "exit code $?"
  smoke test failed: http://127.0.0.1:8090/health returned 401
  exit code 1
  $ python3 scripts/smoke.py; echo "exit code $?"
  error: SMOKE_TOKEN not set
  exit code 2
  $ kill %1

  # How a cache key behaves. This uses the same idea as hashFiles (a hash of the files' contents),
  # not its exact algorithm: the key changes only when a requirements file changes.
  # file: cache_key.py
  import glob
  import hashlib

  digest = hashlib.sha256()
  for path in sorted(glob.glob("requirements*.txt")):
      digest.update(open(path, "rb").read())
  print("pip-Linux-py3.13-" + digest.hexdigest()[:12])

  $ printf 'psycopg[binary]==3.3.10\n' > requirements.txt
  $ python3 cache_key.py
  pip-Linux-py3.13-ea62b658bbff
  $ echo "# a comment in the app" >> scripts/smoke.py
  $ python3 cache_key.py
  pip-Linux-py3.13-ea62b658bbff
  $ printf 'psycopg[binary]==3.3.10\nhttpx==0.28.1\n' > requirements.txt
  $ python3 cache_key.py
  pip-Linux-py3.13-f65a8338c202
guided_exercise: >
  Run the walkthrough locally. Then, in a GitHub repository of your own: create an environment called
  `staging` (Settings, Environments), add a variable `STAGING_URL` and a secret `SMOKE_TOKEN` to it, and
  add yourself as a required reviewer. Push to main and watch the smoke job wait for your approval. While it
  runs, add a step `run: echo "token is $SMOKE_TOKEN"` and check the log: GitHub masks the value as `***`.
  Masking is only a safety net, though; it cannot hide a secret that was changed first (for example
  base64-encoded), so never print secrets at all. Finally run the workflow twice and compare the
  "Cache pip downloads" step: a miss on the first run, a hit on the second.
independent_exercise: >
  Add a `build` job to the workflow that builds a wheel with `python -m build` (or simply zips the `app`
  folder) and uploads it as an artifact named `package`, and change `smoke-staging` to download that artifact
  with `actions/download-artifact` and list its contents before the smoke test. Check the workflow with
  actionlint. Then extend `smoke.py` so it retries up to three times with a short wait on connection errors
  (a freshly deployed service may need a few seconds) but fails at once on a 401, and test both cases against
  `fake_staging.py`.
quiz:
  - id: q.devcicd.5
    stem: "A cache step has `key: pip-${{ runner.os }}-${{ hashFiles('requirements.txt') }}` and `restore-keys: pip-${{ runner.os }}-`. You just added a package to requirements.txt. What happens on the next run?"
    options: ["The run fails", "No cache is used ever again", "The exact key misses; the newest cache whose key starts with the restore-keys prefix is restored, pip installs only what is new, and the result is saved under the new key", "The old cache is used and the new package is never installed"]
    answer: 2
    explanation: A partial restore still saves most downloads. The exact key changes only when the hashed files change.
  - id: q.devcicd.6
    stem: Which is the safest way to give a deployment step an API token?
    options: ["Store it as a secret (ideally an environment secret) and pass it to that one step through `env`", "Write it in the workflow file", "Commit it in a .env file", "Print it in an earlier step so later steps can copy it"]
    answer: 0
    explanation: Secrets are encrypted, masked in logs and only given to the steps you pass them to. Environment secrets are only available to jobs that use that environment.
  - id: q.devcicd.7
    stem: "Why is the upload-artifact step marked `if: always()`?"
    options: ["Artifacts need it", "To upload it twice", "To skip it on pull requests", "So the test report is kept even when the test step failed, which is exactly when you need it"]
    answer: 3
    explanation: By default a step is skipped after an earlier step fails. `always()` runs it anyway.
  - id: q.devcicd.8
    stem: "The smoke job uses `environment: staging`, which has a required reviewer. What happens when a commit is pushed to main?"
    options: ["The job runs at once", "The job is skipped", "The job waits until a listed reviewer approves it, and only then gets the environment's secrets and runs", "The whole workflow is cancelled"]
    answer: 2
    explanation: Protection rules turn a deployment into a deliberate, recorded decision, and keep environment secrets away from jobs nobody approved.
assignment: >
  Add caching, a test-report artifact and a staging smoke test to your project's workflow. Create a
  `staging` environment with a required reviewer, a variable for the URL and a secret for the token. Write a
  short note in your README on where each secret lives, who can approve deployments, and what to do if a
  secret leaks (revoke it, issue a new one, update the secret, and check where the old one was used).
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Caches and artifacts

`actions/cache` saves a folder at the end of a job under a `key` and restores it at the start of later runs
with the same key. Build the key from what decides the folder's contents, typically the runner's OS, the
Python version and `hashFiles('requirements*.txt')`, so it changes when dependencies change. On a miss,
`restore-keys` restores the newest cache whose key starts with a given prefix. `setup-python` can do the same
for pip with `cache: pip`. Artifacts are different: they are files a run produces for people or for later
jobs, such as test reports or built packages, uploaded with `upload-artifact` and fetched with
`download-artifact`.

## Secrets and variables

Repository and environment secrets are encrypted values that workflows read as `secrets.NAME`; configuration
that is not secret goes in variables, read as `vars.NAME`. Pass a secret only to the step that needs it,
through `env`, and let the program read it from the environment. GitHub masks secret values in logs, but
masking is a safety net, not a reason to print them. Workflows started by pull requests from forks do not
receive your secrets, so untrusted code cannot read them.

## Environments

An environment such as `staging` or `production` groups secrets and variables with protection rules:
required reviewers, a wait timer, and which branches may deploy to it. A job that names the environment
waits for those rules before it starts and only then gets the environment's secrets, and GitHub records
each deployment. Use one environment per deployment target and keep production's secrets only there.
