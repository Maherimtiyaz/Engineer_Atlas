// Page-side manager for the Python worker: lazy start, one job at a time, hard time limit.
import PythonWorker from './python.worker?worker&inline';
import type { RunJob, RunOutcome, WorkerOut } from './protocol';

export type RunnerState = 'idle' | 'loading' | 'ready' | 'running' | 'failed';

export const TIME_LIMIT_MS = 5000;

export class PythonRunner {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private nextId = 1;
  state: RunnerState = 'idle';
  locked: string[] = [];
  onState?: (s: RunnerState) => void;

  private set(s: RunnerState) { this.state = s; this.onState?.(s); }

  /** Start the worker and load Python (about 12 MB, cached by the browser after the first time). */
  start(): Promise<void> {
    if (this.ready) return this.ready;
    this.set('loading');
    const worker = new PythonWorker();
    this.worker = worker;
    this.ready = (async () => {
      const harness = await (await fetch('data/harness.py')).text();
      const indexURL = new URL('pyodide/', document.baseURI).href;
      await new Promise<void>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<WorkerOut>) => {
          if (e.data.type === 'ready') { this.locked = e.data.locked; resolve(); }
          if (e.data.type === 'fatal') reject(new Error(e.data.error));
        };
        worker.onerror = (e) => reject(new Error(e.message || 'The Python worker failed to start'));
        worker.postMessage({ type: 'init', indexURL, harness });
      });
      this.set('ready');
    })().catch((err) => { this.reset(); this.set('failed'); throw err; });
    return this.ready;
  }

  /** Stop the worker (used for time limits and page exits). The next run starts a fresh one. */
  reset() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }

  async run(job: Omit<RunJob, 'id'>, timeLimitMs = TIME_LIMIT_MS): Promise<RunOutcome> {
    await this.start();
    const worker = this.worker!;
    const id = this.nextId++;
    this.set('running');
    let stdout = '';
    const started = performance.now();
    const outcome = await new Promise<RunOutcome>((resolve) => {
      // The clock starts once Python is loaded, so loading time never counts against the learner.
      const timer = setTimeout(() => {
        this.reset();
        resolve({ status: 'timeout', cases: [], stdout, ms: performance.now() - started,
          error: `Time limit exceeded (${timeLimitMs / 1000} s). Look for an infinite loop or an algorithm that is too slow.` });
      }, timeLimitMs);
      worker.onmessage = (e: MessageEvent<WorkerOut>) => {
        const m = e.data;
        if (m.type === 'stdout' || m.type === 'stderr') stdout += m.text;
        else if (m.type === 'result' && m.id === id) {
          clearTimeout(timer);
          resolve({ status: m.error ? 'error' : 'ok', cases: m.cases, error: m.error, stdout, ms: m.ms });
        } else if (m.type === 'fatal') {
          clearTimeout(timer);
          this.reset();
          resolve({ status: 'crashed', cases: [], stdout, ms: performance.now() - started, error: m.error });
        }
      };
      worker.postMessage({ type: 'run', job: { ...job, id } });
    });
    this.set(this.worker ? 'ready' : 'idle');
    return outcome;
  }
}
