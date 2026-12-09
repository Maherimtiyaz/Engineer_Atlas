---
id: lesson.sef.git.github-flow-and-undoing
title: Remotes, pull requests and undoing safely
type: text
track: devops
topics: [Git and GitHub]
est_min: 55
objectives:
  - Connect a repository to a remote, and move commits with `git push`, `git fetch` and `git pull`.
  - Follow the GitHub flow - branch, push, open a pull request, review, merge, pull - and clean up afterwards.
  - Choose between `git revert` (safe for shared history) and `git reset` (only for commits nobody else has).
prerequisites: [lesson.sef.git.branches-and-merging]
real_world: >
  On a team, nobody pushes straight to main. You push a branch to GitHub and open a pull request; teammates
  review the diff, CI runs the tests, and only then is it merged. When a bad change reaches main anyway, the
  fix is a revert commit that everyone can pull, never a rewrite of history other people already have.
visual: |
  your laptop                                   GitHub (origin)
  ───────────                                   ───────────────
  git switch -c add-shout
  commit, commit
  git push -u origin add-shout  ──────────────► branch add-shout
                                                open pull request #1
                                                review + CI checks
                                                Merge pull request ──► main
  git switch main
  git pull                      ◄────────────── main (with the merge)
  git branch -d add-shout

  undo a commit already on main:   git revert <id>   adds a new commit that undoes it   ✓ shared-safe
  undo a commit only you have:     git reset HEAD~1  moves your branch back             ✗ never after push
visual_alt: >
  Two columns, your laptop and GitHub, called origin. On the laptop you create the branch add-shout and
  commit, then git push sends the branch to GitHub. On GitHub you open pull request number 1, it is reviewed
  and checked by CI, and Merge pull request adds it to main. Back on the laptop you switch to main, git pull
  brings the merge down, and you delete the local branch. Below: to undo a commit that is already on main, git
  revert adds a new commit that undoes it, which is safe for shared history; git reset HEAD~1 moves your
  branch back and must only be used for commits nobody else has.
visual_caption: Work flows through a pull request; mistakes on shared branches are undone with new commits.
references:
  - {resource: pro-git, role: primary, note: "Read 'Working with Remotes' (chapter 2), 'Remote Branches' (chapter 3) and 'Contributing to a Project' in chapter 6, 'GitHub'. For exactly what each kind of reset moves, read 'Reset Demystified' in chapter 7."}
  - {resource: github-skills, role: secondary, note: "Do the 'Introduction to GitHub' course: it walks you through a branch, a commit and a pull request on github.com."}
walkthrough: |
  # A real session. To run it offline, a local "bare" repository stands in for GitHub; on GitHub you would
  # create an empty repository and use its URL (https://github.com/you/greeter.git) instead of the folder.
  # Starting point: a repository "greeter" with one commit on main (app.py with greet()).
  $ git init -q --bare -b main ../github-stand-in.git
  $ git remote add origin ../github-stand-in.git
  $ git remote -v
  origin	../github-stand-in.git (fetch)
  origin	../github-stand-in.git (push)
  $ git push -u origin main
  To ../github-stand-in.git
   * [new branch]      main -> main
  branch 'main' set up to track 'origin/main'.
  $ git switch -c add-shout
  Switched to a new branch 'add-shout'
  $ printf '\n\ndef shout(name):\n    return greet(name).upper()\n' >> app.py
  $ git commit -q -am "Add shout()"
  $ git push -u origin add-shout
  To ../github-stand-in.git
   * [new branch]      add-shout -> add-shout
  branch 'add-shout' set up to track 'origin/add-shout'.
  # On GitHub: open a pull request from add-shout into main, get it reviewed, click
  # "Merge pull request", then "Delete branch". (Offline, a second clone did that merge and push.)
  $ git switch main
  Switched to branch 'main'
  Your branch is up to date with 'origin/main'.
  $ git pull
  From ../github-stand-in
     1fad5ef..e5f425a  main       -> origin/main
  Updating 1fad5ef..e5f425a
  Fast-forward
   app.py | 4 ++++
   1 file changed, 4 insertions(+)
  $ git log --oneline --graph
  *   e5f425a Merge pull request #1 from add-shout
  |\
  | * 87bec1a Add shout()
  |/
  * 1fad5ef Add greet()
  $ git branch -d add-shout
  Deleted branch add-shout (was 87bec1a).
  $ git fetch --prune
  From ../github-stand-in
   - [deleted]         (none)     -> origin/add-shout

  # A bad commit reaches main and is pushed. Undo it with a new commit:
  $ sed -i 's/Hello/Helo/' app.py
  $ git commit -q -am "Reword greeting"
  $ git push -q
  $ git revert --no-edit HEAD
  [main 32c8c2a] Revert "Reword greeting"
   Date: Wed Dec 9 10:00:00 2026 +0000
   1 file changed, 1 insertion(+), 1 deletion(-)
  $ git log --oneline -3
  32c8c2a Revert "Reword greeting"
  3c405bb Reword greeting
  e5f425a Merge pull request #1 from add-shout
  $ git push -q

  # A local commit you have NOT pushed yet can be taken back with reset:
  $ echo "TEMP = 1" >> app.py
  $ git commit -q -am "WIP"
  $ git status -sb
  ## main...origin/main [ahead 1]
  $ git reset --soft HEAD~1
  $ git status --short
  M  app.py
  $ git log --oneline -1
  32c8c2a Revert "Reword greeting"
  $ git reset --hard HEAD
  HEAD is now at 32c8c2a Revert "Reword greeting"
  $ git status --short
  $ git reflog -3
  32c8c2a HEAD@{0}: reset: moving to HEAD
  32c8c2a HEAD@{1}: reset: moving to HEAD~1
  56ebf39 HEAD@{2}: commit: WIP
