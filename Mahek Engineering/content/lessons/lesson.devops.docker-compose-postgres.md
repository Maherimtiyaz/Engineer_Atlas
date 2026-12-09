---
id: lesson.devops.docker-compose-postgres
title: Docker Compose for an app and PostgreSQL
type: text
track: devops
topics: [Docker, Containers]
est_min: 50
objectives:
  - Describe an app and its PostgreSQL database in one `compose.yaml` with a named volume, a health check and `depends_on`.
  - Keep the database password out of the file with a `.env` file and a required variable.
  - Start, inspect, log, stop and reset the whole stack with `docker compose`, and know which commands delete data.
prerequisites: [lesson.devops.docker-volumes-networks]
real_world: >
  The `docker run` commands from the last lesson work, but nobody wants to type them, and every developer
  would type them a little differently. A compose file writes the whole local stack down once, in the
  repository, so anyone can start the same app, database and network with one command. Many teams also use
  it to run integration tests in CI and to run small production services on a single server.
visual: |
  compose.yaml ──docker compose up -d──►  project "visits"
                                          ├─ network visits_default   (DNS: db, web)
                                          ├─ volume  visits_pgdata    (kept by `down`, deleted by `down -v`)
    db   postgres:17-alpine  ── healthcheck: pg_isready ── healthy ─┐
    web  build: .            ── waits for db healthy (depends_on) ◄─┘ ── published 127.0.0.1:8080
  .env  POSTGRES_PASSWORD=...  ──► fills ${POSTGRES_PASSWORD} in compose.yaml (never committed)
visual_alt: >
  docker compose up reads compose.yaml and creates a project named after the folder, with its own network
  and a named volume. The db service runs PostgreSQL with a health check; the web service is built from the
  Dockerfile and starts only after db reports healthy, publishing port 8080 on the host's loopback address.
  The password comes from a .env file that is not committed.
visual_caption: One file describes the stack; compose creates the network and volume and starts services in order.
references:
  - {resource: docker-learn, role: primary, note: "Read the part on running multi-container applications with Docker Compose."}
  - {resource: yt-chai-devops, role: secondary, note: Hindi DevOps series; use the Docker Compose videos as a second explanation.}
walkthrough: |
  # The project folder is called visits (compose names the network and volume after it) and holds the
  # app, tests, requirements files, Dockerfile and .dockerignore from the multi-stage lesson. Add:
  # file: compose.yaml
  services:
    db:
      image: postgres:17-alpine
      environment:
        POSTGRES_USER: lab
        POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
        POSTGRES_DB: lab
      volumes:
        - pgdata:/var/lib/postgresql/data
      healthcheck:
        test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "lab", "-d", "lab"]
        interval: 2s
        timeout: 3s
        retries: 15

    web:
      build: .
      environment:
        DATABASE_URL: postgresql://lab:${POSTGRES_PASSWORD}@db:5432/lab
      ports:
        - "127.0.0.1:8080:8000"
      depends_on:
        db:
          condition: service_healthy
      restart: unless-stopped

  volumes:
    pgdata:
  # file: .env
  POSTGRES_PASSWORD=local-dev-only
  # .env is already in .dockerignore; also add it to .gitignore so it is never committed.

  # Lines starting with $ are typed; the rest is output.
  $ docker compose config --services
  db
  web
  # Without the .env file, compose refuses to start instead of using an empty password:
  $ mv .env .env.off; docker compose config > /dev/null; mv .env.off .env
  time="2026-12-09T15:23:28Z" level=warning msg="The \"POSTGRES_PASSWORD\" variable is not set. Defaulting to a blank string."
  error while interpolating services.db.environment.POSTGRES_PASSWORD: required variable POSTGRES_PASSWORD is missing a value: set POSTGRES_PASSWORD in .env
  # Build the image and start everything in the background. In a terminal compose draws a live progress
  # display; here grep keeps only the lines that show the start order.
  $ docker compose up -d --build 2>&1 | grep -E 'Container.*(Created|Waiting|Healthy|Started)'
   Container visits-db-1 Created
   Container visits-web-1 Created
   Container visits-db-1 Started
   Container visits-db-1 Waiting
   Container visits-db-1 Healthy
   Container visits-web-1 Started
  $ until curl -sf -o /dev/null localhost:8080/health; do sleep 1; done
  $ docker compose ps --format 'table {{.Service}}\t{{.Status}}\t{{.Ports}}'
  SERVICE   STATUS                   PORTS
  db        Up 3 seconds (healthy)   5432/tcp
  web       Up 1 second              127.0.0.1:8080->8000/tcp
  $ curl -s -w '\n' localhost:8080/notes
  {"page": "/notes", "visits": 1}
  $ curl -s -w '\n' 'localhost:8080/notes?page=2'
  {"page": "/notes", "visits": 2}
  $ docker compose logs web | tail -2
  web-1  | 172.18.0.1 - - [09/Dec/2026 15:23:32] "GET /notes HTTP/1.1" 200 -
  web-1  | 172.18.0.1 - - [09/Dec/2026 15:23:32] "GET /notes?page=2 HTTP/1.1" 200 -
  $ docker compose exec db psql -U lab -d lab -A -c "SELECT * FROM visits"
  page|n
  /notes|2
  (1 row)

  # down removes the containers and the network but keeps the named volume:
  $ docker compose down 2>&1 | grep Removed
   Container visits-web-1 Removed
   Container visits-db-1 Removed
   Network visits_default Removed
  $ docker volume ls --filter name=visits
  DRIVER    VOLUME NAME
  local     visits_pgdata
  $ docker compose up -d > /dev/null 2>&1
  $ until curl -sf -o /dev/null localhost:8080/health; do sleep 1; done
  $ curl -s -w '\n' localhost:8080/notes
  {"page": "/notes", "visits": 3}
  # down -v also deletes the volumes: the data is gone for good.
  $ docker compose down -v > /dev/null 2>&1
  $ docker volume ls --filter name=visits
  DRIVER    VOLUME NAME
