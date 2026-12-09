---
id: lesson.devops.supply-chain-security
title: "Supply-chain security: lock files, audits, SBOMs, signatures and CI tokens"
type: text
track: devops
topics: [CI/CD, GitHub Actions, Web security]
est_min: 70
objectives:
  - Lock every Python dependency to an exact version and hash, install with `--require-hashes --only-binary :all:`, and explain what each flag stops.
  - Fail CI on known vulnerabilities with pip-audit, and manage exceptions that have a reason, an owner and an end date.
  - Produce an SBOM for each build and use it to answer "which services ship the affected version?" without touching a server.
  - Explain what signing an artifact proves and what it does not, and where image scanning fits.
  - Give CI jobs least-privilege tokens, pin third-party actions to commit SHAs, and avoid running untrusted pull request code with secrets.
prerequisites: [lesson.devops.actions-release-workflow, lesson.devops.docker-images-multistage, lesson.devops.cloud-iam-networking]
real_world: >
  Your service runs far more code that other people wrote than code your team wrote - packages, base images
  and CI actions. Attackers know this: they publish look-alike packages, take over maintainers' accounts,
  move a popular action's tag to malicious code, or steal a CI token that can push to the registry. When a
  serious library vulnerability is announced, the teams that respond in hours are the ones that already know
  exactly what they ship, can rebuild with one changed pin, and can prove which image came from which build.
visual: |
  requirements.in ──uv pip compile──► requirements.txt (exact versions + sha256)
        │                                   │ pip install --require-hashes --only-binary :all:
        │                                   ▼
        │                           pip-audit ──► audit_gate (exceptions with end dates) ──► fail CI
        ▼                                   │
  build image ──► scan image (OS + Python packages) ──► SBOM (what is inside) ──► sign digest
        │                                                                            │
        └── CI job: permissions contents: read, actions pinned to commit SHAs ───────┘
                                       deploy: verify signature, then run by digest
visual_alt: >
  A requirements.in file is compiled into a lock file with exact versions and hashes, which is installed with
  hash checking and wheels only. pip-audit checks the locked versions and a gate fails CI unless a dated
  exception applies. The built image is scanned, an SBOM lists what is inside, and the image digest is
  signed. CI jobs get read-only tokens by default and use actions pinned to commit SHAs. Deployment
  verifies the signature and runs the image by digest.
visual_caption: Know what you ship, refuse what changed, and give each build step only the access it needs.
references:
  - {resource: owasp-top-ten, role: primary, note: "Read the entries on vulnerable or outdated components and on software supply chain and integrity failures; the names differ slightly between editions."}
  - {resource: github-actions-docs, role: secondary, note: "Read the security guides, including the GITHUB_TOKEN permissions and the advice on third-party actions and pull_request_target."}
  - {resource: owasp-cheat-sheets, role: optional, note: Search the series for the cheat sheets on dependency management and on CI/CD security.}
