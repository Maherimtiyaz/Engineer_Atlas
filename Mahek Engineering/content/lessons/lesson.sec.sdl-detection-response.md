---
id: lesson.sec.sdl-detection-response
title: "Secure development lifecycle: scanning, detection and incident response"
type: text
track: backend
topics: [OWASP Top 10, Logging, CI/CD]
est_min: 65
objectives:
  - Run bandit and pip-audit as a CI gate, read their findings, and choose thresholds that do not hide real problems such as hard-coded secrets.
  - Turn each scanner finding into a fix and a test that fails on the unsafe code, instead of silencing the scanner.
  - Emit structured security events that cannot be forged or leak secrets, and detect brute force, password spraying and a success after many failures with sliding windows and alert suppression.
  - Write an incident response runbook that an on-call engineer can follow, and link every alert to it.
prerequisites: [lesson.sec.owasp-ssrf-logging, lesson.sec.applied-cryptography]
real_world: >
  Secure development is not one review before launch. It is a set of cheap checks that run on every change
  (code scanning, dependency auditing, tests for past bugs), plus the ability to notice an attack in
  production and respond calmly. Teams that skip the second half find out about incidents from their
  customers. The OWASP lesson taught you to write security log lines; this lesson turns them into alerts
  and gives each alert a runbook.
visual: |
  BUILD (every pull request)                        RUN (production)
  code ──► bandit ─────────┐                        app ──► security events (JSON lines)
  deps ──► pip-audit ──────┼─► all pass? ──► deploy          │
  tests (one per past bug)─┘     │ no                        ▼
                                 ▼                   detector: sliding windows per user and per ip
                         fix it, or a dated                  │ brute_force / password_spray /
                         exception with an owner             │ success_after_failures
                                                             ▼
                                                     alert (suppressed for 10 min) ──► runbook RB-01
                                                             │
                     triage ─► contain ─► investigate ─► recover ─► learn (new test or rule)
                        ▲                                                   │
                        └────────────── the next build includes it ◄────────┘
visual_alt: >
  Two halves. Build: on every pull request, bandit scans the code, pip-audit checks the dependencies and the
  tests run, including one test per past bug. If all pass the change deploys; if not, it is fixed or gets a
  dated exception with an owner. Run: the app writes security events as JSON lines; a detector keeps sliding
  windows per user and per IP address and raises brute_force, password_spray or success_after_failures
  alerts, each suppressed for ten minutes after it fires and each pointing at runbook RB-01. The runbook
  steps are triage, contain, investigate, recover and learn, and learning produces a new test or rule that
  the next build includes.
visual_caption: Prevent in the build, detect in production, and feed every incident back into the build.
references:
  - {resource: owasp-cheat-sheets, role: primary, note: "Read the 'Logging Cheat Sheet' and the 'Logging Vocabulary Cheat Sheet' for event names, then skim the 'Vulnerable Dependency Management Cheat Sheet'."}
  - {resource: owasp-top-ten, role: secondary, note: "Read the categories on vulnerable and outdated components and on security logging and monitoring failures."}
  - {resource: github-actions-docs, role: secondary, note: "Use the workflow syntax pages to run security-checks.sh on every pull request."}
