---
id: lesson.sef.shell.navigation-files-permissions
title: Navigate the filesystem, manage files and read permissions
type: text
track: devops
topics: [Linux, Shell fundamentals]
est_min: 45
objectives:
  - Move around the filesystem with `pwd`, `ls` and `cd`, using relative and absolute paths.
  - Create, copy, move, read and delete files and folders with `mkdir`, `cp`, `mv`, `cat` and `rm`.
  - Read a permission string such as `-rwxr--r--` and change it with `chmod`.
prerequisites: []
real_world: >
  Servers, containers and CI machines have no desktop: you reach them through a shell. Deploying an app,
  reading a config file on a server, or fixing a script that fails with "Permission denied" all start with
  these few commands. They are also the fastest way to work on your own machine once they are in your hands.
visual: |
  /                           absolute path: starts at /
  └── home
      └── you                 ~  (your home folder)
          └── lab             cd lab        (relative: from where you are)
              ├── hello.sh    ./hello.sh    (. = this folder, .. = the parent)
              └── notes/
                  └── todo.txt

  -rwxr--r--   1 you you  39  hello.sh
  │└┬┘└┬┘└┬┘
  │ │  │  └── others: r--  read only
  │ │  └───── group:  r--  read only
  │ └──────── owner:  rwx  read, write, execute
  └────────── type:   -  file   (d = directory)
visual_alt: >
  A folder tree: the root folder / contains home, which contains your home folder (written ~), which contains
  lab, which holds hello.sh and a notes folder with todo.txt. Below, the permission string -rwxr--r-- is split
  into its parts: the first character is the type (a dash for a file, d for a directory), then three letters
  for the owner (rwx: read, write, execute), three for the group (r--: read only) and three for everyone
  else (r--: read only).
visual_caption: A path says where a file is; the permission string says who may read, change or run it.
references:
  - {resource: tlcl, role: primary, note: "Read the chapters 'Navigation', 'Manipulating Files and Directories' and 'Permissions' in Part 1."}
  - {resource: otw-bandit, role: secondary, note: "Play the first few levels to practise ls, cd and cat on a real remote machine."}
walkthrough: |
  # A real session in an empty practice folder. Lines starting with $ are what you type;
  # the rest is what the shell printed. Your user name, group and dates will differ.
  $ mkdir -p lab/notes
  $ cd lab
  $ ls
  notes
  $ echo "buy milk" > notes/todo.txt
  $ cat notes/todo.txt
  buy milk
  $ cp notes/todo.txt notes/todo-copy.txt
  $ mv notes/todo-copy.txt old-todo.txt
  $ ls -F
  notes/  old-todo.txt
  $ ls notes
  todo.txt
  $ ls -l old-todo.txt
  -rw-r--r-- 1 nobody nogroup 9 Dec  9 11:25 old-todo.txt
  $ printf '#!/bin/bash\necho "hello from a script"\n' > hello.sh
  $ ./hello.sh
  bash: ./hello.sh: Permission denied
  $ chmod u+x hello.sh
  $ ls -l hello.sh
  -rwxr--r-- 1 nobody nogroup 39 Dec  9 11:25 hello.sh
  $ ./hello.sh
  hello from a script
  $ chmod 600 old-todo.txt
  $ ls -l old-todo.txt
  -rw------- 1 nobody nogroup 9 Dec  9 11:25 old-todo.txt
  $ rm old-todo.txt
  $ ls
  hello.sh  notes
  $ cd ..
  $ ls lab/notes
  todo.txt
guided_exercise: >
  Open a terminal (on Windows use WSL, on macOS the Terminal app) and run `pwd` to see where you are: it
  prints an absolute path that starts with `/`. Make an empty practice folder, `cd` into it and type the
  walkthrough yourself. Then try three things that go wrong on purpose and read each message. Run
  `chmod u-r notes/todo.txt` and then `cat notes/todo.txt`: you get `Permission denied`, because you took away
  your own read permission (`ls -l` now starts with `--w-r--r--`); `chmod u+r` gives it back. Run `rm notes`:
  rm refuses with `Is a directory`. Run `rmdir notes`: it refuses with `Directory not empty`. Finally run
  `stat -c "%a %A %n" notes/todo.txt hello.sh` and match each number to its letters (644 is rw-r--r--,
  744 is rwxr--r--). Note that the root user ignores read and write permissions, so do these exercises as
  your normal user.
