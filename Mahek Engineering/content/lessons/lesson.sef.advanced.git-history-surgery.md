---
id: lesson.sef.advanced.git-history-surgery
title: Rewriting history safely - fixup, rebase --onto, bisect run and the reflog
type: text
track: devops
topics: [Git and GitHub]
est_min: 65
objectives:
  - Clean up a branch before review with `git commit --fixup` and a non-interactive `git rebase -i --autosquash`, and check every rewritten commit with `--exec`.
  - Move a stacked branch onto main with `git rebase --onto` after its base branch was squash-merged.
  - Find the commit that introduced a bug with `git bisect run`, and skip commits that cannot be tested with exit code 125.
  - Recover deleted branches and undone commits from the reflog and ORIG_HEAD, and rewrite a pushed branch without destroying a teammate's work.
prerequisites: [lesson.sef.git.github-flow-and-undoing, lesson.sef.shell.processes-env-scripts]
real_world: >
  On a team, the history on main is what people read when something breaks: `git log`, `git blame` and
  `git bisect` are only useful when each commit is one working, reviewable change. Engineers tidy their
  branches before merging, keep stacks of dependent pull requests moving after each one is squash-merged,
  and bisect a regression over hundreds of commits in minutes. The same skills cause real damage when used
  carelessly: a force push over a teammate's commits is one of the classic ways to lose work.
visual: |
  before                                after GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash main
  main ── A                              main ── A
           └── T1 "Add VAT helper"                └── T1' "Add VAT helper" (rate fixed)
               D  "Document VAT helper"               D'  "Document VAT helper"
               F  "fixup! Add VAT helper"

  rebase --onto main feature/tax feature/receipt
  main ── A ── S "Add VAT helper (#12)"      (S = squash of T1', D')
           └── T1' ── D' ── R                 R = the only new commit on feature/receipt
  result:  main ── A ── S ── R'

  bisect run:  good v1.0 ─── ? ─── ? ─── ? ─── HEAD bad     each step halves the range:
               13 candidates → tested 3 times → "first bad commit"
visual_alt: >
  Three diagrams. First, a feature branch with commits T1, D and a fixup commit F becomes T1-prime and
  D-prime after the autosquash rebase: the fixup is folded into T1. Second, main has a squash commit S that
  contains the feature branch's work, and a stacked branch has T1-prime, D-prime and its own commit R;
  rebase --onto replays only R on top of S. Third, bisect starts with a good tag and a bad HEAD and halves the
  range each step: 13 candidate commits needed 3 test runs to name the first bad commit.
visual_caption: Rewrite only your own unpublished commits, replay only the commits that are really yours, and let bisect do the searching.
references:
  - {resource: pro-git, role: primary, note: "Read 'Rewriting History' and 'Debugging with Git' in chapter 7, the part of 'Rebasing' in chapter 3 that covers --onto, and 'Maintenance and Data Recovery' in chapter 10."}
  - {resource: missing-semester, role: secondary, note: "The version control (Git) lecture explains the commit graph that every command here rewrites."}
