---
id: lesson.backend.deploy.containerise-fastapi
title: Containerise a FastAPI app with Docker
type: text
track: devops
topics: [Docker, Containers, Deployment]
est_min: 55
objectives:
  - Read configuration from environment variables, and stop at startup when a required one is missing.
  - Write a Dockerfile for a FastAPI app that caches dependencies, runs as a non-root user and listens on 0.0.0.0.
  - Build an image, run it with `-e` or `--env-file`, and check it with a `/health` endpoint.
prerequisites: [lesson.backend.fastapi.dependencies-and-testing]
real_world: >
  "It works on my machine" stops mattering once the app ships as an image: the same image, with the same
  Python and the same packages, runs on a laptop, in CI and in production. Only the environment variables
  change between them, so one image can be tested once and promoted from staging to production.
visual: |
  source code ──► docker build ──► image (python + packages + app)  ── same image everywhere
                                        │
          ┌─────────────────────────────┼─────────────────────────────┐
          ▼                             ▼                             ▼
   laptop: APP_ENV=dev          staging: APP_ENV=staging      prod: APP_ENV=prod
   DATABASE_URL=local db        DATABASE_URL=staging db       DATABASE_URL=prod db

  platform ──► GET /health ──► 200 {"status": "ok"} ──► "this container is alive"
visual_alt: >
  Source code goes through docker build to produce one image containing Python, the packages and the app.
  The same image runs on a laptop, in staging and in production; only the environment variables, such as
  APP_ENV and DATABASE_URL, differ. The platform calls GET /health and a 200 response with status ok tells it
  the container is alive.
visual_caption: Build once, configure with environment variables, check with /health.
references:
  - {resource: docker-learn, role: primary, note: "Work through the getting-started guide up to building and running your own image."}
  - {resource: fastapi-tutorial, role: secondary, note: "Reference for the app you are packaging. The same site's Deployment section covers running FastAPI in containers."}
walkthrough: |
  # Layout
  #   requirements.txt  .dockerignore  Dockerfile
  #   app/__init__.py   (empty)
  #   app/settings.py   app/main.py

  # app/settings.py
  import os
  from dataclasses import dataclass


  @dataclass(frozen=True)
  class Settings:
      app_env: str
      database_url: str
      log_level: str


  def load_settings() -> Settings:
      """Read configuration from environment variables, once, at startup."""
      return Settings(
          app_env=os.environ.get("APP_ENV", "dev"),
          database_url=os.environ["DATABASE_URL"],  # required: no safe default
          log_level=os.environ.get("LOG_LEVEL", "INFO"),
      )

  # app/main.py
  from fastapi import FastAPI

  from app.settings import load_settings

  settings = load_settings()  # a missing DATABASE_URL stops the app here
  app = FastAPI()


  @app.get("/health")
  def health() -> dict[str, str]:
      return {"status": "ok", "env": settings.app_env}

  # requirements.txt   (pin exact versions so every build installs the same thing)
  fastapi==0.165.1
  uvicorn==0.55.0

  # .dockerignore   (keep these out of the build context and the image)
  .venv
  __pycache__
  .git
  .env
  tests

  # Dockerfile
  FROM python:3.13-slim

  ENV PYTHONDONTWRITEBYTECODE=1 \
      PYTHONUNBUFFERED=1

  WORKDIR /app

  COPY requirements.txt .
  RUN pip install --no-cache-dir -r requirements.txt

  COPY app ./app

  RUN useradd --create-home appuser
  USER appuser

  EXPOSE 8000
  CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

  # Build, then run without the required variable: the container exits with an error.
  $ docker build -t notes-api .
  $ docker run --rm notes-api
  ...
  KeyError: 'DATABASE_URL'
  $ echo $?
  1

  # Run it properly, in the background, and ask it if it is healthy.
  $ docker run -d --name notes -p 8000:8000 -e APP_ENV=prod \
      -e DATABASE_URL=postgresql+psycopg://lab:lab@db:5432/lab notes-api
  $ curl -s localhost:8000/health
  {"status":"ok","env":"prod"}
  $ docker exec notes whoami
  appuser
  $ docker rm -f notes
