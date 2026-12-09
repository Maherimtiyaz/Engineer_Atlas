---
id: lesson.devops.docker-volumes-networks
title: Docker volumes and networks
type: text
track: devops
topics: [Docker, Containers]
est_min: 45
objectives:
  - Explain why data written inside a container is lost when the container is removed, and keep it with a named volume.
  - Use a bind mount to give a container a file from the host, read-only.
  - Connect containers on a user-defined network so they reach each other by name, and publish only the ports the host needs.
prerequisites: [lesson.devops.docker-images-multistage]
real_world: >
  Containers are meant to be thrown away and replaced on every deploy, but databases, uploads and caches must
  survive that. Volumes are how they survive. Real applications are also several containers, an API, a
  database, a cache, that must find each other by name without hard-coded IP addresses, while the database
  stays unreachable from outside. Getting this wrong loses data or exposes a database to the internet.
visual: |
  host                                                    labnet (user-defined network, built-in DNS)
  127.0.0.1:8080 ──publish──► web:8000 ──── "db:5432" ───► db:5432       (not published: host cannot reach it)
                                                            │
                              named volume  pgdata ◄────────┘ /var/lib/postgresql/data
                              (kept when db is removed)
  ./init.sql  ──bind mount, read-only──►  db:/docker-entrypoint-initdb.d/init.sql

  container's own writable layer: deleted together with the container
visual_alt: >
  The host publishes only port 8080, forwarded to the web container's port 8000. On the user-defined network
  labnet, web reaches the database by the name db on port 5432; the database port is not published. The
  database keeps its files in the named volume pgdata, which survives when the container is removed. A file
  from the host, init.sql, is bind-mounted read-only into the database container.
visual_caption: Volumes keep data across containers; a user-defined network lets containers find each other by name.
references:
  - {resource: docker-learn, role: primary, note: "Read the parts on persisting data with volumes and bind mounts, and on container networking."}
  - {resource: postgresql-tutorial, role: optional, note: "Background for the psql commands used to check the data."}
walkthrough: |
  # Lines starting with $ are typed; the rest is output. Uses visits:multi from the previous lesson.
  # Container ids, network ids and addresses differ on your machine.

  # 1. Files written inside a container live in its writable layer and go away with it:
  $ docker run --name scratch python:3.13-slim sh -c 'echo hello > /tmp/note.txt; cat /tmp/note.txt'
  hello
  $ docker rm scratch
  scratch
  $ docker run --rm python:3.13-slim cat /tmp/note.txt
  cat: /tmp/note.txt: No such file or directory

  # 2. A named volume outlives containers. init.sql is a bind mount: a host file, shown read-only.
  $ docker volume create pgdata
  pgdata
  $ docker network create labnet
  d077d9d72d1f17d3b81f16dbbb8970509205d2fec85a3f444b0b314960a5a794
  $ printf 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL);\n' > init.sql
  $ docker run -d --name db --network labnet \
      -e POSTGRES_USER=lab -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=lab \
      -v pgdata:/var/lib/postgresql/data \
      -v "$PWD/init.sql:/docker-entrypoint-initdb.d/init.sql:ro" \
      postgres:17-alpine
  a3fad313118ea8af770f4a7273c6bffe0ba95e8350a0cce6e49bb68e7f3f3e1e
  # Wait until it accepts TCP connections. During first-time setup PostgreSQL runs briefly on a local
  # socket only, so checking 127.0.0.1 avoids talking to that temporary server.
  $ until docker exec db pg_isready -q -h 127.0.0.1 -U lab -d lab; do sleep 1; done
  $ docker exec db psql -U lab -d lab -c "INSERT INTO notes (body) VALUES ('survives restarts')"
  INSERT 0 1
  $ docker rm -f db
  db
  $ docker run -d --name db --network labnet \
      -e POSTGRES_USER=lab -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=lab \
      -v pgdata:/var/lib/postgresql/data postgres:17-alpine
  b361bf5a0a05192230addb36de248dbc3e9a02ee729f4140868ce8ecb91e07b1
  $ until docker exec db pg_isready -q -h 127.0.0.1 -U lab -d lab; do sleep 1; done
  # psql -A prints rows unaligned, with | between columns:
  $ docker exec db psql -U lab -d lab -A -c "SELECT * FROM notes"
  id|body
  1|survives restarts
  (1 row)

  # 3. On a user-defined network, Docker's DNS resolves container names; on the default network it does not.
  $ docker run --rm --network labnet python:3.13-slim getent hosts db
  172.18.0.2      db
  $ docker run --rm python:3.13-slim getent hosts db; echo "exit code $?"
  exit code 2
  # The app joins labnet and finds the database as "db". Only the app's port is published, on 127.0.0.1.
  $ docker run -d --name web --network labnet -p 127.0.0.1:8080:8000 \
      -e DATABASE_URL=postgresql://lab:lab@db:5432/lab visits:multi
  57972d09c1945f64f7718fd1cd0b7d3d374d47b568514539300d50e2b26de996
  $ sleep 1
  $ curl -s -w '\n' localhost:8080/notes
  {"page": "/notes", "visits": 1}
  $ curl -s -w '\n' localhost:8080/Notes/
  {"page": "/notes", "visits": 2}
  $ docker exec db psql -U lab -d lab -A -c "SELECT * FROM visits"
  page|n
  /notes|2
  (1 row)
  $ docker port web
  8000/tcp -> 127.0.0.1:8080
  $ docker port db
  $ docker volume ls --filter name=pgdata
  DRIVER    VOLUME NAME
  local     pgdata

  # Clean up. A volume is only deleted when you ask for it explicitly.
  $ docker rm -f web db
  web
  db
  $ docker network rm labnet
  labnet
  $ docker volume rm pgdata
  pgdata