walkthrough: |
  # Lines starting with $ are typed; the rest is output. Tool versions used: pip-audit 2.10.1,
  # cyclonedx-bom 9.0.2, uv 0.11.32. Advisory counts come from the live vulnerability database on the day
  # this lesson was checked (2026-12-09), so yours will differ; the shape of the result will not.
  $ python -m venv .venv && . .venv/bin/activate
  $ pip install -q uv==0.11.32 pip-audit==2.10.1 cyclonedx-bom==9.0.2 cryptography pyyaml packaging

  # 1. Pin and lock. requirements.in says what the app needs; the lock file says exactly what gets installed.
  # --exclude-newer 2024-03-01 resolves as if it were that day, to stand in for an old lock file you inherit.
  # file: requirements.in
  # What the app needs, with the widest versions it supports. The lock file pins the exact ones.
  idna>=3
  urllib3>=2,<3
  $ uv pip compile requirements.in --generate-hashes --no-header -q --exclude-newer 2024-03-01 -o requirements.txt
  $ cat requirements.txt
  idna==3.6 \
      --hash=sha256:9ecdbbd083b06798ae1e86adcbfe8ab1479cf864e4ee30fe4e46a003d12491ca \
      --hash=sha256:c05567e9c24a6b9faaa835c4821bad0590fbb9d5779e7caa6e1cc4978e7eb24f
      # via -r requirements.in
  urllib3==2.2.1 \
      --hash=sha256:450b20ec296a467077128bff42b73080516e71b56ff59a60a02bef2232c4fa9d \
      --hash=sha256:d0570876c61ab9e520d776c38acbbb5b05a776d3f9ff98a5c8fd5162a444cf19
      # via -r requirements.in

  # Simulate a swapped download: change one character of the wheel's recorded hash.
  $ sed 's/450b20ec/450b20ed/' requirements.txt > tampered.txt
  $ pip install -q --only-binary :all: --require-hashes -r tampered.txt
  ERROR: THESE PACKAGES DO NOT MATCH THE HASHES FROM THE REQUIREMENTS FILE. If you have updated the package versions, please update the hashes. Otherwise, examine the package contents carefully; someone may have tampered with them.
      urllib3==2.2.1 from https://files.pythonhosted.org/packages/a2/73/a68704750a7679d0b6d3ad7aa8d4da8e14e151ae82e6fee774e6e0d05ec8/urllib3-2.2.1-py3-none-any.whl (from -r tampered.txt (line 5)):
          Expected sha256 450b20ed296a467077128bff42b73080516e71b56ff59a60a02bef2232c4fa9d
          Expected     or d0570876c61ab9e520d776c38acbbb5b05a776d3f9ff98a5c8fd5162a444cf19
               Got        450b20ec296a467077128bff42b73080516e71b56ff59a60a02bef2232c4fa9d
  $ pip install -q --only-binary :all: --require-hashes -r requirements.txt && echo installed
  installed

  # 2. Audit. pip-audit looks every pinned version up in the Python vulnerability database.
  # The gate adds what a team needs: duplicates removed, and exceptions that have a reason and an end date.
  # file: audit-ignore.toml
  # Every exception has a reason, an owner and an end date. An expired entry stops counting.
  [[ignore]]
  id = "PYSEC-2024-60"
  reason = "idna.encode() is only called on hostnames we validate to 253 characters first"
  owner = "platform-team"
  expires = 2026-01-31
  # file: audit_gate.py
  """A CI gate around pip-audit: fail on known vulnerabilities unless a dated, explained exception covers them.

  Usage: pip-audit -r requirements.txt --disable-pip -f json -o audit.json ; python audit_gate.py audit.json
  """
  import datetime
  import json
  import sys
  import tomllib

  from packaging.version import Version


  def main(report_path: str, ignore_path: str = "audit-ignore.toml", today: datetime.date | None = None) -> int:
      today = today or datetime.date.today()
      with open(ignore_path, "rb") as f:
          ignores = {i["id"]: i for i in tomllib.load(f).get("ignore", [])}
      with open(report_path) as f:
          deps = json.load(f)["dependencies"]
      blocking = 0
      for dep in deps:
          vulns = {v["id"]: v for v in dep.get("vulns", [])}          # the feed can list one id twice
          if not vulns:
              continue
          open_ids = []
          for vid, v in sorted(vulns.items()):
              rule = ignores.get(vid)
              if rule and rule["expires"] >= today:
                  print(f"  ignored {dep['name']} {vid} until {rule['expires']}: {rule['reason']}")
              else:
                  if rule:
                      print(f"  exception for {vid} expired on {rule['expires']}; it counts again")
                  open_ids.append(vid)
          fixes = [Version(fx) for v in vulns.values() for fx in v["fix_versions"]
                   if Version(fx).major == Version(dep["version"]).major]
          target = max(fixes) if fixes else "no fix yet"
          print(f"{dep['name']} {dep['version']}: {len(vulns)} advisories, {len(open_ids)} blocking; "
                f"upgrade to >= {target} on the same major version clears all with a fix")
          blocking += len(open_ids)
      print("FAIL" if blocking else "PASS", f"({blocking} blocking)")
      return 1 if blocking else 0


  if __name__ == "__main__":
      sys.exit(main(*sys.argv[1:]))
  $ pip-audit -r requirements.txt --disable-pip -f json -o audit.json
  Found 20 known vulnerabilities in 2 packages
  $ python audit_gate.py audit.json
    exception for PYSEC-2024-60 expired on 2026-01-31; it counts again
  idna 3.6: 2 advisories, 2 blocking; upgrade to >= 3.15 on the same major version clears all with a fix
  urllib3 2.2.1: 9 advisories, 9 blocking; upgrade to >= 2.8.0 on the same major version clears all with a fix
  FAIL (11 blocking)

  # 3. SBOM. Record what this lock ships (pretend the billing service still runs it), then upgrade.
  # uv keeps the versions already in requirements.txt unless you pass --upgrade (or --upgrade-package NAME).
  $ cyclonedx-py requirements requirements.txt -o sbom-billing.cdx.json
  $ uv pip compile requirements.in --generate-hashes --no-header -q --upgrade -o requirements.txt
  $ grep == requirements.txt
  idna==3.21 \
  urllib3==2.8.0 \
  $ pip-audit -r requirements.txt --disable-pip -f json -o audit.json
  No known vulnerabilities found
  $ python audit_gate.py audit.json
  PASS (0 blocking)
  $ cyclonedx-py requirements requirements.txt -o sbom-visits.cdx.json
  # file: sbom_query.py
  """A new advisory is published for urllib3 below 2.5.0. Which of our services ship an affected version?

  Each service's CI stored an SBOM (CycloneDX JSON) next to its image, so we search files, not servers.
  """
  import json
  import pathlib
  import sys

  from packaging.version import Version

  name, fixed = sys.argv[1], Version(sys.argv[2])
  for path in sorted(pathlib.Path(".").glob("sbom-*.cdx.json")):
      service = path.name.removeprefix("sbom-").removesuffix(".cdx.json")
      for comp in json.loads(path.read_text())["components"]:
          if comp["name"] == name:
              status = "AFFECTED" if Version(comp["version"]) < fixed else "ok"
              print(f"{service:8} {comp['purl']:28} {status}")
  $ python sbom_query.py urllib3 2.5.0
  billing  pkg:pypi/urllib3@2.2.1       AFFECTED
  visits   pkg:pypi/urllib3@2.8.0       ok

  # 4. Sign. A signature proves who released a file and that no byte changed since.
  # file: sign_demo.py
  """What a signature on a release artifact proves, with Ed25519 from the `cryptography` package.

  In CI the private key lives in a key store (or Sigstore issues a short-lived one); consumers hold only the public key.
  """
  import hashlib
  import pathlib

  from cryptography.exceptions import InvalidSignature
  from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

  artifact = pathlib.Path("sbom-visits.cdx.json")          # any file you release: a wheel, an SBOM, an image digest
  private_key = Ed25519PrivateKey.generate()
  public_key = private_key.public_key()

  digest = hashlib.sha256(artifact.read_bytes()).digest()
  signature = private_key.sign(digest)                      # done once, by the release job
  print("signed sha256", digest.hex()[:16], "signature bytes:", len(signature))


  def verify(data: bytes) -> str:
      try:
          public_key.verify(signature, hashlib.sha256(data).digest())
          return "valid"
      except InvalidSignature:
          return "INVALID: do not deploy"


  original = artifact.read_bytes()
  print("original file:", verify(original))
  tampered = bytearray(original)
  tampered[100] ^= 0x01                                     # flip one bit of one byte
  print("one bit changed:", verify(bytes(tampered)))
  $ python sign_demo.py
  signed sha256 efb94d9b03479352 signature bytes: 64
  original file: valid
  one bit changed: INVALID: do not deploy
  # (the digest differs on every run: the SBOM has a timestamp and a random serial number)

  # 5. CI tokens and third-party actions. The old workflow, the fixed one, and a checker.
  # file: old-ci.yml
  # old-ci.yml: a pull-request workflow as it is still found in many repositories.
  name: CI
  on:
    pull_request_target:
  jobs:
    test:
      runs-on: ubuntu-latest
      permissions: write-all
      steps:
        - uses: actions/checkout@v6
          with:
            ref: ${{ github.event.pull_request.head.sha }}
        - uses: some-org/setup-tool@main
        - run: pip install -r requirements.txt && pytest
  # file: .github/workflows/ci.yml
  name: CI
  on:
    pull_request:
  permissions:
    contents: read
  jobs:
    test:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803  # v6.1.0
          with:
            persist-credentials: false
        - uses: actions/setup-python@ece7cb06caefa5fff74198d8649806c4678c61a1  # v6.3.0
          with:
            python-version: "3.13"
        - run: "pip install --only-binary :all: --require-hashes -r requirements.txt"
        - run: pip install pip-audit==2.10.1 && pip-audit -r requirements.txt --disable-pip
  # file: lint_workflow.py
  """Flag the GitHub Actions settings behind most CI supply-chain incidents.

  Usage: python lint_workflow.py old-ci.yml .github/workflows/ci.yml
  """
  import re
  import sys

  import yaml

  FULL_SHA = re.compile(r"@[0-9a-f]{40}$")


  def problems(wf: dict) -> list[str]:
      out = []
      events = wf.get("on", wf.get(True)) or {}        # YAML 1.1 reads the bare key `on` as True
      events = [events] if isinstance(events, str) else list(events)
      if "permissions" not in wf:
          out.append("no top-level permissions: the token gets the repository default, which may be write")
      for name, job in (wf.get("jobs") or {}).items():
          perms = job.get("permissions", wf.get("permissions"))
          if perms == "write-all":
              out.append(f"{name}: write-all grants every scope; list only the scopes this job needs")
          for step in job.get("steps") or []:
              uses = step.get("uses", "")
              if uses and not uses.startswith("./") and not FULL_SHA.search(uses):
                  out.append(f"{name}: {uses} is not pinned to a full commit SHA; a moved tag changes your CI")
              ref = str((step.get("with") or {}).get("ref", ""))
              if "pull_request_target" in events and "pull_request.head" in ref:
                  out.append(f"{name}: checks out untrusted PR code under pull_request_target, "
                             "which runs with secrets and a write token")
      return out


  def main(paths: list[str]) -> int:
      found = 0
      for path in paths:
          with open(path) as f:
              for p in problems(yaml.safe_load(f)):
                  print(f"{path}: {p}")
                  found += 1
      print(f"{found} problem(s)")
      return 1 if found else 0


  if __name__ == "__main__":
      sys.exit(main(sys.argv[1:]))
  $ python lint_workflow.py old-ci.yml .github/workflows/ci.yml
  old-ci.yml: no top-level permissions: the token gets the repository default, which may be write
  old-ci.yml: test: write-all grants every scope; list only the scopes this job needs
  old-ci.yml: test: actions/checkout@v6 is not pinned to a full commit SHA; a moved tag changes your CI
  old-ci.yml: test: checks out untrusted PR code under pull_request_target, which runs with secrets and a write token
  old-ci.yml: test: some-org/setup-tool@main is not pinned to a full commit SHA; a moved tag changes your CI
  5 problem(s)

  # Not run here: image scanning. With Trivy or Grype installed you would scan the built image, e.g.
  #   trivy image --severity HIGH,CRITICAL --exit-code 1 ghcr.io/example/visits:1.4.0
  # and with Sigstore's cosign you would sign the pushed image by digest instead of with your own key.
