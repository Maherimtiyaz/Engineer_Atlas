---
id: lesson.sef.git.commits-and-staging
title: Commits and the staging area
type: text
track: devops
topics: [Git and GitHub]
est_min: 45
objectives:
  - Create a repository and record changes as commits with `git add` and `git commit`.
  - Explain the three places a change can be (working folder, staging area, commit) and read `git status` and `git diff`.
  - Throw away unwanted edits with `git restore` and unstage with `git restore --staged`, and ignore files with `.gitignore`.
prerequisites: [lesson.sef.shell.navigation-files-permissions]
real_world: >
  Every software team keeps its code in Git. A clean history of small commits lets you see when and why a
  line changed, find the commit that broke something, and undo it. The staging area is what lets you commit
  one finished change while other edits in the same folder are still in progress.
visual: |
   working folder           staging area             repository (commits)
   (your files)             (next commit)            (history)
   ───────────── git add ──► ──────────── git commit ──► 1b873fb ─ 8b22cf2 ─ HEAD
        ▲                         │
        │   git restore FILE      │  git restore --staged FILE
        └── (throw edit away) ◄───┘  (take it out of the next commit)

   git status --short:   ?? new, untracked     M  staged     ␣M changed, not staged
visual_alt: >
  Three boxes from left to right: the working folder with your files, the staging area that holds the next
  commit, and the repository with the history of commits ending at HEAD. git add moves a change from the
  working folder to the staging area; git commit records the staging area as a new commit. git restore FILE
  throws away an unstaged edit, and git restore --staged FILE takes a change out of the staging area without
  losing it. A key shows the short status codes: two question marks for an untracked file, M in the first
  column for a staged change and M in the second column for a change that is not staged.
visual_caption: A change moves from your folder to the staging area to a commit, and each step can be undone.
references:
  - {resource: pro-git, role: primary, note: "Read chapter 2, 'Git Basics': 'Recording Changes to the Repository', 'Viewing the Commit History' and 'Undoing Things'."}
  - {resource: missing-semester, role: secondary, note: "The version control (Git) lecture explains the data model behind commits."}
walkthrough: |
  # A real session in an empty practice folder. Commit ids (like 1b873fb) and paths will differ for you.
  $ git init -b main notes-app
  Initialized empty Git repository in .../notes-app/.git/
  $ cd notes-app
  $ git config user.name "Your Name"
  $ git config user.email "you@example.com"
  $ printf 'def add(a, b):\n    return a + b\n' > calc.py
  $ git status
  On branch main

  No commits yet

  Untracked files:
    (use "git add <file>..." to include in what will be committed)
  	calc.py

  nothing added to commit but untracked files present (use "git add" to track)
  $ git add calc.py
  $ git status --short
  A  calc.py
  $ git commit -m "Add add()"
  [main (root-commit) 1b873fb] Add add()
   1 file changed, 2 insertions(+)
   create mode 100644 calc.py
  $ printf '\n\ndef sub(a, b):\n    return a - b\n' >> calc.py
  $ echo "print('debug')" > scratch.py
  $ git status --short
   M calc.py
  ?? scratch.py
  $ git diff
  diff --git a/calc.py b/calc.py
  index 4693ad3..4c2d043 100644
  --- a/calc.py
  +++ b/calc.py
  @@ -1,2 +1,6 @@
   def add(a, b):
       return a + b
  +
  +
  +def sub(a, b):
  +    return a - b
  $ git add calc.py
  $ git status --short
  M  calc.py
  ?? scratch.py
  $ git diff --staged --stat
   calc.py | 4 ++++
   1 file changed, 4 insertions(+)
  $ git commit -m "Add sub()"
  [main 8b22cf2] Add sub()
   1 file changed, 4 insertions(+)
  $ git log --oneline
  8b22cf2 Add sub()
  1b873fb Add add()
  $ echo "x = 1/0" >> calc.py
  $ git restore calc.py
  $ git status --short
  ?? scratch.py
  $ printf '__pycache__/\n.venv/\nscratch.py\n' > .gitignore
  $ git add .gitignore
  $ git status --short
  A  .gitignore
  $ git restore --staged .gitignore
  $ git status --short
  ?? .gitignore
  $ git add .gitignore && git commit -q -m "Ignore caches and scratch files"
  $ git log --oneline
  2476326 Ignore caches and scratch files
  8b22cf2 Add sub()
  1b873fb Add add()
