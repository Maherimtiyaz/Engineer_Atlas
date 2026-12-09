---
id: lesson.devops.services-and-supervision
title: Run a program as a service with systemd
type: text
track: devops
topics: [Linux]
est_min: 50
objectives:
  - Explain what a process supervisor does for a long-running program, such as starting it at boot, restarting it after a crash and collecting its logs.
  - Write a systemd unit file for a Python worker and check it with `systemd-analyze verify`.
  - Handle SIGTERM in Python so the program finishes its current job before it exits.
prerequisites: [lesson.sef.shell.processes-env-scripts]
real_world: >
  A web API or a background worker on a server must keep running after you log out, start again after a
  reboot and come back after a crash, without anyone watching it. On most Linux servers systemd does that
  job. Knowing how a unit file works, and how a program should behave when it is told to stop, is part of
  every deployment that does not use containers, and the same ideas (restart policies, stop signals,
  logs on standard output) carry over to Docker and Kubernetes.
visual: |
  boot ─► systemd (pid 1) ─► reads notes-worker.service ─► starts python3 worker.py
                                     │
            program exits with 0 ────┤──► stays stopped (it finished on purpose)
            program crashes (≠ 0) ───┤──► waits RestartSec, starts it again
            systemctl stop ──────────┘──► sends SIGTERM ─► program finishes its job, exits 0
                                          (still running after the timeout? SIGKILL)

  stdout / stderr of the program ─► the journal ─► journalctl -u notes-worker
visual_alt: >
  At boot, systemd reads the unit file and starts the worker. If the worker exits with code 0 it stays
  stopped; if it crashes with a non-zero code systemd waits and starts it again. Stopping the service
  sends SIGTERM, and SIGKILL if the program has not exited after a timeout. Everything the program prints
  goes to the journal, which journalctl reads.
visual_caption: A supervisor starts the program, restarts it after crashes, stops it politely and keeps its output.
references:
  - {resource: lfs101, role: primary, note: "The chapters on processes and on system startup cover what systemd is and how services start."}
  - {resource: tlcl, role: secondary, note: "Read the chapter on processes for signals and the kill command."}
  - {resource: yt-chai-devops, role: optional, note: Hindi DevOps series; use the Linux videos as a second explanation.}
walkthrough: |
  # Lines starting with $ are typed; the rest is output. Your shell also prints job lines such as
  # "[1] 4242" when a command starts in the background; they are left out here.
  # file: worker.py
  # worker.py: a long-running job that shuts down cleanly when asked to stop
  import signal
  import sys
  import time

  running = True


  def stop(signum, frame):
      global running
      print(f"got {signal.Signals(signum).name}, finishing current job", flush=True)
      running = False


  signal.signal(signal.SIGTERM, stop)   # what `kill` and `systemctl stop` send

  job = 0
  while running:
      job += 1
      print(f"job {job} done", flush=True)
      if len(sys.argv) > 1 and job == int(sys.argv[1]):
          sys.exit(f"crash after job {job}")   # exit code 1, message on stderr
      time.sleep(1)
  print("clean exit", flush=True)

  # file: supervise.py
  # supervise.py: restart a program when it crashes, the way systemd's Restart=on-failure does
  import subprocess
  import sys
  import time

  MAX_RESTARTS = 2
  cmd = sys.argv[1:]

  for attempt in range(1, MAX_RESTARTS + 2):
      print(f"[supervisor] start #{attempt}: {' '.join(cmd)}", flush=True)
      code = subprocess.run(cmd).returncode
      if code == 0:
          print("[supervisor] exited cleanly, not restarting", flush=True)
          break
      print(f"[supervisor] exit code {code}", flush=True)
      if attempt > MAX_RESTARTS:
          print("[supervisor] too many failures, giving up", flush=True)
          sys.exit(1)
      time.sleep(attempt)   # wait a little longer after each failure

  # Stop the worker with SIGTERM (the default signal of kill) after about 2.5 seconds:
  $ python3 worker.py & sleep 2.5; kill $!; wait $!; echo "exit code $?"
  job 1 done
  job 2 done
  job 3 done
  got SIGTERM, finishing current job
  clean exit
  exit code 0
  # A worker that crashes after its second job, under the supervisor:
  $ python3 supervise.py python3 worker.py 2
  [supervisor] start #1: python3 worker.py 2
  job 1 done
  job 2 done
  crash after job 2
  [supervisor] exit code 1
  [supervisor] start #2: python3 worker.py 2
  job 1 done
  job 2 done
  crash after job 2
  [supervisor] exit code 1
  [supervisor] start #3: python3 worker.py 2
  job 1 done
  job 2 done
  crash after job 2
  [supervisor] exit code 1
  [supervisor] too many failures, giving up
  $ echo $?
  1

  # On a real server you let systemd do this. A unit file for the worker:
  # file: notes-worker.service
  [Unit]
  Description=Notes background worker
  After=network-online.target
  Wants=network-online.target

  [Service]
  User=notes
  WorkingDirectory=/srv/notes-worker
  Environment=APP_ENV=prod
  ExecStart=/usr/bin/python3 /srv/notes-worker/worker.py
  Restart=on-failure
  RestartSec=2

  [Install]
  WantedBy=multi-user.target

  # Check it before installing it. No output means systemd found no problem.
  $ systemd-analyze verify notes-worker.service
  # A misspelled key is not an error that stops anything: systemd warns and ignores the line,
  # so the service would silently never restart.
  $ sed 's/^Restart=/Restrat=/' notes-worker.service > typo.service
  $ systemd-analyze verify typo.service
  /home/dev/svc/typo.service:11: Unknown key name 'Restrat' in section 'Service', ignoring.

  # Installing and running it needs a machine where systemd is running and root access
  # (not run here, so no output is shown):
  #   sudo cp notes-worker.service /etc/systemd/system/
  #   sudo systemctl daemon-reload                 # re-read unit files after any change
  #   sudo systemctl enable --now notes-worker     # start now and at every boot
  #   systemctl status notes-worker                # running? since when? last log lines
  #   journalctl -u notes-worker -f                # follow its output (Ctrl+C to leave)
  #   sudo systemctl restart notes-worker
  #   sudo systemctl stop notes-worker             # SIGTERM, then SIGKILL after the stop timeout