guided_exercise: >
  Run the walkthrough in a fresh folder. Then delete `--only-binary :all:` from the tampered install and run it
  again - pip now finds the source archive, whose hash is still listed, builds urllib3 from it and succeeds,
  which shows why locked installs should use wheels only where they exist. Next set the exception's `expires`
  to a date next month, rerun the first audit and confirm one advisory moves from blocking to ignored. Finally
  add `permissions: write-all` to the fixed workflow's test job and confirm the checker flags it.
independent_exercise: >
  Add three rules to lint_workflow.py, each with a pytest test - a job that uses `secrets.` in a workflow
  triggered by `pull_request_target`; a `run:` step that pipes curl into a shell; and a job with `packages:
  write` that is not tied to a GitHub environment. Then extend audit_gate.py so an exception without a reason
  or with an expiry more than 90 days away is itself an error.
quiz:
  - id: q.devadv.9
    stem: What does installing with `--require-hashes` from a hashed lock file protect against?
    options: ["Every known vulnerability in the locked versions", "A malicious maintainer publishing a new version", "Installing a file whose contents differ from the one recorded when the lock was made", "Typos in import statements"]
    answer: 2
    explanation: Hashes prove the bytes are the ones you locked. They say nothing about whether those bytes are safe; that is what auditing is for.
  - id: q.devadv.10
    stem: "A critical advisory for a widely used library is published at 09:00. Your company runs 40 services. Which practice lets you list the affected services before 09:30?"
    options: ["An SBOM stored for every build, searched for the library and its versions", "Logging in to each server and running pip freeze", "Reading every repository's requirements.in", "Waiting for each team's next CI run"]
    answer: 0
    explanation: The SBOM records what each build actually shipped, including transitive packages that requirements.in does not list.
  - id: q.devadv.11
    stem: A third-party action is used as `some-org/deploy@v2`. Its maintainer's account is taken over and the `v2` tag is moved to new code. What prevents your next run from executing that code?
    options: ["Setting `timeout-minutes` on the job", "Running the job on ubuntu-latest", "Storing the deploy token as a secret", "Pinning the action to a full commit SHA, which cannot be moved"]
    answer: 3
    explanation: Tags and branches are movable pointers. A commit SHA names exact content; update it deliberately, for example with Dependabot.
  - id: q.devadv.12
    stem: An image signature verifies correctly. What does that prove?
    options: ["The image has no vulnerabilities", "The holder of the signing key signed exactly these bytes, and they have not changed since", "The image was built from reviewed code", "The image is small enough to deploy"]
    answer: 1
    explanation: A signature is about origin and integrity. Build provenance, reviews and scanning answer the other questions.
