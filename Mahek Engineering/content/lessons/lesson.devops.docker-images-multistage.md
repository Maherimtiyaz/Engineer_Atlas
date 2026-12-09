---
id: lesson.devops.docker-images-multistage
title: Docker images, layers and multi-stage builds
type: text
track: devops
topics: [Docker, Containers]
est_min: 50
objectives:
  - Explain that an image is a stack of read-only layers, one per build instruction, and inspect them with `docker history`.
  - Write a multi-stage Dockerfile whose final image holds only the runtime dependencies and the app, not the test and lint tools.
  - Run tests inside the build with a test stage and `--target`, and explain why a stage the target does not need is skipped.
prerequisites: [lesson.backend.deploy.containerise-fastapi]
real_world: >
  Every image you ship is downloaded by every server and CI job that runs it, and everything inside it is
  something an attacker could use. Teams keep production images small and free of compilers, test tools and
  source files they do not need, and use the same Dockerfile to run the test suite in CI. Multi-stage builds
  are the standard way to do both with one file.
visual: |
  Dockerfile                                 images
  FROM python:3.13-slim AS deps  ─┐
    venv + runtime packages       │──► deps
  FROM deps AS test               │      │
    + pytest, ruff, tests, run    │──► test     (docker build --target test: fails if tests fail)
  FROM python:3.13-slim AS runtime│
    COPY --from=deps /venv ◄──────┘
    COPY app                       ──► runtime  (the image you ship: no pytest, no ruff, no tests)

  an image = read-only layers, bottom to top:  base OS + Python │ /venv │ app code │ user, CMD
visual_alt: >
  Three stages in one Dockerfile. The deps stage builds a virtual environment with the runtime packages.
  The test stage starts from deps, adds the test tools and runs the tests. The runtime stage starts again
  from the slim Python base and copies only the virtual environment from deps and the app code. Below, an
  image is a stack of read-only layers: the base, the venv, the app code, then settings.
visual_caption: Build tools and tests stay in earlier stages; only what the app needs reaches the final image.
references:
  - {resource: docker-learn, role: primary, note: "Read the parts on images and layers and on multi-stage builds."}
  - {resource: yt-chai-devops, role: secondary, note: Hindi DevOps series; use the Docker videos as a second explanation.}
