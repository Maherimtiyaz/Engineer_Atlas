# CODE_EXECUTION_SECURITY.md

## 1. Decision [Rec]
| Mode | When | Who is at risk | Status |
|---|---|---|---|
| **A. Browser (Pyodide in a Web Worker)** | All MVP exercises and DSA problems | Only the learner's own browser tab | **Build in M5a** |
| **B. Server (isolated ephemeral sandbox)** | Packages Pyodide cannot run; tamper-proof graded assessments; more than one user | Our infrastructure and other users | **Design only. Build in M5b only if D6 approves, and never public before the §4 tests pass** [C §10] |

**Why A first:** with one learner, running their own code in their own browser has no attacker and no
victim. It costs $0 and has no server to escape from. Pyodide is maintained [V: repo `pyodide/pyodide`,
docs 200].

## 2. Mode A: browser security model
| Control | Detail |
|---|---|
| Isolation from the page | Code runs in a dedicated **Web Worker**: no DOM, no access to app storage APIs from Python unless explicitly bridged (they are not) |
| Timeout | The main thread terminates the worker after N seconds (default 5 s; up to 20 s for heavier problems) and starts a fresh one |
| Memory | The browser caps WebAssembly memory; the runner also limits input/output size (1 MB stdout) |
| Network | Pyodide can reach JavaScript `fetch` through its `js` module. Controls: a strict **Content-Security-Policy** `connect-src 'self'` for the worker, and the runner removes the `js`/`pyodide.http` imports from exercise code before execution. *Limitation:* this is defence in depth, not a security boundary; acceptable because the only person affected is the learner |
| Packages | Only a pinned allowlist (standard library + e.g. NumPy) loaded from our own static bundle, never from arbitrary URLs |
| Hidden tests | **Not secret in mode A**: they ship to the browser. That is fine for self-practice. Assessments that must be tamper-proof are marked "server-graded" and wait for mode B |
| Supply chain | Pyodide and Monaco served from our own build with Subresource Integrity, pinned versions |

## 3. Mode B: server sandbox design (for approval, not build)
```mermaid
flowchart LR
  API[FastAPI] -->|job row: code, problem_id| Q[(Postgres jobs table)]
  W[Runner worker, separate host<br/>no app secrets, no DB creds except job queue role] -->|claim job| Q
  W -->|create| SB[Ephemeral sandbox per run]
  SB -->|stdout, results| W -->|write result| Q
  API -->|poll / stream result| Browser
```
Every control the brief requires [C §10], and how it is implemented:
| Control | Implementation |
|---|---|
| Container isolation | A per-run sandbox with a **gVisor** (`runsc`) runtime, or a **Firecracker microVM**. Plain Docker shares the host kernel and is not enough on its own. A separate host from the API |
| CPU / memory quotas | cgroups: 1 vCPU, 256–512 MB, `pids.max` 64 |
| Timeouts | Wall-clock 10 s (configurable per problem, max 30 s); the runner kills and destroys the sandbox |
| Filesystem | Read-only root image; a writable tmpfs of 16 MB; no host mounts; non-root UID; no capabilities (`--cap-drop=ALL`), `no-new-privileges`, seccomp profile |
| Network | `--network none` by default; a per-problem allowlist only if a project requires it |
| No secrets | The runner host has no app secrets, no provider keys; its DB role can only read/write the jobs table |
| Hidden tests | Mounted read-only into the sandbox at run time from the runner host; never sent to the browser; results return only pass/fail and the visible-case diff |
| Cleanup | Sandbox destroyed after each run; a janitor removes anything older than 2 minutes |
| Abuse controls | Per-user: 10 runs/minute, 300/day; code size ≤ 64 KB; output ≤ 1 MB; queue length cap |
| Logging | Job ID, user ID, problem ID, duration, exit status, resource peaks. Code bodies are not logged, only their hash |

**Off-the-shelf judges** (e.g. Judge0) should be assessed before building our own. [A] Judge0 has had
publicly reported sandbox-escape vulnerabilities in the past. Any third-party judge would still run under
the same host isolation rules and pass the same tests.

## 4. Isolation test plan (must pass before mode B is reachable from the internet)
1. Escape attempts: read `/etc/passwd` on the host, mount, `ptrace`, kernel interfaces, fork bombs,
   memory bombs, disk fill.
2. Network: DNS lookup, outbound TCP/HTTP and access to the cloud metadata endpoint all fail.
3. Secrets: environment variables, files and the metadata service show nothing sensitive.
4. Hidden tests: no path from submitted code to test files except the inputs the harness passes.
5. Limits: CPU, memory, time and output limits each trigger with the expected status.
6. Cleanup: there are no leftover sandboxes or files after 1,000 runs.
7. Repeat the full suite on every runner image or runtime update (in CI).
