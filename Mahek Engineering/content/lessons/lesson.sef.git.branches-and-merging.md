---
id: lesson.sef.git.branches-and-merging
title: Branches, merging and resolving a conflict
type: text
track: devops
topics: [Git and GitHub]
est_min: 50
objectives:
  - Create and switch branches with `git switch -c` and `git switch`, and read `git log --oneline --graph`.
  - Merge a branch, and tell a fast-forward merge from a merge commit.
  - Resolve a merge conflict by editing the conflict markers, testing, and committing the result.
prerequisites: [lesson.sef.git.commits-and-staging]
real_world: >
  Teams never work directly on the main line. Each feature or fix gets its own branch, so unfinished work
  cannot break main, and it is merged back when it is ready. Two people changing the same line is normal,
  and resolving the resulting conflict calmly is a daily skill, not an emergency.
visual: |
  before the merge                         after git merge friendly
  main      A ── B ── D                    main      A ── B ── D ── M
                  \                                        \       /
  friendly         C                       friendly         C ─────

  conflict markers in app.py:
  <<<<<<< HEAD
  GREETING = "Good morning"      ◄── the version on main (where you are)
  =======
  GREETING = "Hi there"          ◄── the version on the branch you merge
  >>>>>>> friendly
visual_alt: >
  Before the merge, main has commits A, B and D, and the branch friendly splits off after B with commit C.
  After git merge friendly, main gains a merge commit M whose two parents are D and C. Below, the conflict
  markers Git writes into app.py: between the less-than signs and the equals signs is the version from HEAD,
  that is main, with GREETING equal to Good morning; between the equals signs and the greater-than signs is
  the version from the friendly branch, with GREETING equal to Hi there.
visual_caption: Branches split the history; a merge joins it, and a conflict asks you to choose.
references:
  - {resource: pro-git, role: primary, note: "Read chapter 3, 'Git Branching': 'Branches in a Nutshell' and 'Basic Branching and Merging'."}
  - {resource: github-skills, role: secondary, note: "The 'Resolve merge conflicts' course practises this inside a real GitHub repository."}
walkthrough: |
  # A real session. Commit ids will differ for you.
  $ git init -q -b main greeter
  $ cd greeter
  $ git config user.name "Your Name"
  $ git config user.email "you@example.com"
  $ printf 'GREETING = "Hello"\n\n\ndef greet(name):\n    return f"{GREETING}, {name}!"\n' > app.py
  $ git add app.py && git commit -q -m "Add greet()"
  $ git switch -c add-shout
  Switched to a new branch 'add-shout'
  $ printf '\n\ndef shout(name):\n    return greet(name).upper()\n' >> app.py
  $ git commit -q -am "Add shout()"
  $ git switch main
  Switched to branch 'main'
  $ git merge add-shout
  Updating 2514488..6cc582c
  Fast-forward
   app.py | 4 ++++
   1 file changed, 4 insertions(+)
  $ git branch -d add-shout
  Deleted branch add-shout (was 6cc582c).
  $ git switch -c friendly
  Switched to a new branch 'friendly'
  $ sed -i 's/"Hello"/"Hi there"/' app.py      # or edit the line in your editor
  $ git commit -q -am "Use a friendlier greeting"
  $ git switch main
  Switched to branch 'main'
  $ sed -i 's/"Hello"/"Good morning"/' app.py
  $ git commit -q -am "Greet with good morning"
  $ git log --oneline --graph --all
  * 2debbda Use a friendlier greeting
  | * 376f709 Greet with good morning
  |/
  * 6cc582c Add shout()
  * 2514488 Add greet()
  $ git merge friendly
  Auto-merging app.py
  CONFLICT (content): Merge conflict in app.py
  Automatic merge failed; fix conflicts and then commit the result.
  $ git status --short
  UU app.py
  $ cat app.py
  <<<<<<< HEAD
  GREETING = "Good morning"
  =======
  GREETING = "Hi there"
  >>>>>>> friendly


  def greet(name):
      return f"{GREETING}, {name}!"


  def shout(name):
      return greet(name).upper()
  # Decide what the line should be, delete the three marker lines, save. Here we keep "Hi there".
  $ python3 -c 'import app; print(app.shout("sam"))'
  HI THERE, SAM!
  $ git add app.py
  $ git commit -q --no-edit
  $ git log --oneline --graph
  *   8b61c8b Merge branch 'friendly'
  |\
  | * 2debbda Use a friendlier greeting
  * | 376f709 Greet with good morning
  |/
  * 6cc582c Add shout()
  * 2514488 Add greet()
  $ git branch -d friendly
  Deleted branch friendly (was 2debbda).