guided_exercise: >
  Run the walkthrough. Then repeat part 2 without `-v pgdata:...` and check `docker volume ls` afterwards:
  the postgres image declares its data folder as a volume, so Docker created an anonymous volume with a
  long random name. Remove the container with `docker rm -f db` and see that the anonymous volume is still
  there but no new container will find it by name; clean it up with `docker volume prune`. Next, try to
  reach the database from the host with `psql -h 127.0.0.1 -U lab` (or
  `python3 -c "import socket; socket.create_connection(('127.0.0.1', 5432), 2)"`): it fails, because port
  5432 was never published. Finally start a second copy of the app on port 8081 on the same network and
  show that both copies share one counter.
independent_exercise: >
  Back up and restore the database volume. With the database running, write its contents to a file on the
  host with `docker exec db pg_dump -U lab lab > backup.sql`. Remove the container and the volume, start a
  fresh database on a new volume, and restore with `docker exec -i db psql -U lab -d lab < backup.sql`.
  Show that the notes and visits tables are back, and write down why copying the volume's files while
  PostgreSQL is running is not a safe backup.
quiz:
  - id: q.devdocker.5
    stem: A PostgreSQL container was started without any volume option you chose, and you run `docker rm -f db` and start a new one with the same command. Where is your data?
    options: ["In an anonymous volume that the new container does not use, so the new database starts empty", "In the new container", "Deleted from the disk at once", "In the image"]
    answer: 0
    explanation: The image declares a volume, so Docker made an anonymous one. Without a name, nothing connects it to the next container. Name your volumes.
  - id: q.devdocker.6
    stem: Two containers are on a user-defined network called labnet. How should the app container address the database container named db?
    options: ["By the database container's IP address, copied from docker inspect", "As `localhost`", "As the host machine's public IP", "As `db`, which Docker's built-in DNS resolves on that network"]
    answer: 3
    explanation: Container IP addresses change when containers are recreated; names do not. Inside a container, localhost is that container itself.
  - id: q.devdocker.7
    stem: What does `-p 127.0.0.1:8080:8000` do?
    options: ["Opens port 8000 on every host address", "Forwards port 8080 on the host's loopback address to port 8000 in the container, so only the host itself can connect", "Connects two containers", "Forwards container port 8080 to host port 8000"]
    answer: 1
    explanation: The format is host-address:host-port:container-port. Leaving out the address publishes on every interface, which may expose the service to the network.
  - id: q.devdocker.8
    stem: When is a bind mount the right choice instead of a named volume?
    options: ["For a database's data files in production", "When the container should see a specific file or folder from the host, such as a config file or your source code during development", "When you want Docker to manage the location", "Never; bind mounts are deprecated"]
    answer: 1
    explanation: Named volumes are managed by Docker and suit data. Bind mounts map a host path you choose; add `:ro` when the container only needs to read it.
assignment: >
  Write a short shell script, `dev-up.sh`, that creates a network and a named volume if they do not exist,
  starts PostgreSQL with a health wait and then the visits app (or your own API) connected to it, publishing
  only the app's port on 127.0.0.1. Add `dev-down.sh`, which removes the containers and the network but keeps
  the volume unless it is run with `--wipe`. Show the data surviving a down and up cycle.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Where container data lives

Each container gets a thin writable layer on top of its image. Anything written there is deleted with the
container, which is what you want for temporary files and exactly what you do not want for a database.
A named volume is storage that Docker manages outside any container; you attach it with
`-v NAME:/path/in/container`, and it stays until you delete it with `docker volume rm`. A bind mount,
`-v /host/path:/container/path`, shows a host file or folder inside the container; it suits config files
and source code in development, and `:ro` makes it read-only.

## Networks and names

Containers on the same user-defined network (`docker network create`) can reach each other by container
name, because Docker runs a small DNS server for that network. The default bridge network does not offer
this. Inside a container, `localhost` means the container itself, so an app must use the database's name,
such as `db`, not `localhost`. Containers on a network can talk to each other on any port without
publishing anything.

## Publishing ports carefully

`-p HOST:CONTAINER` forwards a host port to a container port so programs outside Docker can connect.
Publish only what must be reached from outside, usually the web app, and bind it to `127.0.0.1` when only
the host (or a reverse proxy on it) should connect. A database that is only used by the app does not need
a published port at all.