walkthrough: |
  # unsafe/export.py    deliberately unsafe; scan it, never deploy it
  import hashlib
  import pickle
  import subprocess

  import yaml

  API_TOKEN = "sk_live_51HxExampleNotReal"


  def archive(folder: str) -> None:
      subprocess.run(f"tar czf export.tgz {folder}", shell=True)


  def load_settings(text: str) -> dict:
      return yaml.load(text, Loader=yaml.Loader)


  def load_session(blob: bytes) -> dict:
      return pickle.loads(blob)


  def file_id(data: bytes) -> str:
      return hashlib.md5(data).hexdigest()

  # fixed/export.py
  import hashlib
  import json
  import os
  import tarfile
  from pathlib import Path

  import yaml

  API_TOKEN = os.environ["API_TOKEN"]           # from the secret store, never from the source code
  EXPORT_ROOT = Path("/srv/exports").resolve()


  def archive(folder: str, out: Path) -> None:
      target = (EXPORT_ROOT / folder).resolve()
      if not target.is_relative_to(EXPORT_ROOT):   # "../../etc" is refused
          raise ValueError("folder outside the export root")
      with tarfile.open(out, "w:gz") as tar:        # no shell, no command string to inject into
          tar.add(target, arcname=target.name)


  def load_settings(text: str) -> dict:
      return yaml.safe_load(text)                   # plain data only


  def load_session(blob: bytes) -> dict:
      return json.loads(blob)                       # pickle.loads on untrusted bytes can run code


  def file_id(data: bytes) -> str:
      return hashlib.sha256(data).hexdigest()

  # test_export.py    pytest -q   Each finding gets a test that fails on the unsafe code.
  import os

  import pytest
  import yaml

  os.environ.setdefault("API_TOKEN", "test-token")        # the fixed module reads it at import
  from fixed import export as fixed                       # noqa: E402
  from unsafe import export as unsafe                     # noqa: E402

  PAYLOAD = "!!python/object/apply:os.getcwd []"          # harmless, but proves yaml.load runs code


  def test_unsafe_archive_runs_an_injected_command(tmp_path, monkeypatch):
      monkeypatch.chdir(tmp_path)
      unsafe.archive("nothing; touch injected")
      assert (tmp_path / "injected").exists()


  def test_fixed_archive_has_no_shell_and_stays_in_its_root(tmp_path, monkeypatch):
      root = tmp_path / "exports"
      (root / "jan").mkdir(parents=True)
      (root / "jan" / "a.txt").write_text("hi")
      monkeypatch.setattr(fixed, "EXPORT_ROOT", root)
      monkeypatch.chdir(tmp_path)
      fixed.archive("jan", tmp_path / "out.tgz")
      assert (tmp_path / "out.tgz").stat().st_size > 0
      with pytest.raises(ValueError):
          fixed.archive("../../etc", tmp_path / "x.tgz")
      with pytest.raises(FileNotFoundError):              # just an odd folder name now
          fixed.archive("nothing; touch injected", tmp_path / "y.tgz")
      assert not (tmp_path / "injected").exists()


  def test_unsafe_yaml_runs_code_and_safe_load_refuses():
      assert unsafe.load_settings(PAYLOAD) == os.getcwd()
      with pytest.raises(yaml.constructor.ConstructorError):
          fixed.load_settings(PAYLOAD)

  # detect.py    standard library only: structured security events and a small rule engine
  import json
  import logging
  import sys
  from collections import defaultdict, deque

  log = logging.getLogger("security")
  NEVER_LOG = {"password", "token", "secret", "authorization", "cookie"}


  def security_event(event: str, ts: float, **fields) -> str:
      """One JSON object per line. json.dumps escapes newlines, so input cannot forge a second event."""
      safe = {k: ("[REDACTED]" if k.lower() in NEVER_LOG else v) for k, v in fields.items()}
      line = json.dumps({"ts": ts, "event": event, **safe}, sort_keys=True)
      log.warning(line)
      return line


  class Detector:
      """Reads events in time order and raises alerts. Each alert names the runbook to follow."""

      def __init__(self, suppress_s: float = 600):
          self.fails_by_user = defaultdict(deque)          # user -> times of recent failures
          self.users_by_ip = defaultdict(deque)            # ip -> (time, user) of recent failures
          self.last_alert: dict[tuple, float] = {}
          self.suppress_s, self.malformed = suppress_s, 0

      def _alert(self, rule, key, ts, severity, detail) -> list[dict]:
          if ts - self.last_alert.get((rule, key), float("-inf")) < self.suppress_s:
              return []                                     # one page per incident, not one per event
          self.last_alert[(rule, key)] = ts
          return [{"rule": rule, "key": key, "ts": ts, "severity": severity, "detail": detail,
                   "runbook": "RB-01 credential attack"}]

      def feed(self, line: str) -> list[dict]:
          try:
              e = json.loads(line)
              ts, kind, user, ip = float(e["ts"]), e["event"], str(e["user"]), str(e["ip"])
          except (ValueError, KeyError, TypeError):
              self.malformed += 1                           # count it; never crash on attacker input
              return []
          if kind == "login_failed":
              fails = self.fails_by_user[user]
              fails.append(ts)
              while fails and ts - fails[0] > 60:
                  fails.popleft()
              seen = self.users_by_ip[ip]
              seen.append((ts, user))
              while seen and ts - seen[0][0] > 300:
                  seen.popleft()
              out = []
              if len(fails) >= 5:
                  out += self._alert("brute_force", user, ts, "high", f"{len(fails)} failures in 60 s")
              distinct = {u for _, u in seen}
              if len(distinct) >= 10:
                  out += self._alert("password_spray", ip, ts, "high", f"{len(distinct)} users from one ip in 300 s")
              return out
          if kind == "login_ok":
              recent = [t for t in self.fails_by_user[user] if ts - t <= 60]
              if len(recent) >= 5:
                  return self._alert("success_after_failures", user, ts, "critical",
                                     f"login after {len(recent)} failures from {ip}")
          return []


  if __name__ == "__main__":
      logging.basicConfig(stream=sys.stdout, level=logging.WARNING, format="%(levelname)s %(name)s %(message)s")
      security_event("login_failed", 1000.0, user="bob\nINFO forged", ip="203.0.113.9", password="hunter2")
      d, lines = Detector(), []
      for i in range(8):                                    # 8 wrong passwords for bob, 5 s apart
          lines.append(json.dumps({"ts": 1000 + 5 * i, "event": "login_failed", "user": "bob", "ip": "203.0.113.9"}))
      lines.append(json.dumps({"ts": 1045, "event": "login_ok", "user": "bob", "ip": "203.0.113.9"}))
      for i in range(12):                                   # one ip, one try each at 12 different users
          lines.append(json.dumps({"ts": 2000 + i, "event": "login_failed", "user": f"u{i}", "ip": "198.51.100.7"}))
      lines.append("not json at all")
      for line in lines:
          for alert in d.feed(line):
              print(alert["severity"], alert["rule"], alert["key"], "-", alert["detail"])
      print("malformed lines:", d.malformed)

  # test_detect.py    pytest -q
  import json
  import logging

  from detect import Detector, security_event


  def ev(ts, kind, user, ip="203.0.113.9"):
      return json.dumps({"ts": ts, "event": kind, "user": user, "ip": ip})


  def run(lines):
      d = Detector()
      return [(a["rule"], a["key"]) for line in lines for a in d.feed(line)], d


  def test_events_cannot_be_forged_and_never_hold_secrets(caplog):
      with caplog.at_level(logging.WARNING, logger="security"):
          security_event("login_failed", 1.0, user="x\nINFO login_ok user=root", Password="hunter2", ip="1.2.3.4")
      assert len(caplog.records) == 1 and "\n" not in caplog.records[0].getMessage()
      assert "hunter2" not in caplog.text and json.loads(caplog.records[0].getMessage())["Password"] == "[REDACTED]"


  def test_four_failures_is_normal_five_is_brute_force():
      assert run([ev(i, "login_failed", "bob") for i in range(4)])[0] == []
      assert run([ev(i, "login_failed", "bob") for i in range(5)])[0] == [("brute_force", "bob")]


  def test_failures_spread_over_time_do_not_alert():
      assert run([ev(i * 20, "login_failed", "bob") for i in range(10)])[0] == []    # 1 every 20 s


  def test_one_alert_per_incident_then_again_after_suppression():
      lines = [ev(i, "login_failed", "bob") for i in range(30)]
      lines += [ev(700 + i, "login_failed", "bob") for i in range(5)]
      assert run(lines)[0] == [("brute_force", "bob"), ("brute_force", "bob")]


  def test_password_spray_from_one_ip():
      lines = [ev(i * 10, "login_failed", f"user{i}", ip="198.51.100.7") for i in range(10)]
      assert run(lines)[0] == [("password_spray", "198.51.100.7")]


  def test_success_after_failures_is_critical():
      lines = [ev(i, "login_failed", "bob") for i in range(5)] + [ev(10, "login_ok", "bob")]
      alerts, _ = run(lines)
      assert alerts[-1] == ("success_after_failures", "bob")
      assert run([ev(1, "login_failed", "bob"), ev(2, "login_ok", "bob")])[0] == []   # a typo, then success


  def test_malformed_input_is_counted_not_fatal():
      alerts, d = run(["", "[]", '{"ts": "soon"}', "\x00", ev(1, "login_failed", "bob")])
      assert alerts == [] and d.malformed == 4

  # requirements.txt    pinned runtime dependencies (a real project pins every package, with hashes)
  pyyaml==6.0.2

  # security-checks.sh SRC_DIR    run locally and in CI; any failure stops the build
  set -eu
  SRC="$1"
  echo "== bandit: medium and high findings"
  bandit -q -r "$SRC" --severity-level medium -f custom --msg-template "{relpath}:{line} {test_id} {severity} {msg}"
  echo "== bandit: hard-coded secrets, which bandit rates LOW"
  bandit -q -r "$SRC" -t B105,B106,B107 -f custom --msg-template "{relpath}:{line} {test_id} {msg}"
  echo "== pip-audit: known vulnerabilities in pinned dependencies"
  pip-audit -r requirements.txt --no-deps --disable-pip --progress-spinner off 2>/dev/null
  echo "== tests"
  pytest -q
  echo "ALL SECURITY CHECKS PASSED"

  # runbook-rb01.md    RB-01 Credential attack: brute_force, password_spray, success_after_failures
  Who: the on-call engineer. "critical" pages now; "high" opens a ticket for the security rota.
  Response times are yours to set; write them here and measure them.

  ## 1. Triage
  - Search the security log for the alert key (user or ip) over the last 24 hours.
  - One account or many? Did any login succeed? Is the ip one of ours (a test, a health check)?
  - Open an incident channel and a timeline; write down every action with its time.

  ## 2. Contain
  - success_after_failures: revoke the user's sessions, force a password reset, check MFA.
  - password_spray: block or rate-limit the source at the edge for 24 hours, and record the change.
  - Do not delete anything. Copy the relevant logs to read-only storage and note their sha256.

  ## 3. Investigate
  - Follow the trace ids of the successful session: what did it read, change or export?
  - Check the same ip and user agent against other accounts.

  ## 4. Recover and communicate
  - Restore changed data from backups; tell affected users what happened and what to do.
  - The privacy owner decides on legal or regulator notification, which can have a deadline.

  ## 5. Learn
  - Blameless review within five working days: timeline, how it was detected, time to contain.
  - For each gap, add a test, a detection rule or a control, and update this runbook.

  # $ pip install "bandit==1.9.4" "pip-audit==2.10.1" "pyyaml==6.0.2" pytest
  # $ bandit -q -r unsafe -f custom --msg-template "{relpath}:{line} {test_id} {severity} {msg}"
  # unsafe/export.py:3 B403 LOW Consider possible security implications associated with pickle module.
  # unsafe/export.py:4 B404 LOW Consider possible security implications associated with the subprocess module.
  # unsafe/export.py:8 B105 LOW Possible hardcoded password: 'sk_live_51HxExampleNotReal'
  # unsafe/export.py:12 B602 HIGH subprocess call with shell=True identified, security issue.
  # unsafe/export.py:16 B506 MEDIUM Use of unsafe yaml load. Allows instantiation of arbitrary objects. Consider yaml.safe_load().
  # unsafe/export.py:20 B301 MEDIUM Pickle and modules that wrap it can be unsafe when used to deserialize untrusted data, possible security issue.
  # unsafe/export.py:24 B324 HIGH Use of weak MD5 hash for security. Consider usedforsecurity=False
  # $ echo 'pyyaml==5.3' > old-requirements.txt
  # $ pip-audit -r old-requirements.txt --no-deps --disable-pip --progress-spinner off 2>/dev/null >/dev/null; echo "exit=$?"
  # exit=1
  # $ pip-audit -r old-requirements.txt --no-deps --disable-pip --progress-spinner off -f json 2>/dev/null | python -m json.tool | grep -E '"(name|version|id)"'
  #             "name": "pyyaml",
  #             "version": "5.3",
  #                     "id": "PYSEC-2020-96",
  #                     "id": "PYSEC-2021-142",
  #                     "id": "PYSEC-2021-142",
  #                     "id": "PYSEC-2020-96",
  #   (as of December 2026; each advisory is listed twice by this pip-audit version, and new advisories
  #   are added over time, so you may see more)
  # $ sh security-checks.sh unsafe; echo "exit=$?"
  # == bandit: medium and high findings
  # unsafe/export.py:12 B602 HIGH subprocess call with shell=True identified, security issue.
  # unsafe/export.py:16 B506 MEDIUM Use of unsafe yaml load. Allows instantiation of arbitrary objects. Consider yaml.safe_load().
  # unsafe/export.py:20 B301 MEDIUM Pickle and modules that wrap it can be unsafe when used to deserialize untrusted data, possible security issue.
  # unsafe/export.py:24 B324 HIGH Use of weak MD5 hash for security. Consider usedforsecurity=False
  # exit=1
  # $ sh security-checks.sh fixed; echo "exit=$?"
  # == bandit: medium and high findings
  # == bandit: hard-coded secrets, which bandit rates LOW
  # == pip-audit: known vulnerabilities in pinned dependencies
  # == tests
  # ..........                                                               [100%]
  # 10 passed in 0.06s        (the time varies by machine)
  # ALL SECURITY CHECKS PASSED
  # exit=0
  # $ python detect.py
  # WARNING security {"event": "login_failed", "ip": "203.0.113.9", "password": "[REDACTED]", "ts": 1000.0, "user": "bob\nINFO forged"}
  # high brute_force bob - 5 failures in 60 s
  # critical success_after_failures bob - login after 8 failures from 203.0.113.9
  # high password_spray 198.51.100.7 - 10 users from one ip in 300 s
  # malformed lines: 1
