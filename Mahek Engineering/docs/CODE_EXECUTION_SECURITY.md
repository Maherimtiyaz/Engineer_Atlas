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
**Status 2026-12-04: built in M5a.** The table describes what the code does (`app/src/runner/`), and the
Playwright tests in `app/e2e/runner.spec.ts` check it.

| Control | As built |
|---|---|
| Isolation from the page | Code runs in a dedicated **Web Worker**: no DOM and no access to the page's objects. Messages are plain data (`protocol.ts`) |
| Timeout | The main thread terminates the worker 5 s after a job starts and creates a fresh one on the next run. Test: `while True: pass` shows "Time limit exceeded" in under 7 s, and the next Check passes |
| Output | stdout/stderr forwarded per job is capped at 100,000 characters, then truncated with a note. The browser caps WebAssembly memory |
| Network, layer 1 (CSP) | GitHub Pages cannot send headers, so the policy is a `<meta>` CSP added at build time: `connect-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self' blob:`. A worker loaded from a separate file would **not** inherit a meta CSP, so the worker is bundled inline and started from a `blob:` URL, which does inherit the page's policy |
| Network, layer 2 (lockdown) | After Pyodide loads, the worker replaces `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `WebTransport`, `importScripts`, `Worker`, `SharedWorker`, `indexedDB`, `caches`, `BroadcastChannel`, `RTCPeerConnection`, `Request`, `Response` and `navigator` with non-configurable `undefined` on the worker's global object and every prototype in its chain. Python reaching them through `import js` gets nothing, even for same-origin requests. Test: 8 attempts from Python (cross-site and same-origin `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB`, a nested `Worker`, and `fetch` through `js.eval`) are all blocked, and the browser records no request to another host |
| What was not done | The plan proposed stripping `import js` from learner code. Source filtering is easy to bypass, so the lockdown above replaces it. *Limitation:* this is defence in depth, not a security boundary; acceptable because the only person affected is the learner |
| Packages | Standard library only (`packages: []`). Pyodide 314.0.8 is pinned in `package.json` and copied from `node_modules` into the build by `scripts/copy-pyodide.mjs`; it never loads from a CDN, and the CSP would block one |
| Hidden tests | **Not secret in mode A**: they ship to the browser (`check_tests`). Fine for self-practice. Reference solutions are never shipped. Assessments that must be tamper-proof wait for mode B |
| Result integrity | Code in the worker could post a fake "passed" result. That only fools the learner, so browser results are labelled "checked in the browser" and are self-practice evidence, not grades |
| Supply chain | Pyodide and Monaco 0.57.0 are pinned exact versions served from our own build. Subresource Integrity is **not** added: the files come from our own origin with the same trust as the app's code |
| Loading | Pyodide and Monaco load only on a problem page (separate chunks). Test: no `/pyodide/` request on Practice or a lesson; first run under 4 s locally (Pyodide ready in about 2.6 s) |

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