independent_exercise: >
  Build this layout with as few commands as you can, using `mkdir -p`: `shop/src`, `shop/tests`,
  `shop/data`. Create `shop/src/app.py` and `shop/data/secrets.txt`. Make `secrets.txt` readable and writable
  by you only (check with `ls -l`: it must show `-rw-------`). Copy the whole `src` folder to `src-backup` with
  `cp -r`, then delete the backup with `rm -r`. Write down each command and, for every `chmod`, both the
  letter form and the number form.
quiz:
  - id: q.shell.1
    stem: "You are in `/home/you/lab` and run `cd ../notes`. Where are you now?"
    options: ["/home/you/lab/notes", "/home/you/notes", "/notes", "/home/notes"]
    answer: 1
    explanation: "`..` is the parent folder (`/home/you`), so `../notes` is `/home/you/notes`. A path that does not start with `/` is relative to where you are."
  - id: q.shell.2
    stem: "`ls -l` shows `-rw-r-----` for `config.txt`. Which statement is true?"
    options: ["Everyone can read it", "The owner can read and write it, the group can read it, others have no access", "Nobody can run it, so nobody can open it", "It is a directory"]
    answer: 1
    explanation: "After the type character come three groups of three: owner `rw-`, group `r--`, others `---`."
  - id: q.shell.3
    stem: "`./deploy.sh` fails with `Permission denied`, but `cat deploy.sh` works. What is the usual fix?"
    options: ["Run `chmod u+x deploy.sh`", "Run `rm deploy.sh`", "Rename it to deploy.py", "Run `chmod 000 deploy.sh`"]
    answer: 0
    explanation: Reading needs `r`; running a file as a program needs `x`. `chmod u+x` adds execute for the owner.
  - id: q.shell.4
    stem: Which `chmod` number gives the owner read and write and gives nobody else any access?
    options: ["777", "644", "600", "755"]
    answer: 2
    explanation: "Read is 4, write 2, execute 1. Owner 4+2 = 6, group 0, others 0: `600`."
assignment: >
  On your own machine, create the folder you will keep your practice projects in for this path. Inside it
  make one folder per stage (`shell`, `git`, `testing`, `debugging`) with a `README.md` in each, and list the
  result with `ls -R`. Keep this layout: the next lessons and the Git stage use it.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Paths and moving around

The filesystem is one tree that starts at `/`. `pwd` prints where you are, `ls` lists what is there and `cd`
moves you. An absolute path starts with `/` and works from anywhere; a relative path starts from the folder
you are in. Three shortcuts appear everywhere: `.` is this folder, `..` is the parent and `~` is your home
folder. `cd` on its own takes you home and `cd -` takes you back to the previous folder.

## Working with files

`mkdir -p a/b` creates folders, including any missing parents. `cp` copies, `mv` moves or renames, `cat`
prints a file and `rm` deletes it, with no recycle bin. `rm` will not delete a folder unless you add `-r`,
so pause and read the path before any `rm -r`. `echo text > file` writes a file; you will see what `>` does
in the next lesson.

## Permissions

Every file has an owner, a group and three sets of permissions: for the owner, for the group and for
everyone else. `r` lets you read a file, `w` change it and `x` run it as a program (for a folder, `x` lets
you enter it). `chmod u+x file` adds execute for the owner (`u` owner, `g` group, `o` others), and
`chmod 640 file` sets all three sets at once with read = 4, write = 2 and execute = 1. A new script is not
executable until you add `x`, which is why `./script.sh` often fails the first time.
