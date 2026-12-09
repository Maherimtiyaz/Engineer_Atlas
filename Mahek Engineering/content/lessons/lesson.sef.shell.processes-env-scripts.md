---
id: lesson.sef.shell.processes-env-scripts
title: Processes, environment variables and a first bash script
type: text
track: devops
topics: [Shell fundamentals, Linux]
est_min: 55
objectives:
  - List, background and stop processes with `ps`, `&`, `jobs` and `kill`, and read an exit code with `$?`.
  - Set environment variables, export them to child processes and read them from Python with `os.environ`.
  - Write a small bash script that checks its arguments, loops, and exits with a meaningful code.
prerequisites: [lesson.sef.shell.pipes-redirection-search]
real_world: >
  A backend app reads its database URL and secret keys from environment variables, runs as a process that
  something has to start and stop, and is often wrapped in small shell scripts for setup, backups and CI
  steps. Knowing why a variable is "not set" inside your app, or why a script stopped half way, saves hours.
visual: |
  bash (pid 11228)                          environment of bash
  │                                         GREETING=hello   (exported)
  │                                         LOCAL=1          (not exported)
  ├── python3 (pid 11244, parent 11228)     sees GREETING, not LOCAL
  └── sleep 300 & (pid 11246)  ── kill ──►  ends; status 143 = 128 + 15 (SIGTERM)

  exit code:  0 = success     1, 2, ... = failure     126 = not executable     127 = not found
visual_alt: >
  A bash process with id 11228 has two children: a python3 process, whose parent is 11228, and a sleep
  process running in the background. Bash's environment has GREETING, which is exported, and LOCAL, which is
  not; the python3 child sees only GREETING. The kill command ends the sleep process, which then reports
  status 143, that is 128 plus 15 for the SIGTERM signal. A footer lists exit codes: 0 means success, other
  numbers mean failure, 126 means not executable and 127 means command not found.
visual_caption: Children inherit only exported variables, and every process ends with an exit code.
references:
  - {resource: tlcl, role: primary, note: "Read the chapters 'Processes' and 'The Environment', then 'Writing Your First Script' in Part 4."}
  - {resource: missing-semester, role: secondary, note: "The lectures on shell scripting and the command-line environment cover jobs, signals and variables."}
