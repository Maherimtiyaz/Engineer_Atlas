---
id: lesson.sef.shell.pipes-redirection-search
title: Pipes, redirection, grep and find
type: text
track: devops
topics: [Shell fundamentals, Linux]
est_min: 50
objectives:
  - Send a command's output to a file with `>` and `>>`, and its errors with `2>`.
  - Chain small commands with `|` to answer a question, such as how many errors a log has.
  - Search inside files with `grep` and search for files by name or type with `find`.
prerequisites: [lesson.sef.shell.navigation-files-permissions]
real_world: >
  When an API starts failing in production, the first question is often "what is in the logs?". Engineers
  answer it with grep, cut, sort and uniq piped together long before they open a dashboard. The same tools
  find every TODO in a codebase, every test file in a project, or the one config file that sets a value.
visual: |
  app.log ──► cut -d' ' -f3 ──► sort ──► uniq -c ──► sort -rn ──► terminal
              (3rd field:       (group     (count     (biggest
               the level)        alike)     each)      first)

  command  > file     stdout replaces file
  command >> file     stdout is added to the end of file
  command 2> file     stderr (error messages) goes to file
  command > all 2>&1  both go to the same file
visual_alt: >
  A pipeline: the file app.log flows into cut, which keeps the third field (the log level), then into sort,
  which puts equal lines next to each other, then into uniq -c, which counts each group, then into sort -rn,
  which puts the biggest count first, and the result appears in the terminal. Below, four redirections:
  > replaces a file with the command's output, >> adds to the end of it, 2> sends error messages to a file,
  and > all 2>&1 sends both output and errors to the same file.
visual_caption: Each command does one small job; the pipe connects them into an answer.
references:
  - {resource: tlcl, role: primary, note: "Read the chapter 'Redirection' in Part 1, then 'Searching for Files' and 'Regular Expressions' when you want more."}
  - {resource: missing-semester, role: secondary, note: "Watch the lectures on the shell and shell tools; they cover pipes, grep and find with many examples."}
walkthrough: |
  # A real session. Lines starting with $ are typed; the rest is output.
  # First make a small web-server log to work on (one printf, seven lines):
  $ printf '%s\n' "2026-12-01 10:00:01 INFO GET /notes 200" "2026-12-01 10:00:02 INFO GET /notes/1 200" "2026-12-01 10:00:05 ERROR GET /notes/9 500 db timeout" "2026-12-01 10:00:07 WARN GET /notes/2 404" "2026-12-01 10:00:09 INFO POST /notes 201" "2026-12-01 10:00:12 ERROR POST /notes 500 db timeout" "2026-12-01 10:00:15 INFO GET /notes 200" > app.log
  $ wc -l app.log
  7 app.log
  $ head -n 2 app.log
  2026-12-01 10:00:01 INFO GET /notes 200
  2026-12-01 10:00:02 INFO GET /notes/1 200
  $ grep ERROR app.log
  2026-12-01 10:00:05 ERROR GET /notes/9 500 db timeout
  2026-12-01 10:00:12 ERROR POST /notes 500 db timeout
  $ grep -c ERROR app.log
  2
  $ grep -n " 404" app.log
  4:2026-12-01 10:00:07 WARN GET /notes/2 404
  $ grep -v INFO app.log
  2026-12-01 10:00:05 ERROR GET /notes/9 500 db timeout
  2026-12-01 10:00:07 WARN GET /notes/2 404
  2026-12-01 10:00:12 ERROR POST /notes 500 db timeout
  $ cut -d' ' -f3 app.log | sort | uniq -c | sort -rn
        4 INFO
        2 ERROR
        1 WARN
  $ grep ERROR app.log > errors.txt
  $ echo "checked by the on-call engineer" >> errors.txt
  $ cat errors.txt
  2026-12-01 10:00:05 ERROR GET /notes/9 500 db timeout
  2026-12-01 10:00:12 ERROR POST /notes 500 db timeout
  checked by the on-call engineer
  $ ls app.log missing.txt
  ls: cannot access 'missing.txt': No such file or directory
  app.log
  $ ls app.log missing.txt > out.txt 2> err.txt
  $ cat out.txt
  app.log
  $ cat err.txt
  ls: cannot access 'missing.txt': No such file or directory
  $ ls app.log missing.txt > all.txt 2>&1
  $ cat all.txt
  ls: cannot access 'missing.txt': No such file or directory
  app.log
  $ mkdir -p project/src project/tests
  $ touch project/src/app.py project/tests/test_app.py project/README.md
  $ echo "# TODO: add retries" > project/src/db.py
  $ find project -name "*.py"
  project/src/app.py
  project/src/db.py
  project/tests/test_app.py
  $ find project -type d
  project
  project/src
  project/tests
  $ find project -name "test_*.py"
  project/tests/test_app.py
  $ grep -rn TODO project
  project/src/db.py:1:# TODO: add retries
  $ find project -name "*.py" | wc -l
  3
  # find lists files in the order the filesystem returns them, so yours may be in another order.