guided_exercise: >
  Repeat the walkthrough (the `sed -i` lines work on Linux; on macOS edit the line in your editor instead).
  When you reach the conflict, open app.py in your editor; most editors highlight the two versions and offer
  buttons to accept one or both. Then practise backing out: make another pair of conflicting commits on a new
  branch and on main, run `git merge` to get the conflict, and this time run `git merge --abort`.
  `git status --short` shows no conflict any more and app.py is back to main's version. Try
  `git branch -d` on that unmerged branch: Git refuses with "not fully merged", which protects work you
  have not merged. `git branch -D` deletes it anyway, so use it only when you really want to drop the work.
independent_exercise: >
  In your practice repository, create two branches from main: `add-tests` that adds a test file, and
  `rename-func` that renames a function and updates its one caller. Make both branches also change the same
  line of the README in different ways. Merge `add-tests` into main (note whether it was a fast-forward),
  then merge `rename-func` and resolve the conflict so the README keeps information from both. Run your
  tests before committing the merge, and show `git log --oneline --graph`.
quiz:
  - id: q.gitf.5
    stem: "You are on main and run `git switch -c fix-login`. What happens?"
    options: ["main is renamed to fix-login", "A new branch fix-login is created at the current commit, and you switch to it", "The commits on main are copied to a new repository", "fix-login is merged into main"]
    answer: 1
    explanation: A branch is just a movable pointer to a commit. New commits now move fix-login, and main stays where it was.
  - id: q.gitf.6
    stem: When is a merge a fast-forward?
    options: ["When the branch has fewer than three commits", "When main has no new commits since the branch started, so Git only moves main forward", "When there is a conflict", "When you use git switch"]
    answer: 1
    explanation: If main did not move, there is nothing to combine. With new commits on both sides, Git makes a merge commit.
  - id: q.gitf.7
    stem: "During a conflict, which part of the `<<<<<<< HEAD` block is the version from the branch you are merging in?"
    options: ["The lines between <<<<<<< HEAD and =======", "The lines between ======= and >>>>>>> branch-name", "Neither; Git deleted it", "The lines after >>>>>>> branch-name"]
    answer: 1
    explanation: "HEAD is where you are (main). The other side of `=======` comes from the branch named after `>>>>>>>`."
  - id: q.gitf.8
    stem: You edited the conflicted file and removed the markers. What finishes the merge?
    options: ["git merge --abort", "git add the file, then git commit", "git restore the file", "git branch -d"]
    answer: 1
    explanation: Adding the file marks the conflict as resolved; the commit records the merge. `--abort` would throw the merge away.
assignment: >
  From now on, never commit directly to main in your practice repository: start every change with
  `git switch -c short-descriptive-name`, and merge it when it works. Keep main always runnable.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Branches are pointers

A branch is a name that points at a commit. `git switch -c name` creates one where you are and moves you
onto it; `git switch name` moves you to an existing one. Each new commit moves the current branch forward.
`git log --oneline --graph --all` draws every branch, which is the best way to see what is going on.

## Merging

`git merge other` brings the commits of `other` into the branch you are on. If your branch has no new
commits of its own, Git just moves it forward (a fast-forward). If both sides have new commits, Git combines
them and records a merge commit with two parents. Delete a merged branch with `git branch -d`.

## Conflicts

When both sides changed the same lines, Git cannot choose, so it stops and writes both versions into the
file between `<<<<<<<`, `=======` and `>>>>>>>` markers. Edit the file to what it should be (one side, the
other, or a mix), delete the markers, run your tests, then `git add` and `git commit`. If you are unsure,
`git merge --abort` puts everything back as it was before the merge.
