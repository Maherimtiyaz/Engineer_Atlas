---
id: lesson.devops.disks-filesystems-logs
title: Disks, file systems and log files
type: text
track: devops
topics: [Linux]
est_min: 50
objectives:
  - Find out how full a file system is and what is filling it, with `df`, `du`, `sort` and `find`.
  - Explain why deleting a file that a running process still has open does not free its space, and find such files with `lsof +L1`.
  - Keep log files from filling a disk with logrotate, and read service logs with `journalctl`.
prerequisites: [lesson.devops.ssh-and-network-tools]
real_world: >
  "No space left on device" is one of the most common causes of outages: the database cannot write, the
  app cannot log, deployments fail. The usual culprits are logs that are never rotated, old build artefacts
  and files that were deleted while a process still held them open. Finding the cause in a few commands,
  and making sure it cannot happen again, is a basic operations skill.
visual: |
  df -h /         how full is the file system?            55% used
     │
  du -h --max-depth=1 DIR | sort -h     which folder is big?    data/uploads  301M
     │
  find DIR -type f -size +100M          which files are big?    video.bin     300M
     │
  rm video.bin  but a process still has it open  ──►  space NOT freed yet
     │                                                lsof +L1 shows "(deleted)"
  restart or stop that process  ──────────────────►   space freed

  app.log ─► logrotate ─► app.log (empty)  app.log.1  app.log.2.gz  app.log.3.gz   (older ones deleted)
visual_alt: >
  A path from symptom to cause: df shows how full the file system is, du sorted by size shows the biggest
  folder, and find shows the biggest files. A deleted file that a process still has open keeps using space
  until that process stops; lsof +L1 lists such files. Below, logrotate turns app.log into numbered,
  compressed older copies and deletes the oldest.
visual_caption: From "the disk is full" to the file responsible, then make sure it cannot grow forever.
references:
  - {resource: tlcl, role: primary, note: "Read the chapters on storage media and on searching for files."}
  - {resource: ostep-book, role: secondary, note: "The persistence part explains files, directories and inodes, the ideas behind df -i and deleted-but-open files."}
  - {resource: lfs101, role: optional, note: "The file systems chapter covers mounting, disk usage and the standard directories such as /var/log."}
walkthrough: |
  # Lines starting with $ are typed; the rest is output. Sizes and free space differ on your machine,
  # and other programs writing to the same disk make "Avail" move a little between commands.
  $ df -h /
  Filesystem      Size  Used Avail Use% Mounted on
  /dev/vda        252G   21G   18G  55% /
  # A file system can also run out of inodes (one per file) while it still has free bytes:
  $ df -i /
  Filesystem       Inodes  IUsed    IFree IUse% Mounted on
  /dev/vda       16777216 484964 16292252    3% /
  $ mkdir -p data/uploads data/cache logs
  $ head -c 300M /dev/zero > data/uploads/video.bin
  $ head -c 40M /dev/zero > data/cache/blob.bin
  $ du -sh data
  341M	data
  $ du -h --max-depth=1 data | sort -h
  41M	data/cache
  301M	data/uploads
  341M	data
  $ find . -type f -size +100M -exec ls -lh {} +
  -rw-rw-r-- 1 dev dev 300M Dec  9 15:08 ./data/uploads/video.bin

  # Deleting a file that a process still has open does not give the space back:
  $ df -BM --output=avail /
   Avail
  17554M
  $ python3 -c 'import time; f = open("data/uploads/video.bin"); time.sleep(600)' &
  $ sleep 1
  $ rm data/uploads/video.bin
  $ df -BM --output=avail /
   Avail
  17554M
  $ lsof -nP +L1 2>/dev/null | grep -E 'COMMAND|video'
  COMMAND   PID USER   FD   TYPE DEVICE  SIZE/OFF NLINK    NODE NAME
  python3 15017  dev    3r   REG  254,0 314572800     0 1146896 /home/dev/disk/data/uploads/video.bin (deleted)
  $ kill %1
  $ sleep 1; df -BM --output=avail /
   Avail
  17854M

  # Log rotation. First write about 2 MB of log lines with Python's logging module:
  $ python3 -c 'import logging; logging.basicConfig(filename="logs/app.log", level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"); [logging.info("request %d served", i) for i in range(40000)]'
  $ ls -lh logs
  total 1.9M
  -rw-rw-r-- 1 dev dev 1.9M Dec  9 15:08 app.log
  # file: logrotate.conf
  /home/dev/disk/logs/app.log {
      size 1M
      rotate 3
      compress
      delaycompress
      missingok
      notifempty
      copytruncate
  }

  # Normally root runs logrotate once a day for every file in /etc/logrotate.d/. Here we run it by hand,
  # with our own state file that records when each log was last rotated.
  $ logrotate --state logrotate.state logrotate.conf
  $ ls -lh logs
  total 1.9M
  -rw-rw-r-- 1 dev dev    0 Dec  9 15:08 app.log
  -rw-rw-r-- 1 dev dev 1.9M Dec  9 15:08 app.log.1
  # The app keeps writing; the next run compresses the older copy (delaycompress skips the newest one):
  $ python3 -c 'import logging; logging.basicConfig(filename="logs/app.log", level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"); [logging.info("request %d served", i) for i in range(40000)]'
  $ logrotate --state logrotate.state logrotate.conf
  $ ls -lh logs
  total 2.1M
  -rw-rw-r-- 1 dev dev    0 Dec  9 15:08 app.log
  -rw-rw-r-- 1 dev dev 1.9M Dec  9 15:08 app.log.1
  -rw-rw-r-- 1 dev dev 105K Dec  9 15:08 app.log.2.gz

  # A disk check you can run from cron or a monitoring system:
  # file: diskcheck.py
  import shutil
  import sys

  path, limit = sys.argv[1], int(sys.argv[2])
  usage = shutil.disk_usage(path)
  percent = round(usage.used / (usage.used + usage.free) * 100)   # the formula df uses for Use%
  print(f"{path}: {percent}% used, {usage.free // 2**30} GiB free (limit {limit}%)")
  sys.exit(1 if percent >= limit else 0)

  $ python3 diskcheck.py / 90; echo "exit code $?"
  /: 55% used, 17 GiB free (limit 90%)
  exit code 0
  $ python3 diskcheck.py / 5; echo "exit code $?"
  /: 55% used, 17 GiB free (limit 5%)
  exit code 1

  # On a server with systemd, service logs live in the journal (not run here, so no output is shown):
  #   journalctl -u notes-worker --since "1 hour ago"    # one service, recent lines
  #   journalctl -u notes-worker -p err -b                # errors since the last boot
  #   journalctl --disk-usage                             # how much space the journal uses
  #   sudo journalctl --vacuum-size=500M                  # shrink it to 500 MB