guided_exercise: >
  Create `app.log` with the printf line from the walkthrough and repeat the session. Then change one thing at
  a time and predict the output before you press Enter. Count the status codes with
  `cut -d' ' -f6 app.log | sort | uniq -c | sort -rn` (you should get 3 for 200, 2 for 500, and 1 each for
  404 and 201). Run `grep WARN app.log > errors.txt` and `cat errors.txt`: the two ERROR lines and the note
  are gone, because a single `>` replaced the file. Run `grep -i error app.log | wc -l` and compare it with
  `grep -c ERROR app.log`; both print 2. Finally run `grep -rl TODO project`, which prints only the names of
  matching files.
independent_exercise: >
  Write one pipeline that prints each method and path that returned a 500, with how many times it happened,
  and saves the answer to `report.txt` (hint: `grep " 500 "`, then `cut -d' ' -f4,5`, then `sort | uniq -c`).
  Then write a `find` command that counts the `.py` files under `project` that are not inside `tests`
  (look up `-not -path` in `man find`); the answer for the walkthrough project is 2.
quiz:
  - id: q.shell.5
    stem: "`report.txt` already has 10 lines. You run `grep ERROR app.log > report.txt`. What happens to the 10 lines?"
    options: ["They stay, and the matches are added at the end", "They are replaced by the matching lines", "grep refuses because the file exists", "They are moved to report.txt.bak"]
    answer: 1
    explanation: "`>` truncates the file first. Use `>>` to append."
  - id: q.shell.6
    stem: "What does the `|` in `grep ERROR app.log | wc -l` do?"
    options: ["Runs wc only if grep fails", "Sends grep's output as the input of wc", "Writes grep's output to a file called wc", "Runs both commands on app.log separately"]
    answer: 1
    explanation: The pipe connects the standard output of the left command to the standard input of the right one.
  - id: q.shell.7
    stem: "A command prints useful output and also error messages. Which line keeps only the errors, in `err.txt`?"
    options: ["command > err.txt", "command 2> err.txt", "command | err.txt", "command >> err.txt"]
    answer: 1
    explanation: "Errors go to stream 2 (stderr). `2>` redirects that stream; `>` alone only redirects stream 1 (stdout)."
  - id: q.shell.8
    stem: Which command lists every Python test file under the current folder, at any depth?
    options: ["grep test_*.py", "ls test_*.py", "find . -name \"test_*.py\"", "cat */test_*.py"]
    answer: 2
    explanation: "`find` walks the whole tree. `ls test_*.py` only looks in the current folder, and grep searches inside files, not for file names."
assignment: >
  Take any real log you have (a server log, the output of `pip install -v`, or `python -m pytest -v` saved
  with `> run.log 2>&1`) and write three pipelines that each answer one question about it, for example how
  many lines mention a warning, or which test files ran. Save the commands and their output in your `shell`
  folder.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Three streams

Every command reads from standard input and writes to two outputs: standard output for results and
standard error for error messages. Both go to the terminal by default, which is why you see them mixed.
`>` sends standard output to a file (replacing it), `>>` appends, `2>` sends standard error, and `2>&1`
sends standard error wherever standard output is going. Order matters: write `> file 2>&1`.

## Pipes

`a | b` feeds the output of `a` into `b`. Unix tools are small on purpose: `head` and `tail` show the first
or last lines, `wc -l` counts lines, `cut` picks fields, `sort` sorts, `uniq -c` counts runs of equal lines
(so sort first) and `grep` filters. Build a pipeline one step at a time and check the output after each
step.

## grep and find

`grep pattern file` prints the lines that match. Useful options: `-n` line numbers, `-c` count, `-i` ignore
case, `-v` invert, `-r` search a whole folder and `-l` print only file names. `find folder -name "*.py"`
searches for files by name; quote the pattern so the shell does not expand it first. `-type f` keeps files,
`-type d` folders. grep looks inside files, find looks for files.