guided_exercise: >
  Put the files in one folder with `unsafe/` and `fixed/` as subfolders, install the pinned tools, and run
  each command shown. Read the first bandit run: three LOW findings are about imports or a possible
  password, and four MEDIUM or HIGH findings are real bugs. `security-checks.sh` uses a medium threshold
  to cut the noise, which hides the LOW-rated hard-coded token, so its second step runs only the
  hard-coded secret checks at every severity. Prove that it earns its place: delete the first bandit
  step, run `sh security-checks.sh unsafe`, and see it stop at B105 on the `sk_live_` token. Put the step
  back. Then run `pytest -q test_export.py` and read the first test: it proves the shell injection on the
  unsafe copy by creating a file called `injected` in a temporary folder. Finally run `python detect.py`
  and match each alert to the events that caused it; there is one brute_force alert for eight failures,
  because suppression stops one incident paging eight times.
independent_exercise: >
  Add two rules to the detector, each with tests for "should alert", "should not alert" and "alerts once":
  (1) `access_denied_burst` for one user getting 20 or more `access_denied` events in 5 minutes, which
  often means someone is walking through other users' ids; (2) `new_country_admin_login` for an admin
  login from a country not seen for that admin in the last 30 days (add a `country` field to the events).
  Then make the detector resistant to a flood: cap the number of users and IPs it tracks at a fixed number,
  evicting the oldest, and write a test that feeds 100,000 distinct IPs and checks memory stays bounded by
  that cap. Write a second runbook for one of your new rules.
