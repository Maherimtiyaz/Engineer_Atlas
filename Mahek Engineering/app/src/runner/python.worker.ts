/// <reference lib="webworker" />
// Runs the learner's Python with Pyodide, isolated from the page (docs/CODE_EXECUTION_SECURITY.md §2).
//
// Layers of protection:
// 1. This is a dedicated Web Worker: no DOM, no access to the page or its storage objects.
// 2. It is created from an inline blob, so it inherits the page's Content-Security-Policy
//    (connect-src 'self'): it cannot reach other sites even through JavaScript.
// 3. After Pyodide has loaded, network, storage and worker-spawning APIs are made unusable on every object in
//    the global prototype chain, so Python code (via the `js` module) cannot call them, even on our own origin.
// 4. The main thread enforces a time limit by terminating this worker and starting a fresh one.
// Results are self-practice only: code running here could post fake results, which would only fool the learner.

import type { PyodideInterface } from 'pyodide';
import type { RunJob, WorkerOut } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

const post = self.postMessage.bind(self) as (msg: WorkerOut) => void;
const MAX_OUTPUT = 100_000; // characters of stdout/stderr forwarded per job

let pyodide: PyodideInterface | null = null;
let outputUsed = 0;

const DRIVER = `
def _lab_case(fn, args_json, expected_json, helper, mode, compare):
    import json
    args = [convert_in(a, helper) for a in json.loads(args_json)]
    try:
        actual = convert_out(fn(*args), helper)
    except Exception as exc:
        return json.dumps({"passed": False, "error": f"{type(exc).__name__}: {exc}"})
    try:
        out = json.dumps(actual)
    except (TypeError, ValueError):
        out = json.dumps(repr(actual))
    passed = same(actual, json.loads(expected_json), mode) if compare else None
    return json.dumps({"passed": passed, "actual": json.loads(out)})
`;

/** Make network, storage and worker APIs unusable everywhere on the global prototype chain. */
function lockDown(): string[] {
  const names = [
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'importScripts', 'Worker', 'SharedWorker',
    'indexedDB', 'caches', 'BroadcastChannel', 'RTCPeerConnection', 'Request', 'Response', 'navigator',
  ];
  const locked: string[] = [];
  for (const name of names) {
    for (let o: object | null = self; o; o = Object.getPrototypeOf(o)) {
      if (!Object.getOwnPropertyDescriptor(o, name)) continue;
      try {
        Object.defineProperty(o, name, { value: undefined, writable: false, configurable: false });
        if (!locked.includes(name)) locked.push(name);
      } catch { /* non-configurable built-in: shadowed on `self` below */ }
    }
    try {
      Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false });
      if (!locked.includes(name)) locked.push(name);
    } catch { /* already locked */ }
  }
  return locked;
}

function emit(kind: 'stdout' | 'stderr', text: string) {
  if (outputUsed >= MAX_OUTPUT) return;
  const chunk = text.slice(0, MAX_OUTPUT - outputUsed);
  outputUsed += chunk.length;
  post({ type: kind, text: chunk + (outputUsed >= MAX_OUTPUT ? '\n[output truncated]' : '') });
}

async function init(indexURL: string, harness: string) {
  const { loadPyodide } = (await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`)) as typeof import('pyodide');
  pyodide = await loadPyodide({ indexURL, packages: [] });
  pyodide.setStdout({ batched: (s) => emit('stdout', s + '\n') });
  pyodide.setStderr({ batched: (s) => emit('stderr', s + '\n') });
  // Keep the harness and driver in a template namespace; each job gets a fresh copy.
  pyodide.runPython(harness);
  pyodide.runPython(DRIVER);
  const locked = lockDown();
  post({ type: 'ready', locked });
}

function runJob(job: RunJob) {
  if (!pyodide) throw new Error('Python is not ready');
  outputUsed = 0;
  const started = performance.now();
  const ns = pyodide.globals.get('dict')() as { destroy(): void };
  try {
    // Fresh namespace per job: the harness helpers, then the learner's code.
    pyodide.runPython('from __main__ import *\nfrom __main__ import _lab_case', { globals: ns as never });
    try {
      pyodide.runPython(job.code, { globals: ns as never });
    } catch (err) {
      post({ type: 'result', id: job.id, ms: performance.now() - started, error: pythonError(err), cases: [] });
      return;
    }
    const userFn = (ns as unknown as { get(k: string): unknown }).get(job.function);
    if (typeof userFn !== 'function') {
      post({ type: 'result', id: job.id, ms: performance.now() - started, cases: [],
        error: `NameError: your code must define a function named ${job.function}()` });
      return;
    }
    const driver = pyodide.runPython('_lab_case', { globals: ns as never }) as (...a: unknown[]) => string;
    const cases = job.cases.map((c) => JSON.parse(driver(userFn, JSON.stringify(c.args), JSON.stringify(c.expected),
      job.helpers ?? null, job.compare ?? 'exact', job.mode === 'check')));
    post({ type: 'result', id: job.id, ms: performance.now() - started, cases });
  } finally {
    ns.destroy();
  }
}

function pythonError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  // Show the last lines of the traceback: the part that names the learner's error.
  return text.split('\n').filter(Boolean).slice(-6).join('\n');
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') await init(msg.indexURL, msg.harness);
    else if (msg.type === 'run') runJob(msg.job as RunJob);
  } catch (err) {
    post({ type: 'fatal', error: err instanceof Error ? err.message : String(err) });
  }
};