guided_exercise: >
  Install Git if `git --version` fails, then repeat the walkthrough in a new folder. Use `git config` without
  `--global` so the name and email apply to this practice repository only. Then see the staging area hold a
  snapshot. Add a line `# first` to calc.py and `git add` it, then add a line `# second` and do not add it.
  `git status --short` shows `MM calc.py`: one change staged, one not. `git diff` shows only `# second` and
  `git diff --staged` shows only `# first`. Run `git restore calc.py`: `# second` is gone and `# first` is
  still staged. Run `git restore --staged calc.py` and then `git restore calc.py` to get back to a clean
  state. Finally create a README.md, `git add` it and run `git commit --amend --no-edit`: `git log --oneline`
  still shows three commits, and `git show --stat HEAD` lists README.md in the last one.
independent_exercise: >
  Turn your practice folder from the shell stage into a Git repository. Add a `.gitignore` for Python
  (`__pycache__/`, `.venv/`, `*.pyc`), then make at least four small commits, each with one clear purpose and
  a message that says what it does ("Add backup script", not "changes"). In one of them, edit two files but
  commit only one, and commit the other one separately. Show your `git log --oneline`.
quiz:
  - id: q.gitf.1
    stem: "`git status --short` shows ` M app.py` (a space, then M). What does it mean?"
    options: ["app.py is new and untracked", "app.py changed but the change is not staged", "app.py is staged and ready to commit", "app.py was deleted"]
    answer: 1
    explanation: "The first column is the staging area, the second the working folder. `M ` (first column) would mean staged; ` M` means changed but not staged."
  - id: q.gitf.2
    stem: You edited three files but only want to commit one of them. What do you do?
    options: ["git commit -a", "git add only that file, then git commit", "Delete the other two files first", "git commit, then undo the other two"]
    answer: 1
    explanation: The staging area decides what goes into the next commit. Add only the file you want.
  - id: q.gitf.3
    stem: "What does `git restore calc.py` do to an edit you have not staged?"
    options: ["Stages it", "Throws it away and puts back the last staged or committed version", "Commits it", "Moves it to a new branch"]
    answer: 1
    explanation: The edit is gone for good, because Git never saved it. Use it only for edits you really do not want.
  - id: q.gitf.4
    stem: Why put `.venv/` and `__pycache__/` in `.gitignore`?
    options: ["They are generated on each machine and should not be shared in the repository", "Git cannot store folders", "They contain your password", "It makes Python faster"]
    answer: 0
    explanation: Commit the source and the list of dependencies; let each machine build its own virtual environment and caches.
assignment: >
  Keep your practice project in Git from now on. Commit at the end of every practice session with a message
  that explains what changed, and check `git status` before each commit so no stray file gets in.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## What a commit is

A commit is a saved snapshot of every tracked file, with a message, an author, a time and a link to the
commit before it. Its id (such as `8b22cf2`) is a hash of all of that. `git log --oneline` lists them,
newest first, and `git show` shows what one changed. Small commits with clear messages make history useful.

## Three places for a change

Your files live in the working folder. `git add` copies a change into the staging area, which is the draft
of the next commit, and `git commit` saves the staging area as a commit. `git status` tells you where each
change is, `git diff` shows unstaged changes and `git diff --staged` shows what the next commit will contain.

## Undoing before you commit

`git restore FILE` throws away an unstaged edit and `git restore --staged FILE` takes a change out of the
staging area but keeps it in your file. `git commit --amend` replaces the last commit, which is fine before
you have shared it. Files you never want in Git, such as `.venv/`, caches and secrets, go in `.gitignore`.