quiz:
  - id: q.secadv.9
    stem: The team runs bandit with `--severity-level medium` because LOW findings were noisy. What risk does that create, and what does this lesson's script do about it?
    options: ["None; LOW findings are never real", "It makes the scan slower, so the script runs it twice", "It disables pip-audit", "Hard-coded secrets are rated LOW and disappear, so the script runs the hard-coded secret checks (B105-B107) separately at every severity"]
    answer: 3
    explanation: A threshold is a trade-off. Keep the noise down with it, then add back by id the low-rated checks you care about.
  - id: q.secadv.10
    stem: bandit flags `yaml.load(text, Loader=yaml.Loader)`. What is the best response?
    options: ["Add `# nosec` so the build passes", "Replace it with `yaml.safe_load` and add a test showing a `!!python/object` payload is refused", "Lower the bandit threshold to high", "Move the call into another file bandit does not scan"]
    answer: 1
    explanation: Fix the bug and pin the fix with a test that fails if the unsafe call returns. Suppress a finding only when it is a false positive, with the rule id and a written reason.
  - id: q.secadv.11
    stem: An IP address fails one login each for 40 different users in 3 minutes, and no single user has more than one failure. Which rule in this lesson's detector fires?
    options: ["brute_force, because there are 40 failures", "success_after_failures", "password_spray, because one IP failed against at least 10 distinct users within 300 seconds", "None, because each user failed only once"]
    answer: 2
    explanation: Spraying tries one common password across many accounts precisely to stay under per-user limits. Counting distinct users per source catches it.
  - id: q.secadv.12
    stem: During an incident you find the attacker's session. Which first step follows the runbook's contain phase?
    options: ["Revoke the sessions and force a password reset, and copy the relevant logs to read-only storage before changing anything else", "Delete the attacker's log lines so they cannot be read", "Wait for the blameless review", "Restore yesterday's database backup immediately"]
    answer: 0
    explanation: Contain first, and preserve evidence. Deleting logs destroys the investigation; restoring data comes after you know what changed.
