import { ProblemTutor } from '../components/ProblemTutor';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Pill } from '../components/ui';
import { loadProblem } from '../lib/catalog';
import { db, recordSubmission, type RevisionRow, type SubmissionResult, type SubmissionRow } from '../lib/db';
import { isDue } from '../lib/revision';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';
import type { Catalog, Problem, ProblemSummary } from '../lib/types';
import type { RunOutcome } from '../runner/protocol';
import { PythonRunner, TIME_LIMIT_MS, type RunnerState } from '../runner/runner';

// Monaco is large: load it only when a problem page opens.
const CodeEditor = lazy(() => import('../components/CodeEditor').then((m) => ({ default: m.CodeEditor })));

/** HTML compiled at build time from our own Markdown with raw HTML disabled. Never learner text. */
function Compiled({ html, as: Tag = 'span' }: { html: string; as?: 'span' | 'div' }) {
  return <Tag dangerouslySetInnerHTML={{ __html: html }} />;
}

interface PracticeState { solved: Set<string>; attempted: Set<string>; revisions: RevisionRow[] }

/** Problems with a passing submission, problems attempted at all, and the revision list. */
function usePracticeState(): [PracticeState | null, () => void] {
  const [state, setState] = useState<PracticeState | null>(null);
  const load = useCallback(() => {
    void Promise.all([db.submissions.toArray(), db.revisions.toArray()]).then(([subs, revisions]) => {
      setState({
        solved: new Set(subs.filter((s) => s.result === 'passed').map((s) => s.problemId)),
        attempted: new Set(subs.map((s) => s.problemId)),
        revisions,
      });
    });
  }, []);
  useEffect(load, [load]);
  return [state, load];
}

function mark(id: string, s: PracticeState) {
  if (s.solved.has(id)) return <><span aria-hidden>✓ </span><span className="sr-only">(solved) </span></>;
  if (s.attempted.has(id)) return <><span aria-hidden>◐ </span><span className="sr-only">(attempted) </span></>;
  return <><span aria-hidden>○ </span><span className="sr-only">(not tried) </span></>;
}

function ProblemLink({ p, s }: { p: ProblemSummary; s: PracticeState }) {
  return (
    <li>
      {mark(p.id, s)}<Link to={`/practice/${p.id}`}>{p.title}</Link>
      <span className="text-sm text-muted"> · {p.difficulty}</span>
    </li>
  );
}

function titleOf(c: Catalog, r: RevisionRow): { title: string; href: string } {
  if (r.itemType === 'problem') {
    return { title: c.problems.find((p) => p.id === r.itemId)?.title ?? r.itemId, href: `/practice/${r.itemId}` };
  }
  return { title: `Quiz: ${c.lessons.find((l) => l.id === r.itemId)?.title ?? r.itemId}`, href: `/lessons/${r.itemId}` };
}