guided_exercise: >
  Build the stack and run the walkthrough. Then break it in three ways and read what compose tells you.
  First make the health check ask the wrong port: add `"-p", "5999",` before `"-U"` and run
  `docker compose down -v` and `docker compose up -d`. After about 30 seconds (15 retries, 2 seconds apart)
  compose stops with `dependency failed to start: container visits-db-1 is unhealthy`, and
  `docker compose ps -a` shows web as Created but never started. Put it back and start the stack. Second, stop
  only the database with `docker compose stop db` and request `/notes`: curl reports `Empty reply from server`
  and `docker compose logs web` shows the `psycopg.OperationalError` behind it. Third, change the published
  port to `8081` and run `docker compose up -d` again: compose recreates only the web container, because only
  its definition changed.
independent_exercise: >
  Add a third service, `migrate`, that uses the same image as web, runs once with
  `command: ["python", "-c", "..."]` to create the `visits` table, and exits. Make web depend on it with
  `condition: service_completed_successfully` (and remove the CREATE TABLE from the request handler). Show the
  start order in the output of `docker compose up -d`, and show what happens to web when the migration
  command fails on purpose.
quiz:
  - id: q.devdocker.9
    stem: "What does `depends_on` with `condition: service_healthy` add over a plain `depends_on`?"
    options: ["Nothing", "It restarts the database when the app fails", "It publishes the database port", "Compose waits until the database's health check passes before starting the app, not just until its container has started"]
    answer: 3
    explanation: A started PostgreSQL container may still be initialising. The health check says when it really accepts connections.
  - id: q.devdocker.10
    stem: Which command stops the stack and also deletes the database's data?
    options: ["`docker compose stop`", "`docker compose down -v`", "`docker compose down`", "`docker compose restart`"]
    answer: 1
    explanation: "`down` removes containers and networks but keeps named volumes. `-v` removes the volumes too, so use it only when you want a fresh database."
  - id: q.devdocker.11
    stem: In the web service, why is the database host `db` and not `localhost`?
    options: ["localhost is not allowed in URLs", "Each service runs in its own container; compose puts them on one network where the service name `db` resolves to the database container", "db is a PostgreSQL keyword", "Compose rewrites localhost automatically"]
    answer: 1
    explanation: Inside the web container, localhost is the web container itself, where nothing listens on 5432.
  - id: q.devdocker.12
    stem: What does `${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}` do in compose.yaml?
    options: ["Sets the password to the text after the question mark", "Generates a random password", "Uses the value from the environment or the .env file, and stops with that error message if it is missing or empty", "Asks for the password on the terminal"]
    answer: 2
    explanation: Failing early is better than starting a database with an empty or default password.
assignment: >
  Write a `compose.yaml` for your own API with PostgreSQL (and Redis if it uses one): named volumes, health
  checks, `depends_on` with conditions, the password from `.env`, only the API port published on 127.0.0.1,
  and a `README` section listing the commands to start, follow logs, open psql, stop, and reset the data.
  Commit a `.env.example` with placeholder values, never the real `.env`.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## One file for the whole stack

`compose.yaml` lists services, each with an `image` to pull or a `build` folder with a Dockerfile, plus its
environment, ports, volumes and dependencies. `docker compose up -d` creates a project named after the
folder, a network for it on which every service is reachable by its service name, the named volumes, and
the containers, then leaves them running in the background. `--build` rebuilds images whose source changed.
Running `up -d` again only recreates services whose definition changed.

## Start order and health

`depends_on` controls start order. With `condition: service_healthy` compose waits until the dependency's
`healthcheck` passes; for PostgreSQL that is `pg_isready`. This only helps at start-up: if the database
restarts later, the app must cope by reconnecting or failing a request, and `restart: unless-stopped` brings
a crashed app back.

## Secrets and everyday commands

Compose fills `${NAME}` from your shell environment or a `.env` file next to `compose.yaml`; keep real values
there, out of git, and commit a `.env.example` instead. `docker compose ps` shows status and health,
`logs -f SERVICE` follows output, `exec SERVICE CMD` runs a command inside a running service, `stop` and
`start` pause the stack, `down` removes containers and the network, and `down -v` also deletes volumes and
their data.