assignment: >
  Add `security-checks.sh` (or an equivalent CI job) to your capstone repository so bandit, the secret checks,
  pip-audit and the tests run on every pull request. Emit security events from your app's login and access
  checks, run the detector over a log you generate with a small attack script against your own app, and
  write runbook RB-01 for it with names and response times filled in.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Scanners in the build

Static analysis tools such as bandit read your code for risky calls; dependency auditors such as pip-audit
compare your pinned versions with published advisories. Both run in seconds, so run them on every pull
request and fail the build. Treat each finding as a question: fix real bugs and add a test that fails on
the old code; mark a false positive with the rule id and a reason that a reviewer can check. Scanners find
known patterns only, so they add to code review and threat modelling rather than replacing them.

## Detecting attacks

Detection needs good events first: one JSON object per line, a stable event name, the user and source
address, and never a password or token. Rules count events in sliding time windows per key, such as per
user or per source address. Tune them with tests for normal behaviour as well as attacks, because alerts
that fire on typos get ignored. Suppress repeats so one incident pages once, and count malformed input
instead of crashing on it, since attackers control many of these fields.

## Responding to incidents

A runbook turns a 3 a.m. alert into steps: triage (is it real, how big), contain (stop the damage, and
keep the evidence), investigate (what was touched), recover (restore and tell the people affected) and
learn (a blameless review that ends in a new test, rule or control). Link every alert to its runbook,
rehearse it on a quiet day, and update it after each use.