guided_exercise: >
  Do it on GitHub for real. Create an empty repository on github.com (no README), follow the commands GitHub
  shows to add it as `origin` and push main, then push a branch and open a pull request in the web page. Read
  the "Files changed" tab, leave yourself a review comment, merge it, delete the branch, and run `git pull`
  and `git fetch --prune` locally. Then see what a rejected push looks like, using two clones of the same
  repository: commit and push from one, then commit in the other and push. Git rejects it with
  `! [rejected] main -> main (fetch first)`. Plain `git pull` then stops with "You have divergent branches"
  and asks you to choose; run `git pull --rebase` (or `git pull --no-rebase` for a merge commit) and push
  again. Finally, in a throwaway clone, run `git reset --hard HEAD~1` on main after it was pushed and try
  `git push`: it is rejected as `non-fast-forward`, and `git status -sb` says `[behind 1]`. That is Git
  stopping you from rewriting shared history; run `git reset --hard origin/main` to get back.
independent_exercise: >
  Put your practice repository on GitHub. Make two changes, each through its own branch and pull request,
  with a description that says what changed and how you tested it. Merge one of them, then decide it was a
  mistake and undo it with `git revert` on main in a third pull request. Write down, for each command you
  used to undo something, whether it rewrote history and why that was or was not safe.
quiz:
  - id: q.gitf.9
    stem: What is the difference between `git fetch` and `git pull`?
    options: ["fetch downloads new commits but does not change your branch; pull fetches and then merges (or rebases) them into your branch", "fetch uploads, pull downloads", "They are the same command", "pull only works on GitHub, fetch on any remote"]
    answer: 0
    explanation: "fetch only updates the remote-tracking branches such as `origin/main`. pull = fetch + integrate."
  - id: q.gitf.10
    stem: A commit that broke the login page was merged to main an hour ago and teammates have pulled it. How do you undo it?
    options: ["git reset --hard HEAD~1 and git push --force", "git revert <commit id>, then push (or open a pull request with the revert)", "Delete the repository and push again", "git restore --staged ."]
    answer: 1
    explanation: Revert adds a new commit that undoes the change, so everyone's history stays valid. Reset plus force-push rewrites history others already have.
  - id: q.gitf.11
    stem: "You committed a typo locally and have not pushed. `git reset --soft HEAD~1` does what?"
    options: ["Deletes the change for good", "Moves the branch back one commit and keeps the change staged", "Pushes the fix", "Reverts the commit with a new commit"]
    answer: 1
    explanation: "`--soft` only moves the branch. `--hard` would also throw away the change in your files, so use it with care (`git reflog` can still find the old commit for a while)."
  - id: q.gitf.12
    stem: In the GitHub flow, what is the purpose of a pull request?
    options: ["To download someone else's repository", "To propose merging a branch, so others can review the diff and CI can run before it reaches main", "To delete a branch on GitHub", "To make a backup of main"]
    answer: 1
    explanation: The pull request is the place for review, discussion and checks. Merging it is what changes main.
assignment: >
  Protect main in your GitHub practice repository (Settings, Branches: require a pull request before
  merging; free accounts can do this on public repositories). Then make your next three changes only through pull requests, each with a short description and
  a link to anything it fixes.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Remotes

A remote is another copy of the repository, usually on GitHub, named `origin` by convention. `git push`
sends your commits to it, `git fetch` downloads new commits into remote-tracking branches such as
`origin/main` without touching your work, and `git pull` fetches and then integrates them into your branch.
If someone pushed first, your push is rejected: pull, fix any conflict, and push again.

## The GitHub flow

Start each change on a branch, push it with `git push -u origin branch`, and open a pull request. Reviewers
read the diff and comment, CI runs the tests, and you push more commits to the same branch to answer them.
When it is approved, merge it on GitHub, delete the branch, and run `git switch main` and `git pull`
locally. main always holds reviewed, working code.

## Undoing safely

Ask one question first: has anyone else got this commit? If yes (it is pushed to a shared branch), use
`git revert <id>`, which adds a new commit that undoes it. If no, you may rewrite it: `git commit --amend`,
`git reset --soft HEAD~1` (keep the change staged) or `git reset --hard` (throw it away). Never force-push
over a shared branch. If you reset too far, `git reflog` lists where HEAD has been, so you can go back.