guided_exercise: >
  Run the walkthrough in an empty folder (change the path in `logrotate.conf` to your own folder; logrotate
  wants an absolute path). Then answer three questions with commands. Which folder under your home
  directory is the biggest? (`du -h --max-depth=1 ~ | sort -h | tail -5`.) Which five files under it are
  the largest? (`find ~ -type f -printf '%s %p\n' | sort -n | tail -5`.) What happens if you remove
  `copytruncate` and rotate while a program is still writing? Test the last one: start
  `python3 -c 'import time,logging; logging.basicConfig(filename="logs/app.log"); [ (logging.warning("tick"), time.sleep(0.2)) for _ in range(100)]' &`,
  rotate without `copytruncate`, and see that the program keeps writing into `app.log.1`, because it holds
  the renamed file open. Note why `copytruncate` (or telling the program to reopen its log) is needed.
independent_exercise: >
  Extend `diskcheck.py` into `diskreport.py`: for a folder given on the command line, print the file
  system usage, the five biggest sub-folders (walk them with `os.walk` and add up `os.path.getsize`,
  skipping files you cannot read) and the five biggest files, each with a human-readable size such as
  `301.0 MiB`. Exit with 1 when usage is at or over a limit given with `--limit`. Compare its numbers with
  `du` and explain any small difference (du counts disk blocks, not file sizes).
quiz:
  - id: q.devlinux.9
    stem: "`df -h /` says 100% used. Which command helps you find which folder is taking the space?"
    options: ["`ls -l /`", "`du -h --max-depth=1 / | sort -h`", "`free -h`", "`top`"]
    answer: 1
    explanation: "`du` adds up the size of each folder; sorting by size puts the biggest last. `free` is about memory, not disk."
  - id: q.devlinux.10
    stem: You deleted a 20 GB log file, but `df` shows no free space gained. What is the most likely reason?
    options: ["df needs a reboot to update", "A running process still has the file open, so its space is kept until the process closes it or stops", "rm only moves files to a trash folder", "The file system is read-only"]
    answer: 1
    explanation: "A file is only freed when no name and no open handle point to it. `lsof +L1` shows deleted files that are still open; restarting that process frees the space."
  - id: q.devlinux.11
    stem: What does `copytruncate` do in a logrotate rule?
    options: ["Deletes the log", "Compresses the log twice", "Copies the log to app.log.1, then empties the original in place, so a program that keeps the file open can carry on writing", "Sends the log by email"]
    answer: 2
    explanation: Without it, logrotate renames the file and the program keeps writing into the renamed one unless it is told to reopen its log.
  - id: q.devlinux.12
    stem: Which command shows the error-level log lines of the `nginx` service since the last boot?
    options: ["`journalctl -u nginx -p err -b`", "`systemctl logs nginx`", "`cat /var/log/nginx`", "`dmesg nginx`"]
    answer: 0
    explanation: "`-u` picks the unit, `-p err` keeps priority error and worse, `-b` limits it to the current boot."
assignment: >
  Write a short "disk full" runbook for a Linux server running a Python API: the commands to confirm the
  problem (`df -h`, `df -i`), find the cause (`du`, `find`, `lsof +L1`, `journalctl --disk-usage`), free space
  safely (what you may delete and what you must never delete, such as database files), and prevent it
  (a logrotate rule for the app's log with your chosen size and count, and `diskreport.py` running from cron
  with an alert when it exits with 1).
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## How full, and by what?

`df -h` shows each mounted file system with its size, used and available space; `df -i` shows inodes, since
every file uses one and millions of tiny files can exhaust them while bytes remain. `du -sh DIR` adds up a
folder, and `du -h --max-depth=1 DIR | sort -h` lists its sub-folders with the biggest last. Repeat it one
level down until you reach the culprit, then use `find DIR -type f -size +100M` for single large files. On
servers the usual suspects are `/var/log`, `/tmp`, container images and volumes, and backups.

## Deleted is not always freed

On Linux a file's data is released only when no directory entry and no open file handle refer to it. If a
running process keeps a log open and you `rm` it, the name disappears but the space stays used until the
process closes the file or exits. `lsof +L1` lists such files, marked `(deleted)`. The fix is to restart the
process or, better, to never delete live logs: rotate them.

## Logs that cannot fill the disk

logrotate renames `app.log` to `app.log.1`, shifts older copies up, compresses them and deletes the oldest,
following rules such as `size`, `rotate` and `compress`; on most servers it runs daily from a timer or cron
job. `copytruncate` empties the live file in place for programs that cannot reopen their log. Services run
by systemd write to the journal instead, which has its own size limits; read it with `journalctl -u NAME`.
In containers, the program writes to standard output and the container runtime handles storage.
