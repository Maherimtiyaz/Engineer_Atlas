// Messages between the page and the Python worker.

export interface RunCase { args: unknown[]; expected: unknown; visible: boolean }

export interface RunJob {
  id: number;
  /** run = call the function on the visible examples and show outputs; check = grade every case. */
  mode: 'run' | 'check';
  code: string;
  function: string;
  helpers?: 'linked_list' | 'binary_tree';
  compare?: 'exact' | 'unordered' | 'unordered_nested' | 'float';
  cases: RunCase[];
}

export interface CaseResult { passed: boolean | null; actual?: unknown; error?: string }

export type WorkerOut =
  | { type: 'ready'; locked: string[] }
  | { type: 'stdout' | 'stderr'; text: string }
  | { type: 'result'; id: number; ms: number; cases: CaseResult[]; error?: string }
  | { type: 'fatal'; error: string };

export interface RunOutcome {
  status: 'ok' | 'error' | 'timeout' | 'crashed';
  cases: CaseResult[];
  error?: string;
  stdout: string;
  ms: number;
}