walkthrough: |
  # The same small app is used in all three Docker lessons: a JSON page-visit counter that stores its
  # counts in PostgreSQL. It needs only the standard library and psycopg.
  # file: app/__init__.py

  # file: app/paths.py
  def visit_key(path: str) -> str:
      """Count /Notes, /notes/ and /notes?page=2 as the same page."""
      path = path.split("?", 1)[0].lower()
      return path.rstrip("/") or "/"

  # file: app/main.py
  import json
  import os
  from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

  import psycopg

  from app.paths import visit_key

  DATABASE_URL = os.environ["DATABASE_URL"]  # required: stop at startup if missing


  def count_visit(key: str) -> int:
      with psycopg.connect(DATABASE_URL) as conn:
          conn.execute("CREATE TABLE IF NOT EXISTS visits (page text PRIMARY KEY, n integer NOT NULL)")
          row = conn.execute(
              "INSERT INTO visits VALUES (%s, 1) "
              "ON CONFLICT (page) DO UPDATE SET n = visits.n + 1 RETURNING n",
              (key,),
          ).fetchone()
          return row[0]


  class Handler(BaseHTTPRequestHandler):
      def do_GET(self) -> None:
          if self.path == "/health":
              body = {"status": "ok"}
          else:
              key = visit_key(self.path)
              body = {"page": key, "visits": count_visit(key)}
          data = json.dumps(body).encode()
          self.send_response(200)
          self.send_header("Content-Type", "application/json")
          self.send_header("Content-Length", str(len(data)))
          self.end_headers()
          self.wfile.write(data)


  if __name__ == "__main__":
      print("listening on 0.0.0.0:8000", flush=True)
      ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()

  # file: tests/test_paths.py
  from app.paths import visit_key


  def test_same_page_variants():
      assert visit_key("/Notes/") == visit_key("/notes?page=2") == "/notes"


  def test_root():
      assert visit_key("/") == "/"

  # file: requirements.txt
  psycopg[binary]==3.3.10
  # file: requirements-dev.txt
  -r requirements.txt
  pytest==9.2.0
  ruff==0.17.6
  # file: .dockerignore
  .venv
  __pycache__
  .git
  .env
  # file: Dockerfile.single
  # The simple way, for comparison: one stage, everything installed.
  FROM python:3.13-slim
  WORKDIR /app
  COPY . .
  RUN pip install --no-cache-dir -r requirements-dev.txt
  CMD ["python", "-m", "app.main"]
  # file: Dockerfile
  # Stage 1: install the runtime dependencies into a virtual environment
  FROM python:3.13-slim AS deps
  RUN python -m venv /venv
  ENV PATH=/venv/bin:$PATH
  WORKDIR /src
  COPY requirements.txt .
  RUN pip install --no-cache-dir -r requirements.txt

  # Stage 2: add the dev tools, then lint and test; this stage fails if they fail
  FROM deps AS test
  COPY requirements-dev.txt .
  RUN pip install --no-cache-dir -r requirements-dev.txt
  COPY app ./app
  COPY tests ./tests
  RUN ruff check . && python -m pytest -q

  # Stage 3: the image you ship: a fresh slim base, the venv from stage 1 and the app code
  FROM python:3.13-slim AS runtime
  ENV PYTHONUNBUFFERED=1 PATH=/venv/bin:$PATH
  COPY --from=deps /venv /venv
  WORKDIR /app
  COPY app ./app
  RUN useradd --create-home appuser
  USER appuser
  EXPOSE 8000
  CMD ["python", "-m", "app.main"]

  # Lines starting with $ are typed; the rest is output (image ids and sizes differ on your machine).
  # -q prints only the new image's id.
  $ docker build -q -f Dockerfile.single -t visits:single .
  sha256:2339c4b8025cc969c8a1c34e6a1f33d1a985d79985e70993959ad9756d4a3363
  $ docker build -q --target test -t visits:test .
  sha256:aab12e0129d70857e5c0882634dcca3f7542c00218d8ea24864ce72132c5b80e
  $ docker build -q -t visits:multi .
  sha256:6a3c1ebca800b40c76e778ebc71a6da2d4b690ea35488be3612e56148819adb5
  $ docker image ls visits --format '{{.Tag}}\t{{.Size}}'
  multi	211MB
  test	274MB
  single	263MB
  $ docker run --rm visits:single python -c "import pytest; print('pytest', pytest.__version__)"
  pytest 9.2.0
  $ docker run --rm visits:multi python -c "import pytest"
  Traceback (most recent call last):
    File "<string>", line 1, in <module>
      import pytest
  ModuleNotFoundError: No module named 'pytest'
  $ docker image inspect visits:multi --format '{{.Config.User}} {{.Config.Cmd}}'
  appuser [python -m app.main]
  # The top layers of the final image, newest first. Only RUN and COPY add bytes:
  $ docker history --no-trunc visits:multi --format '{{.Size}}\t{{.CreatedBy}}' | head -8 | cut -c1-60
  0B	CMD ["python" "-m" "app.main"]
  0B	EXPOSE [8000/tcp]
  0B	USER appuser
  69.6kB	RUN /bin/sh -c useradd --create-home appuser # buildk
  24.6kB	COPY app ./app # buildkit
  8.19kB	WORKDIR /app
  26.5MB	COPY /venv /venv # buildkit
  0B	ENV PYTHONUNBUFFERED=1 PATH=/venv/bin:/usr/local/bin:/usr

  # Break a test on purpose. Building the default (last) stage still succeeds, because the
  # runtime stage does not need the test stage, so BuildKit never runs it:
  $ sed -i 's#== "/notes"#== "/notes/"#' tests/test_paths.py
  $ docker build -q -t visits:multi . > /dev/null && echo "runtime build passed"
  runtime build passed
  # Asking for the test stage runs the tests, and the build fails:
  $ docker build --progress=plain --target test -t visits:test . 2>&1 | grep -E "failed|exit code" | tail -2
  0.381 1 failed, 1 passed in 0.02s
  ERROR: failed to build: failed to solve: process "/bin/sh -c ruff check . && python -m pytest -q" did not complete successfully: exit code: 1
  $ sed -i 's#== "/notes/"#== "/notes"#' tests/test_paths.py