guided_exercise: >
  Create `worker.py` and `supervise.py` and run both commands from the walkthrough. Then comment out the
  `signal.signal(...)` line in `worker.py` and run the first command again. This time there is no
  "clean exit" line and the exit code is 143, which is 128 + 15: the process was killed by signal 15
  (SIGTERM) because nothing handled it. Put the line back. Next, run
  `python3 supervise.py python3 worker.py` (no crash argument) in one terminal, find the worker's process
  id with `ps -ef | grep worker.py` in a second terminal and `kill` it: the worker exits with 0, so the
  supervisor does not restart it. Finally create `notes-worker.service`, run `systemd-analyze verify` on it,
  then break it on purpose (misspell `ExecStart`, or remove the `[Service]` line) and read each warning.
independent_exercise: >
  Improve `supervise.py` in two ways and test both. First, forward SIGTERM: when the supervisor itself
  receives SIGTERM it should send SIGTERM to the running child (use `subprocess.Popen` and
  `proc.send_signal`), wait for it, and exit without restarting it. Second, reset the failure count when
  the child has run for at least 10 seconds before crashing, so a program that crashes once a day is not
  given up on. Show a run for each case.
quiz:
  - id: q.devlinux.1
    stem: A unit file has `Restart=on-failure`. The program finishes its work and exits with code 0. What does systemd do?
    options: ["Starts it again after RestartSec", "Nothing; a clean exit is not a failure, so the service stays stopped", "Reboots the machine", "Disables the unit"]
    answer: 1
    explanation: on-failure restarts after a non-zero exit code or a crash by a signal, not after a clean exit. `Restart=always` would restart it in both cases.
  - id: q.devlinux.2
    stem: Why does `worker.py` install a handler for SIGTERM?
    options: ["SIGTERM cannot be sent without one", "To make the program run faster", "So it can finish the current job and exit cleanly when it is stopped, instead of dying halfway through a job", "systemd refuses to start programs without one"]
    answer: 2
    explanation: Both `kill` and `systemctl stop` send SIGTERM first. Without a handler, Python dies at once with exit code 143.
  - id: q.devlinux.3
    stem: You edited `/etc/systemd/system/notes-worker.service`, but `systemctl restart notes-worker` still uses the old settings. What is missing?
    options: ["`systemctl daemon-reload`, so systemd reads the changed unit file", "A reboot is always needed", "`journalctl --vacuum-size`", "Nothing; restart always re-reads the file"]
    answer: 0
    explanation: systemd keeps its own copy of the unit definitions. `daemon-reload` tells it to read the files on disk again.
  - id: q.devlinux.4
    stem: Where should a service write its normal log messages when it runs under systemd?
    options: ["Only to a file in the program's own folder", "Nowhere; services must not log", "To /dev/null", "To standard output and standard error; systemd stores them in the journal, which `journalctl -u NAME` reads"]
    answer: 3
    explanation: The supervisor collects the output, adds timestamps and the unit name, and handles storage. The same idea applies to containers.
assignment: >
  Write a unit file for a small Python HTTP server of your own (for example `python3 -m http.server 8000`
  run as a dedicated user from a dedicated folder), check it with `systemd-analyze verify`, and write a
  short runbook in Markdown: the commands to install, start, check, follow the logs of, restart and remove
  the service, and what `Restart=on-failure` and `RestartSec` mean for it. If you have a Linux virtual
  machine or a cloud server with systemd, install it and paste the output of `systemctl status`.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What a supervisor is for

A service is a program that should always be running, such as a web API or a queue worker. Starting it by
hand in a terminal is not enough: it stops when you log out, nobody restarts it after a crash, and its
output is lost. A supervisor is a program whose job is to start other programs and watch them. On most Linux
servers it is systemd, which runs as process 1. It starts services at boot in the right order, restarts them
according to a policy, stops them politely and stores their output in the journal.

## Unit files

A service is described by a unit file in `/etc/systemd/system/`. `[Unit]` describes it and its ordering
(`After=network-online.target`). `[Service]` says how to run it: `ExecStart` with an absolute path, `User` so
it does not run as root, `WorkingDirectory`, `Environment` for settings, and `Restart` with `RestartSec` for
crashes. `[Install]` says when to start it at boot: `WantedBy=multi-user.target` means in the normal
multi-user mode. After changing a unit file run `systemctl daemon-reload`. systemd ignores lines it does not
understand, with only a warning, so check files with `systemd-analyze verify`.

## Stopping cleanly

`systemctl stop` sends SIGTERM, waits for the stop timeout, and only then sends SIGKILL, which cannot be
caught. A well-behaved program catches SIGTERM, finishes or hands back the job it is doing, closes its
connections and exits with code 0. Programs that are killed in the middle of a job leave half-written files,
open transactions and lost messages. Docker sends the same SIGTERM on `docker stop`, so this habit pays off
everywhere.