export function PracticeHub() {
  const cat = useCatalog();
  const [state] = usePracticeState();
  if (cat.status === 'loading' || !state) return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  const patterns = c.tracks.find((t) => t.id === 'dsa')?.topics ?? [];
  const solve = c.problems.filter((p) => p.kind === 'solve');
  const debug = c.problems.filter((p) => p.kind === 'debug');
  const now = new Date();
  const due = state.revisions.filter((r) => isDue(r, now)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const later = state.revisions.filter((r) => !isDue(r, now)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  return (
    <>
      <PageHeader eyebrow="Practice" title="Problems, sheets and revision"
        lede={`${solve.length} Python problems across ${patterns.length} patterns, ${debug.length} debugging challenges, and a revision list that brings back what you missed.`} />
      <div className="mb-4 grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Revision due</h2>
          {due.length ? (
            <ul className="mt-2 space-y-1">
              {due.map((r) => { const t = titleOf(c, r); return <li key={r.key}><Link to={t.href}>{t.title}</Link></li>; })}
            </ul>
          ) : <p className="mt-1 text-muted">Nothing due today.</p>}
          {later.length > 0 && (
            <p className="mt-2 text-sm text-muted">
              Coming up: {later.slice(0, 3).map((r) => `${titleOf(c, r).title} (${r.dueAt.slice(0, 10)})`).join(', ')}
              {later.length > 3 ? ` and ${later.length - 3} more` : ''}.
            </p>
          )}
          <p className="mt-2 text-sm text-muted">Anything you miss returns after 3 days, then 7, then 21.</p>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Practice sheets</h2>
          <ul className="mt-2 space-y-1">
            {c.sheets.map((sh) => {
              const n = sh.problems.filter((id) => state.solved.has(id)).length;
              return (
                <li key={sh.id}>
                  <Link to={`/practice/sheets/${sh.id}`}>{sh.title}</Link>
                  <span className="text-sm text-muted"> · {n} of {sh.problems.length} solved</span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      <h2 className="mb-2 text-xl font-semibold">By pattern</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {patterns.map((pat) => {
          const order = { easy: 0, medium: 1, hard: 2 };
          const ps = solve.filter((p) => p.pattern === pat).sort((a, b) => order[a.difficulty] - order[b.difficulty]);
          return (
            <Card key={pat}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">{pat}</h3>
                <span className="text-sm text-muted">{ps.filter((p) => state.solved.has(p.id)).length}/{ps.length}</span>
              </div>
              <ul className="mt-1 space-y-1">{ps.map((p) => <ProblemLink key={p.id} p={p} s={state} />)}</ul>
            </Card>
          );
        })}
      </div>
      <h2 className="mb-2 mt-6 text-xl font-semibold">Debugging challenges</h2>
      <Card><ul className="space-y-1">{debug.map((p) => <ProblemLink key={p.id} p={p} s={state} />)}</ul></Card>
    </>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/x-python' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const call = (p: Problem, args: unknown[]) => `${p.function}(${args.map((a) => JSON.stringify(a)).join(', ')})`;

const RESULT_LABEL: Record<SubmissionResult, string> = { passed: 'All tests passed', partly: 'Some tests passed', failed: 'No tests passed' };

const RUNNER_LABEL: Record<RunnerState, string> = {
  idle: 'Python starts when you press Run.', loading: 'Loading Python in your browser…', ready: 'Python is ready.',
  running: 'Running…', failed: 'Python could not start in this browser. Use the test file below instead.',
};

function OutcomeView({ problem, outcome, mode }: { problem: Problem; outcome: RunOutcome; mode: 'run' | 'check' }) {
  if (outcome.status !== 'ok') {
    return <pre role="alert" className="code mt-3 whitespace-pre-wrap">{outcome.error}</pre>;
  }
  const tests = mode === 'run' ? problem.visible_tests : problem.check_tests;
  const passed = outcome.cases.filter((c) => c.passed).length;
  return (
    <div className="mt-3">
      {mode === 'check' && (
        <p role="status" className="font-semibold">
          {passed === tests.length ? `All ${tests.length} tests passed.` : `${passed} of ${tests.length} tests passed.`}
          <span className="font-normal text-muted"> ({Math.round(outcome.ms)} ms)</span>
        </p>
      )}
      <ul className="mt-2 space-y-1 font-mono text-sm">
        {outcome.cases.map((c, i) => {
          const t = tests[i];
          if (mode === 'check' && !t.visible) {
            return <li key={i}>{c.passed ? '✓' : '✗'} Hidden test {i + 1}: {c.passed ? 'passed' : c.error ? 'error' : 'failed'}</li>;
          }
          return (
            <li key={i}>
              {mode === 'check' ? (c.passed ? '✓ ' : '✗ ') : ''}
              {call(problem, t.args)} → {c.error ? <span>{c.error}</span> : JSON.stringify(c.actual)}
              {mode === 'check' && !c.passed && !c.error && <span className="text-muted"> (expected {JSON.stringify(t.expected)})</span>}
            </li>
          );
        })}
      </ul>
      {outcome.stdout && (
        <>
          <p className="mt-2 text-sm font-semibold">Printed output</p>
          <pre className="code mt-1 whitespace-pre-wrap">{outcome.stdout}</pre>
        </>
      )}
    </div>
  );
}

function Workbench({ problem, onChecked }: { problem: Problem; onChecked: () => void }) {
  const runner = useMemo(() => new PythonRunner(), []);
  const [state, setState] = useState<RunnerState>('idle');
  const [code, setCode] = useState(problem.starter);
  const [result, setResult] = useState<{ outcome: RunOutcome; mode: 'run' | 'check' } | null>(null);
  const [saved, setSaved] = useState('');
  const busy = useRef(false);

  useEffect(() => {
    runner.onState = setState;
    // Start loading Python as soon as an exercise page opens, so the first Run is quick.
    runner.start().catch(() => undefined);
    return () => runner.reset();
  }, [runner]);

  async function go(mode: 'run' | 'check') {
    if (busy.current) return;
    busy.current = true;
    setSaved('');
    try {
      const cases = mode === 'run' ? problem.visible_tests : problem.check_tests;
      const outcome = await runner.run({ mode, code, function: problem.function, helpers: problem.helpers,
        compare: problem.compare, cases });
      setResult({ outcome, mode });
      if (mode === 'check') {
        const passed = outcome.status === 'ok' ? outcome.cases.filter((c) => c.passed).length : 0;
        const verdict: SubmissionResult = passed === cases.length ? 'passed' : passed > 0 ? 'partly' : 'failed';
        await recordSubmission(db, { problemId: problem.id, code, result: verdict, notes: '', source: 'browser' });
        const rev = await db.revisions.get(`problem:${problem.id}`);
        setSaved(verdict === 'passed'
          ? rev ? `Saved to your submissions. Next review on ${rev.dueAt.slice(0, 10)}.` : 'Saved to your submissions. Solved!'
          : `Saved to your submissions. This problem is on your revision list for ${rev?.dueAt.slice(0, 10)}.`);
        onChecked();
      }
    } finally {
      busy.current = false;
    }
  }

  const disabled = state === 'loading' || state === 'running' || state === 'failed';
  return (
    <section aria-labelledby="workbench-h">
      <h2 id="workbench-h" className="mt-6 text-xl font-semibold">Write and run</h2>
      <div className="mt-2">
        <Suspense fallback={<p className="text-muted">Loading the editor…</p>}>
          <CodeEditor value={code} onChange={setCode} label={`Python code for ${problem.title}`} onRun={() => void go('run')} />
        </Suspense>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void go('run')} disabled={disabled} className="rounded-lg border border-line px-4 py-2 font-semibold disabled:opacity-50">Run examples</button>
        <button type="button" onClick={() => void go('check')} disabled={disabled} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">Check all tests</button>
        <button type="button" onClick={() => { setCode(problem.starter); setResult(null); }} className="rounded-lg border border-line px-3 py-2 text-sm">Reset to starter code</button>
        <span role="status" className="text-sm text-muted">{RUNNER_LABEL[state]} Time limit {TIME_LIMIT_MS / 1000} s. Ctrl+Enter runs.</span>
      </div>
      {result && <OutcomeView problem={problem} outcome={result.outcome} mode={result.mode} />}
      {saved && <p role="status" className="mt-2">{saved}</p>}
      <ProblemTutor problem={problem} code={code} result={result} />
    </section>
  );
}

function SubmitForm({ problem, onSaved }: { problem: Problem; onSaved: () => void }) {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');

  async function save() {
    if (!result) return;
    await recordSubmission(db, { problemId: problem.id, code, result, notes, source: 'self' });
    const rev = await db.revisions.get(`problem:${problem.id}`);
    setMsg(result === 'passed'
      ? rev ? `Saved. Next review on ${rev.dueAt.slice(0, 10)}.` : 'Saved. Solved.'
      : `Saved. This problem is on your revision list for ${rev?.dueAt.slice(0, 10)}.`);
    setCode(''); setResult(null); setNotes('');
    onSaved();
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
      <label className="block">
        <span className="font-medium">Your solution</span>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={10} spellCheck={false}
          placeholder={problem.starter} className="mt-1 w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm" />
      </label>
      <fieldset>
        <legend className="font-medium">Result of running the tests</legend>
        <div className="mt-1 flex flex-wrap gap-4">
          {(['passed', 'partly', 'failed'] as const).map((r) => (
            <label key={r} className="flex items-center gap-2">
              <input type="radio" name="result" checked={result === r} onChange={() => setResult(r)} /> {RESULT_LABEL[r]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="font-medium">Notes (what you learned, what tripped you up)</span>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2" />
      </label>
      <button type="submit" disabled={!result || !code.trim()} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">
        Save submission
      </button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

export function ProblemPage() {
  const { id = '' } = useParams();
  const problem = useAsync(() => loadProblem(id), [id]);
  const [history, setHistory] = useState<SubmissionRow[]>([]);
  const [hints, setHints] = useState(0);
  const loadHistory = useCallback(() => {
    void db.submissions.where('problemId').equals(id).reverse().sortBy('createdAt').then(setHistory);
  }, [id]);
  useEffect(() => { loadHistory(); setHints(0); }, [loadHistory]);

  if (problem.status === 'loading') return <Loading />;
  if (problem.status === 'error') return <ErrorBox error={problem.error} />;
  const p = problem.value;

  return (
    <article>
      <PageHeader eyebrow={`${p.kind === 'debug' ? 'Debugging challenge' : 'Problem'} · ${p.pattern}`} title={p.title} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        <Pill>{p.difficulty}</Pill><Pill>target: {p.complexity}</Pill>
        {history.some((s) => s.result === 'passed') && <Pill>Solved</Pill>}
      </div>

      <section className="prose max-w-3xl"><Compiled as="div" html={p.statement_html} /></section>
      {p.helpers && (
        <p className="mt-2 text-sm text-muted">
          {p.helpers === 'linked_list'
            ? 'Examples show linked lists as Python lists, e.g. [1, 2, 3]; your function receives and returns ListNode objects.'
            : 'Examples show trees in level order with null for missing children; your function receives and returns TreeNode objects.'}
        </p>
      )}

      <h2 className="mt-6 text-xl font-semibold">Examples</h2>
      <ul className="mt-2 space-y-1 font-mono text-sm">
        {p.visible_tests.map((t, i) => <li key={i}>{call(p, t.args)} → {JSON.stringify(t.expected)}</li>)}
      </ul>
      <p className="mt-1 text-sm text-muted">Plus {p.hidden_test_count} hidden test{p.hidden_test_count === 1 ? '' : 's'}, run by Check.</p>

      <h2 className="mt-6 text-xl font-semibold">Hints</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-6">
        {p.hints_html.slice(0, hints).map((h, i) => <li key={i}><Compiled html={h} /></li>)}
      </ol>
      {hints < p.hints_html.length
        ? <button type="button" onClick={() => setHints(hints + 1)} className="mt-1 rounded-lg border border-line px-3 py-1 text-sm">Show hint {hints + 1} of {p.hints_html.length}</button>
        : <p className="text-sm text-muted">No more hints.</p>}

      <Workbench key={p.id} problem={p} onChecked={loadHistory} />

      <details className="mt-6">
        <summary className="cursor-pointer font-semibold">Prefer your own editor? Run the tests locally</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-6">
          <li>Save your function as <code>solution.py</code>.</li>
          <li>
            <button type="button" onClick={() => download(p.test_file_name, p.test_file)} className="rounded-lg border border-line px-3 py-1 text-sm">
              Download {p.test_file_name}
            </button>{' '}into the same folder.
          </li>
          <li>Run <code>python -m pytest -q {p.test_file_name}</code>, then record the result below.</li>
        </ol>
        <div className="mt-3"><SubmitForm problem={p} onSaved={loadHistory} /></div>
      </details>

      <h2 className="mt-6 text-xl font-semibold">Your submissions</h2>
      {history.length ? (
        <ul className="mt-2 space-y-2">
          {history.map((s) => (
            <li key={s.id}>
              <details>
                <summary>{RESULT_LABEL[s.result]} · {s.createdAt.slice(0, 16).replace('T', ' ')} · {s.source === 'browser' ? 'checked in the browser' : 'self-reported'}{s.notes ? ` · ${s.notes}` : ''}</summary>
                {/* Learner code is shown as text, never rendered as HTML. */}
                <pre className="code mt-1"><code>{s.code}</code></pre>
              </details>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">None yet.</p>}
    </article>
  );
}

export function SheetPage() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  const [state] = usePracticeState();
  if (cat.status === 'loading' || !state) return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const sheet = cat.value.sheets.find((s) => s.id === id);
  if (!sheet) return <ErrorBox error={new Error('No such sheet.')} />;
  const n = sheet.problems.filter((x) => state.solved.has(x)).length;
  return (
    <>
      <PageHeader eyebrow="Practice sheet" title={sheet.title} lede={`${sheet.description ?? ''} ${n} of ${sheet.problems.length} solved.`} />
      <Card>
        <ol className="space-y-1">
          {sheet.problems.map((pid) => {
            const p = cat.value.problems.find((x) => x.id === pid);
            return p ? <ProblemLink key={pid} p={p} s={state} /> : null;
          })}
        </ol>
      </Card>
    </>
  );
}