guided_exercise: >
  Create the files, build the image and run it twice: once with no `DATABASE_URL` (it should exit with
  `KeyError: 'DATABASE_URL'`) and once with `-e DATABASE_URL=...` (curl `/health`). Then add a comment line to
  `app/main.py`, rebuild with `docker build --progress=plain -t notes-api .` and check that the
  `pip install` step says `CACHED`: only the layers after `COPY app ./app` are rebuilt.
independent_exercise: >
  Put `APP_ENV=staging` and a `DATABASE_URL` in a file called `.env` and run the container with
  `--env-file .env` instead of `-e`; `/health` should report `staging`. Then write two pytest tests for
  `load_settings`: one that sets the variables with `monkeypatch.setenv` and checks the values, and one that
  removes `DATABASE_URL` with `monkeypatch.delenv` and expects `KeyError`.
quiz:
  - id: q.deploy.1
    stem: Why does the Dockerfile copy `requirements.txt` and run `pip install` before copying the `app` folder?
    options: ["pip cannot see Python files", "Docker caches each layer; when only app code changes, the slow install layer is reused", "The order makes the image smaller", "It is required by uvicorn"]
    answer: 1
    explanation: A layer is rebuilt only when what it copies changes. Dependencies change rarely, app code often, so the install step stays cached.
  - id: q.deploy.2
    stem: The container starts, but `curl localhost:8000/health` from the host cannot connect. uvicorn was started with `--host 127.0.0.1`. What is wrong?
    options: ["The image is too old", "Port 8000 is reserved", "FastAPI needs a /health route to start", "Inside a container, 127.0.0.1 is the container itself, so uvicorn must listen on 0.0.0.0 to accept traffic from outside"]
    answer: 3
    explanation: Listening on 0.0.0.0 accepts connections on every network interface of the container, including the one Docker forwards the published port to.
  - id: q.deploy.3
    stem: Why does `load_settings` use `os.environ["DATABASE_URL"]` instead of `os.environ.get("DATABASE_URL", "...")` with a default?
    options: ["A missing database URL is a deployment mistake; failing at startup shows it at once, instead of the app running against the wrong database", "get() is slower", "Defaults are not allowed in dataclasses", "Docker cannot pass that variable"]
    answer: 0
    explanation: Fail fast on required settings. Give defaults only to values that are safe everywhere, such as a log level.
  - id: q.deploy.4
    stem: Where should a production database password live?
    options: ["Hard-coded in settings.py", "In the Dockerfile with ENV", "In an environment variable (or a secret store) supplied when the container runs, never in the image", "In requirements.txt"]
    answer: 2
    explanation: Anything baked into the image can be read by anyone who can pull it. The image holds code; the environment holds configuration and secrets.
assignment: >
  Containerise your bookmarks API: move every setting (database URL, environment name, log level) into
  environment variables read once at startup, add `/health`, a `.dockerignore` and a Dockerfile that runs
  as a non-root user. Show `docker run` with an `--env-file` and the `/health` response.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Configuration comes from the environment

Code is the same in every environment; configuration is not. Read settings such as the database URL, the
environment name and the log level from environment variables, once, at startup, into a small `Settings`
object. Give a default only when it is safe everywhere, and let a missing required value stop the app at once.
Secrets never go in the code or the image.

## The Dockerfile, line by line

`FROM python:3.13-slim` is a small official Python base. `PYTHONUNBUFFERED=1` sends `print` and log output
straight to the container's logs. Copying `requirements.txt` and installing before copying the app lets
Docker reuse the install layer when only your code changes. `.dockerignore` keeps the virtual environment,
`.git`, `.env` and tests out of the image. `USER appuser` means a bug in the app does not run as root. `CMD`
starts uvicorn on `0.0.0.0` so traffic from outside the container can reach it.

## A health endpoint

Platforms and load balancers call a cheap endpoint such as `GET /health` to learn whether a container is
alive, and restart or stop routing to it when it is not. Keep it fast and free of side effects. In the
observability lesson you will add a separate readiness check that also tests the database.