walkthrough: |
  # A real session. Lines starting with $ are typed; the rest is output.
  # Process ids (pids) and the python3 path will be different on your machine.
  $ GREETING=hello
  $ echo "$GREETING"
  hello
  $ python3 -c 'import os; print(os.environ.get("GREETING"))'
  None
  $ export GREETING
  $ python3 -c 'import os; print(os.environ.get("GREETING"))'
  hello
  $ APP_ENV=test python3 -c 'import os; print(os.environ["APP_ENV"])'
  test
  $ echo "APP_ENV is '$APP_ENV'"
  APP_ENV is ''
  $ command -v python3
  /usr/local/bin/python3
  $ echo $$
  11228
  $ python3 -c 'import os; print("pid", os.getpid(), "parent", os.getppid())'
  pid 11244 parent 11228
  $ sleep 300 &
  [1] 11246
  $ jobs
  [1]+  Running                 sleep 300 &
  $ ps -o pid,ppid,stat,cmd
    PID  PPID STAT CMD
  11228 11225 Ss   bash --norc --noprofile -i
  11246 11228 S    sleep 300
  11249 11228 R+   ps -o pid,ppid,stat,cmd
  $ kill %1
  $ jobs
  [1]+  Terminated              sleep 300
  $ ls missing.txt
  ls: cannot access 'missing.txt': No such file or directory
  $ echo $?
  2
  $ grep -q ERROR app.log && echo "errors found"
  errors found

  # logstats.sh  (app.log is the log from the previous lesson)
  #!/usr/bin/env bash
  # logstats.sh: count the lines of each level in a log file
  set -euo pipefail

  if [ $# -ne 1 ]; then
    echo "usage: $0 LOGFILE" >&2
    exit 2
  fi

  log="$1"
  if [ ! -f "$log" ]; then
    echo "error: $log not found" >&2
    exit 1
  fi

  for level in INFO WARN ERROR; do
    count=$(grep -c " $level " "$log" || true)
    echo "$level: $count"
  done

  $ chmod +x logstats.sh
  $ ./logstats.sh app.log
  INFO: 4
  WARN: 1
  ERROR: 2
  $ ./logstats.sh
  usage: ./logstats.sh LOGFILE
  $ echo $?
  2
  $ ./logstats.sh nope.log
  error: nope.log not found
  $ echo $?
  1
guided_exercise: >
  Repeat the walkthrough with the `app.log` from the previous lesson. Then check two details of the
  script. First, make a log with no WARN lines (`grep -v WARN app.log > nowarn.log`) and run
  `./logstats.sh nowarn.log`: it prints `WARN: 0`. Now delete ` || true` from the script and run it again: it
  prints `INFO: 4` and stops, with exit code 1. `grep -c` exits with 1 when it finds nothing, and
  `set -e` ends the script at the first failing command, so `|| true` is needed there. Put ` || true` back.
  Second, run `bash -x logstats.sh app.log` to see every line printed, with variables filled in, before it
  runs. Finally run `sleep 300 &`, then `kill $!` and `wait $!; echo $?`: the status is 143, which is
  128 + 15, the number of the SIGTERM signal that `kill` sends by default.
independent_exercise: >
  Write `backup.sh FOLDER` that exits with code 2 and a usage message on standard error when it gets no
  argument, exits with code 1 when FOLDER does not exist, and otherwise creates
  `backups/FOLDER-YYYYmmdd-HHMMSS.tar.gz` with `tar -czf` (get the time with `date +%Y%m%d-%H%M%S`) and prints
  the file name. Use `set -euo pipefail` and quote every variable. Then write a three-line Python script that
  prints `os.environ.get("BACKUP_DIR", "backups")`, and run it once with and once without
  `BACKUP_DIR=/tmp/b` in front of the command.
quiz:
  - id: q.shell.9
    stem: "You run `TOKEN=abc` (without export) and then `python3 app.py`. What does `os.environ.get(\"TOKEN\")` return inside app.py?"
    options: ["\"abc\"", "None", "An empty string", "It raises KeyError"]
    answer: 1
    explanation: A plain assignment creates a shell variable. Only exported variables, or ones written in front of the command, reach child processes.
  - id: q.shell.10
    stem: "Right after a command, `echo $?` prints 0. What does that mean?"
    options: ["The command printed nothing", "The command succeeded", "The command is still running", "The command was killed"]
    answer: 1
    explanation: Exit code 0 means success; any other number is a kind of failure. `&&` and `set -e` both rely on this.
  - id: q.shell.11
    stem: "A long-running `python3 server.py &` is in the background as job 1. Which command asks it to stop?"
    options: ["kill %1", "rm server.py", "exit 1", "jobs -d 1"]
    answer: 0
    explanation: "`kill` sends a signal (SIGTERM by default) to the job or pid you name. Deleting the file does not stop a running process."
  - id: q.shell.12
    stem: "Why does a script start with `set -euo pipefail`?"
    options: ["To make it run faster", "To stop at the first failing command, treat unset variables as errors, and fail a pipeline if any part fails", "To run it as the root user", "To make every command print its output twice"]
    answer: 1
    explanation: Without it, bash keeps going after errors, so a failed step can be followed by steps that cause damage.
assignment: >
  Add a `scripts` folder to your practice project with a `check.sh` that runs your Python tests
  (`python3 -m pytest -q`) and prints "all good" only when they pass. Use the exit code, not the text of
  the output, to decide. Make it executable and run it once with a passing test and once with a failing one.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Processes

Every running program is a process with an id (pid) and a parent. `ps` lists them, `command &` starts one
in the background, `jobs` shows your background jobs and `kill` sends a signal: SIGTERM (15) by default,
which asks the program to stop, or SIGKILL (9) with `kill -9`, which cannot be refused and should be the
last resort. Ctrl+C sends SIGINT to the program in the foreground. When a process ends it leaves an exit
code: read it with `$?`. 0 means success.

## Environment variables

`NAME=value` sets a shell variable. `export NAME` puts it in the environment, which every child process
inherits; `NAME=value command` sets it for one command only. Python reads them with `os.environ["NAME"]`
(KeyError if missing) or `os.environ.get("NAME", default)`. `PATH` is a list of folders the shell searches
for commands; `command -v python3` shows which one it finds. This is how apps get configuration and secrets
without putting them in the code.

## A first script

A script is a text file of commands with a first line such as `#!/usr/bin/env bash` and the execute
permission. `$1`, `$2` are the arguments and `$#` is how many there are. Start scripts with
`set -euo pipefail`, quote variables (`"$log"`) so names with spaces still work, send error messages to
standard error with `>&2`, and `exit` with a non-zero code when something is wrong so callers can tell.