guided_exercise: >
  Create the files and run the walkthrough. Then explore the cache: add a comment line to `app/main.py`
  and rebuild with `docker build --progress=plain -t visits:multi .`. The venv steps print `CACHED` and only
  `COPY app ./app` and the steps after it run again. Now add a package to `requirements.txt` (for example
  `httpx`) and rebuild: the `pip install` step and everything after it run again. Finally run
  `docker history visits:single --format '{{.Size}}\t{{.CreatedBy}}' | head -5` and find the layer that
  holds pytest and ruff; note that removing them in a later `RUN pip uninstall` would not make the image
  smaller, because earlier layers stay in the image.
independent_exercise: >
  Make the test stage impossible to skip by accident. Add a line to the runtime stage that depends on the
  test stage, such as `COPY --from=test /src/requirements.txt /tmp/tested.txt`, then show that the default
  build now fails when a test fails and passes when the tests pass. Then write down the trade-off: what does
  a production build now cost, and why do many teams prefer running `docker build --target test` as a
  separate CI step instead?
quiz:
  - id: q.devdocker.1
    stem: In a multi-stage Dockerfile, what ends up in the final image?
    options: ["Every layer from every stage", "Only the layers of the last stage (or the stage named with --target), including files it copies from other stages with COPY --from", "Only the first stage", "Only the files listed in .dockerignore"]
    answer: 1
    explanation: Earlier stages are build helpers. The final stage starts from its own FROM and only gets what it explicitly copies.
  - id: q.devdocker.2
    stem: A Dockerfile has a `test` stage that runs pytest, and a `runtime` stage that does not use it. `docker build .` succeeds although a test fails. Why?
    options: ["Docker ignores test failures", "pytest does not run inside containers", "BuildKit only builds the stages the target stage needs; the test stage is not needed by runtime, so it is skipped", "The build cache hid the failure"]
    answer: 2
    explanation: Run `docker build --target test .` in CI, or make the runtime stage depend on the test stage.
  - id: q.devdocker.3
    stem: "A Dockerfile runs `RUN pip install -r requirements-dev.txt` and later `RUN pip uninstall -y pytest ruff`. Does the image get smaller?"
    options: ["No; the earlier layer that added them is still part of the image, the later layer only hides them", "Yes, by the size of pytest and ruff", "Only if you use -q", "Only on Linux"]
    answer: 0
    explanation: Layers are stacked and read-only. To keep files out of an image, never add them in its stages; multi-stage builds make that easy.
  - id: q.devdocker.4
    stem: Which change to the walkthrough's project makes Docker rerun `pip install -r requirements.txt` in the deps stage?
    options: ["Editing app/main.py", "Editing tests/test_paths.py", "Renaming the image tag", "Editing requirements.txt"]
    answer: 3
    explanation: A step is rebuilt when an instruction or a file it copies changes. The deps stage copies only requirements.txt.
assignment: >
  Convert the Dockerfile of your own Python project (or the bookmarks API) to a multi-stage build with a
  `deps`, a `test` and a `runtime` stage. Report the size of the old and new images, show that pytest is
  missing from the runtime image, and show `docker build --target test` failing on a broken test.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Images are stacks of layers

An image is a list of read-only layers plus some settings (user, command, exposed ports, environment). Each
`RUN`, `COPY` and `ADD` instruction adds a layer holding the files it changed; instructions such as `ENV`,
`USER` and `CMD` only change settings. A container adds one thin writable layer on top. Layers are cached
and shared: images built from the same base share its layers on disk, and a step is reused as long as its
instruction and the files it copies have not changed. Because layers only ever add, deleting a file in a
later step does not shrink the image.

## Multi-stage builds

A Dockerfile can have several `FROM` lines, each starting a stage, and a stage can be named with `AS`. A
later stage copies files from an earlier one with `COPY --from=NAME`. Use earlier stages for heavy work such
as compiling packages, building a virtual environment or running tests, and let the final stage start from a
clean slim base and copy in only the result. Here the runtime image keeps the venv and the app code but not
pytest, ruff, the tests or pip's build files.

## Tests inside the build

`docker build --target test .` builds up to the test stage, so the tests run in exactly the environment the
app will run in, and the build fails if they fail. BuildKit, Docker's builder, skips stages that the
requested target does not need, so a plain `docker build .` does not run the test stage. Run the test target
as its own CI step before building and pushing the runtime image.