assignment: >
  Harden your bookmarks API repository - a hashed lock file installed with `--require-hashes`, a CI job that
  runs pip-audit through your gate with an exceptions file, an SBOM uploaded as a build artifact, every action
  pinned to a commit SHA, top-level `permissions: contents: read` and write scopes only on the job that
  publishes. Write a one-page SECURITY.md that says how a new advisory is handled, who owns exceptions and
  how long they may last.
completion: "quiz >= 75% and independent exercise done"
review_by: 2027-06-01
---
## Pin, lock and verify

A loose requirement such as `urllib3>=2,<3` says what your code supports. A lock file records the exact
version of every package, including the ones you never named, and a hash of each file. Installing with
`--require-hashes` refuses any file that does not match, and `--only-binary :all:` stops pip from falling
back to a source archive and running its build code. Pinning has a cost: nothing updates unless you update
it, so pair locks with a bot or a scheduled job that proposes upgrades, and with an audit that fails CI.
Container base images are pinned the same way, by digest (`image@sha256:...`) rather than by a tag that can
move.

## Know what you ship

pip-audit checks Python packages; image scanners such as Trivy and Grype also read the operating system
packages inside each layer. Both only know about vulnerabilities that have been reported, so they reduce risk
rather than prove safety, and they produce noise you must manage: exceptions need a reason, an owner and an
expiry, or they become permanent. An SBOM (CycloneDX or SPDX) is the list of components in a build. Stored
next to each image, it turns "are we affected?" into a search instead of an investigation.

## Prove where it came from, and limit who can change it

A signature binds an artifact's digest to a key; Sigstore's cosign can sign with short-lived keys tied to the
CI job's identity, so there is no long-lived private key to steal. Provenance attestations go further and
record which workflow and commit built the artifact. None of this helps if CI itself is easy to abuse, so give
`GITHUB_TOKEN` read-only permissions by default and write scopes only to the job that needs them, pin actions to
commit SHAs, keep secrets in environments with reviewers, and never check out and run a fork's code in a
`pull_request_target` workflow, which runs with your secrets. Image scanning and cosign were described, not
run, in the sandbox that checked this lesson.