walkthrough: |
  # Run with git 2.43 on Linux (on macOS, write `sed -i ''`). This run used fixed commit dates, so your hashes
  # and dates will differ; the shape of the output will not.
  # Part 1: git bisect run finds the commit that broke a check, with no manual good/bad answers.
  $ git init -q shop && cd shop
  $ printf 'def total(prices, discount=0.0):\n    return round(sum(prices) * (1 - discount), 2)\n' > price.py
  $ cat > check_total.py <<'EOF'
  import sys

  from price import total

  got = total([10.0, 5.0], 0.1)
  if got != 13.5:
      sys.exit(f"FAIL: total([10.0, 5.0], 0.1) returned {got}, expected 13.5")
  EOF
  $ echo "__pycache__/" > .gitignore && touch CHANGELOG && git add . && git commit -qm "Add total() and its check" && git tag v1.0
  $ for i in 1 2 3 4 5; do echo "entry $i" >> CHANGELOG; git commit -qam "Changelog entry $i"; done
  $ printf 'def total(prices, discount=0.0):\n    return int(sum(prices) * (1 - discount))\n' > price.py
  $ git commit -qam "Simplify total()"
  $ for i in 6 7 8 9 10 11 12; do echo "entry $i" >> CHANGELOG; git commit -qam "Changelog entry $i"; done
  $ python3 check_total.py; echo "exit code $?"
  FAIL: total([10.0, 5.0], 0.1) returned 13, expected 13.5
  exit code 1
  $ git bisect start HEAD v1.0
  Bisecting: 6 revisions left to test after this (roughly 3 steps)
  [37543f5f0ffe52be4fb6da768c852e9e69067840] Simplify total()
  # bisect run reads the exit code: 0 = good, 125 = cannot test (skip), 1-127 otherwise = bad.
  $ git bisect run python3 check_total.py
  running 'python3' 'check_total.py'
  FAIL: total([10.0, 5.0], 0.1) returned 13, expected 13.5
  Bisecting: 2 revisions left to test after this (roughly 2 steps)
  [dc2b0d0a797eed2ddfc9a17fe73152d122fedc8e] Changelog entry 3
  running 'python3' 'check_total.py'
  Bisecting: 0 revisions left to test after this (roughly 1 step)
  [427a6a3420db9441b4f919c710ebb045670784c0] Changelog entry 5
  running 'python3' 'check_total.py'
  37543f5f0ffe52be4fb6da768c852e9e69067840 is the first bad commit
  commit 37543f5f0ffe52be4fb6da768c852e9e69067840
  Author: Lab Learner <learner@example.com>
  Date:   Tue Dec 1 10:00:00 2026 +0000

      Simplify total()

   price.py | 2 +-
   1 file changed, 1 insertion(+), 1 deletion(-)
  bisect found first bad commit
  # 13 candidate commits, 3 test runs. Always reset: it returns you to the branch you started from.
  $ git bisect reset
  Previous HEAD position was 427a6a3 Changelog entry 5
  Switched to branch 'main'
  $ git revert --no-edit ":/Simplify total" && python3 check_total.py && echo "check passes again"
  [main ea5800e] Revert "Simplify total()"
   Date: Tue Dec 1 10:00:00 2026 +0000
   1 file changed, 1 insertion(+), 1 deletion(-)
  check passes again

  # Part 2: fix an earlier commit on your branch with --fixup, then fold it in with --autosquash.
  $ git switch -q -c feature/tax
  $ printf 'RATE = 0.2\n\n\ndef with_vat(amount):\n    return round(amount * (1 + RATE), 2)\n' > tax.py
  $ git add tax.py && git commit -qm "Add VAT helper"
  $ echo "with_vat(amount) adds VAT to an amount." > README && git add README && git commit -qm "Document VAT helper"
  # Review says the rate should be 18%. Record the fix as a fixup of the commit that introduced the rate.
  # ":/Add VAT helper" means "the newest commit whose message matches"; a hash works too.
  $ sed -i 's/RATE = 0.2/RATE = 0.18/' tax.py && git commit -qa --fixup=":/Add VAT helper"
  $ git log --oneline main..
  d64abc8 fixup! Add VAT helper
  c7436ce Document VAT helper
  ebe89fc Add VAT helper
  # GIT_SEQUENCE_EDITOR=true accepts the todo list git wrote, so no editor opens. --autosquash moved the
  # fixup under its target; --exec runs the check after every rewritten commit and stops on the first failure.
  $ GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash --exec "python3 check_total.py" main
  Executing: python3 check_total.py
  Executing: python3 check_total.py
  Successfully rebased and updated refs/heads/feature/tax.
  $ git log --oneline main..
  777cb20 Document VAT helper
  c4f51a0 Add VAT helper
  $ git show HEAD~1:tax.py | head -1
  RATE = 0.18

  # Part 3: a stacked branch, and rebase --onto after its base branch was squash-merged.
  $ git switch -q -c feature/receipt
  $ printf 'from tax import with_vat\n\n\ndef receipt(amount):\n    return f"Total: {with_vat(amount):.2f}"\n' > receipt.py
  $ git add receipt.py && git commit -qm "Add receipt()"
  $ git switch -q main && git merge -q --squash feature/tax && git commit -qm "Add VAT helper (#12)"
  Squash commit -- not updating HEAD
  $ git log --oneline main..feature/receipt
  4c3fb13 Add receipt()
  777cb20 Document VAT helper
  c4f51a0 Add VAT helper
  # Only the last commit is new work. "Take the commits after feature/tax, up to feature/receipt, onto main":
  $ git rebase --onto main feature/tax feature/receipt
  Successfully rebased and updated refs/heads/feature/receipt.
  $ git log --oneline main..feature/receipt
  6603c04 Add receipt()
  $ git branch -D feature/tax
  Deleted branch feature/tax (was 777cb20).

  # Part 4: the reflog. Delete a branch by mistake, then get it back.
  $ git switch -q main && git branch -D feature/receipt
  Deleted branch feature/receipt (was 6603c04).
  $ git reflog -3
  fbb80a2 HEAD@{0}: checkout: moving from feature/receipt to main
  6603c04 HEAD@{1}: rebase (finish): returning to refs/heads/feature/receipt
  6603c04 HEAD@{2}: rebase (pick): Add receipt()
  # HEAD@{1} is where HEAD was one move ago: the tip of the deleted branch.
  $ git branch feature/receipt HEAD@{1} && git log --oneline -1 feature/receipt
  6603c04 Add receipt()

  # Part 5: rewrite a pushed branch safely with --force-with-lease.
  $ git init -q --bare ../origin.git && git remote add origin ../origin.git
  $ git push -q -u origin main feature/receipt
  $ git clone -q ../origin.git ../teammate
  $ cd ../teammate && git switch -q feature/receipt && echo "# reviewed" >> receipt.py && git commit -qam "Note review" && git push -q && cd ../shop
  $ git switch -q feature/receipt && git commit -q --amend -m "Add receipt() with VAT line"
  $ git push --force-with-lease
  To ../origin.git
   ! [rejected]        feature/receipt -> feature/receipt (stale info)
  error: failed to push some refs to '../origin.git'
  # Rejected: the remote moved since your last fetch. But a fetch (yours, or your editor's in the background)
  # refreshes origin/feature/receipt, and then the same lease passes and would delete the teammate's commit:
  $ git fetch -q
  $ git push --force-with-lease --dry-run
  To ../origin.git
   + 1f46a8a...d50be27 feature/receipt -> feature/receipt (forced update)
  # --force-if-includes also checks that the remote tip is somewhere in your branch's reflog. It is not:
  $ git push --force-with-lease --force-if-includes --dry-run
  To ../origin.git
   ! [rejected]        feature/receipt -> feature/receipt (remote ref updated since checkout)
  error: failed to push some refs to '../origin.git'
  hint: Updates were rejected because the tip of the remote-tracking branch has
  hint: been updated since the last checkout. If you want to integrate the
  hint: remote changes, use 'git pull' before pushing again.
  hint: See the 'Note about fast-forwards' in 'git push --help' for details.
  # Integrate their work, then pin the lease to the exact remote commit you looked at.
  $ git log --oneline -1 origin/feature/receipt
  1f46a8a Note review
  $ git cherry-pick origin/feature/receipt
  [feature/receipt ced7dcf] Note review
   Date: Tue Dec 1 10:00:00 2026 +0000
   1 file changed, 1 insertion(+)
  $ git push --force-with-lease=feature/receipt:"$(git rev-parse origin/feature/receipt)"
  To ../origin.git
   + 1f46a8a...ced7dcf feature/receipt -> feature/receipt (forced update)
  $ git log --oneline -3
  ced7dcf Note review
  d50be27 Add receipt() with VAT line
  fbb80a2 Add VAT helper (#12)
guided_exercise: >
  Run the walkthrough yourself. Then rebuild the bisect repository so a plain check lies to you. Its history:
  the v1.0 commit, two CHANGELOG commits, a commit that appends the line `def oops(:` to price.py (a syntax
  error), five more CHANGELOG commits, a commit that deletes that line, two CHANGELOG commits, the
  "Simplify total()" commit, and two CHANGELOG commits. Copy check_total.py out of the repository (old
  commits would otherwise change it under you) and add `sys.path.insert(0, ".")` at its top so it still
  imports price.py from the repository. Run `git bisect run python3 ../check_total.py` and see it blame the
  syntax-error commit, because a SyntaxError also exits with 1. Now write `../check_or_skip.sh` with two lines,
  `python3 -c "import price" 2>/dev/null || exit 125` and `python3 "$(dirname "$0")/check_total.py"`, make it
  executable and bisect again: the broken commits are skipped and "Simplify total()" is named.
independent_exercise: >
  In a scratch repository, make five commits on main, then run `git reset --hard HEAD~3`. Use `git reflog`
  to find the lost tip and bring main back with `git reset --hard HEAD@{1}`. Next, start a branch from two
  commits back, commit once, rebase it onto main, and undo the whole rebase with
  `git reset --hard ORIG_HEAD`; check with `git log --oneline -2` that the branch is back on its old base.
  Finally write a short note for your team on when each of these is safe: amend, autosquash rebase,
  rebase --onto, and force-with-lease on a shared branch.
quiz:
  - id: q.sefadv.1
    stem: "You run `git push --force-with-lease` on a rewritten branch and it succeeds, yet a teammate's commit disappears from the remote. Which is the most likely cause?"
    options:
      - "--force-with-lease never checks the remote"
      - "A fetch (yours or your editor's) had already updated origin/<branch> to include their commit, so the lease matched and the push replaced it"
      - "The teammate pushed to a different remote"
      - "Their commit was empty, so git dropped it"
    answer: 1
    explanation: The lease compares the remote with your remote-tracking ref. After a fetch they agree, even though you never looked at the new commit. --force-if-includes, or a lease pinned to an exact commit you inspected, closes that gap.
  - id: q.sefadv.2
    stem: "feature/receipt was branched from feature/tax. feature/tax has just been squash-merged into main. What does `git rebase --onto main feature/tax feature/receipt` do?"
    options:
      - "Replays every commit of both branches onto main"
      - "Merges main into feature/receipt"
      - "Replays only the commits on feature/receipt that are not on feature/tax, on top of main"
      - "Deletes feature/tax and renames feature/receipt"
    answer: 2
    explanation: The middle argument is the old base. Commits reachable from it are left behind, so only the stacked branch's own work moves onto main.
  - id: q.sefadv.3
    stem: "`git bisect run ./check.sh` names a commit that only broke the build for a while, not the bug you are hunting. What should check.sh do differently?"
    options:
      - "Exit 125 when the commit cannot be built or imported, so bisect skips it, and exit 1 only when the real check fails"
      - "Always exit 0 when it cannot build"
      - "Exit 128 to mark the commit as bad"
      - "Print SKIP to standard output"
    answer: 0
    explanation: bisect run reads only the exit code. 125 means untestable, 1 to 127 otherwise means bad, and 128 or more aborts the bisect. A crash on an unrelated error looks like "bad" unless you map it to 125.
  - id: q.sefadv.4
    stem: You deleted a local branch with `git branch -D` an hour ago and never pushed it. Where do you look to get it back?
    options:
      - "The remote, with git fetch"
      - "Nowhere; -D deletes the commits immediately"
      - "git stash list"
      - "git reflog, which still records the commit HEAD was on; create the branch again at that entry"
    answer: 3
    explanation: Deleting a branch deletes a name, not the commits. The reflog keeps the old positions of HEAD (an entry whose commit is no longer on any branch is kept for 30 days by default), so `git branch name HEAD@{n}` brings it back.
assignment: >
  On a real project branch with at least four commits, make one commit with `--fixup`, then run
  `GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash --exec "<your test command>" main` and get every rewritten
  commit to pass. Push it, and write two sentences in the pull request on why you used --force-with-lease
  (and --force-if-includes) rather than --force.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Rewrite only what is yours

Rebasing, amending and autosquash all create new commits and move a branch name to them; the old commits
still exist until garbage collection. That is harmless on a branch only you use and harmful on a branch
others have fetched, because their copies still point at the old commits. The working rule: tidy freely
before you push or before review, and on a shared branch prefer new commits (or `git revert`). When you must
rewrite a pushed branch, use `--force-with-lease`, add `--force-if-includes`, or pin the lease to the exact
commit you inspected with `--force-with-lease=branch:<sha>`. A plain `--force` overwrites whatever is there.

## Fixups, autosquash and --onto

`git commit --fixup=<commit>` records a correction aimed at an earlier commit. `git rebase -i --autosquash`
moves each fixup under its target and squashes it, and with `GIT_SEQUENCE_EDITOR=true` it accepts the
generated plan without opening an editor (newer git releases also accept `--autosquash` without `-i`; check
`git rebase --help` for yours). Add `--exec "<test command>"` to prove every rewritten commit still passes. For stacked branches,
`git rebase --onto <new-base> <old-base> <branch>` replays only the commits after the old base; use it after
the branch underneath yours is squash-merged, because main then has the same changes under different commits.

## Bisect and the reflog

`git bisect start <bad> <good>` followed by `git bisect run <command>` halves the range until it names the
first bad commit: about log2(n) test runs, so 1,000 commits need about 10. The command's exit code is the
answer (0 good, 125 skip, 1 to 127 bad), so keep the test script outside the repository or make sure it
exists in every commit tested, and map "cannot even build" to 125. Every move of HEAD is logged in
`git reflog`, and risky commands such as rebase, reset and merge also save the previous tip in ORIG_HEAD.
Both are local to your clone and expire (by default after 90 days, or 30 for commits no branch reaches any
more), so recover soon, and remember they never contain work you did not commit.
