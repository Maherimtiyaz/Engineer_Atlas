import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, askTutor, type TutorAnswer, type TutorQuestion } from '../lib/api';
import type { Problem } from '../lib/types';
import type { RunOutcome } from '../runner/protocol';
import { useServer } from '../lib/useServer';
import { TutorAnswerView } from './TutorParts';

/** What the learner sees after Run or Check, as text for the tutor. Hidden tests appear only as passed/failed,
 * exactly as on screen: their inputs never leave the page through the tutor. */
export function outcomeSummary(problem: Problem, outcome: RunOutcome, mode: 'run' | 'check'): string {
  if (outcome.status !== 'ok') return `${outcome.status}: ${outcome.error ?? ''}`;
  const tests = mode === 'run' ? problem.visible_tests : problem.check_tests;
  const lines = outcome.cases.map((c, i) => {
    const t = tests[i];
    if (mode === 'check' && !t.visible) return `Hidden test ${i + 1}: ${c.passed ? 'passed' : c.error ? 'error' : 'failed'}`;
    const got = c.error ? `error ${c.error}` : JSON.stringify(c.actual);
    return `${problem.function}(${t.args.map((a) => JSON.stringify(a)).join(', ')}) -> ${got}`
      + (mode === 'check' ? ` (expected ${JSON.stringify(t.expected)}, ${c.passed ? 'passed' : 'failed'})` : '');
  });
  return [`${mode === 'run' ? 'Run examples' : 'Check all tests'}:`, ...lines,
    ...(outcome.stdout ? ['Printed output:', outcome.stdout.slice(0, 1500)] : [])].join('\n').slice(0, 3900);
}

export function ProblemTutor({ problem, code, result }: {
  problem: Problem; code: string; result: { outcome: RunOutcome; mode: 'run' | 'check' } | null;
}) {
  const [server] = useServer();
  const [answers, setAnswers] = useState<TutorAnswer[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const [confirming, setConfirming] = useState(false);

  if (server.status !== 'ready') {
    return server.status === 'none'
      ? <p className="mt-4 text-sm text-muted">The AI tutor is available when the Lab runs with its server.</p>
      : null;
  }
  if (!server.session.signed_in) {
    return <p className="mt-4 text-sm"><Link to="/tutor">Sign in</Link> to ask the AI tutor for hints on this problem.</p>;
  }

  async function send(q: Omit<TutorQuestion, 'problem_id' | 'code' | 'test_results' | 'error'>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const summary = result ? outcomeSummary(problem, result.outcome, result.mode) : undefined;
      const a = await askTutor({ ...q, problem_id: problem.id, code: code.slice(0, 20_000),
        test_results: result?.outcome.status === 'ok' ? summary : undefined,
        error: result && result.outcome.status !== 'ok' ? summary : undefined });
      setAnswers((xs) => [...xs, a]);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const level = Math.max(0, ...answers.map((a) => a.hint_level ?? 0));
  return (
    <section aria-labelledby="tutor-h" className="mt-6">
      <h2 id="tutor-h" className="text-xl font-semibold">Ask the tutor</h2>
      <p className="text-sm text-muted">The tutor sees your code and your latest result. Hints come in three levels; a full solution only when you ask.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => void send({ mode: 'hint', message: 'Give me the next hint.' })}
          className="rounded-lg border border-line px-3 py-2 disabled:opacity-50">
          {level >= 3 ? 'Another level-3 hint' : `Get hint ${level + 1} of 3`}
        </button>
        <button type="button" disabled={busy || !result} onClick={() => void send({ mode: 'chat', message: 'Explain my latest result: what is wrong and where should I look? Do not give the full solution.' })}
          className="rounded-lg border border-line px-3 py-2 disabled:opacity-50">Explain my result</button>
        {!confirming ? (
          <button type="button" disabled={busy} onClick={() => setConfirming(true)} className="rounded-lg border border-line px-3 py-2 disabled:opacity-50">Show a full solution…</button>
        ) : (
          <span className="flex items-center gap-2">
            <span className="text-sm">Seeing the solution is recorded. Sure?</span>
            <button type="button" onClick={() => void send({ mode: 'solution', message: 'Show me a full solution.', confirm_solution: true })}
              className="rounded-lg bg-accent px-3 py-2 font-semibold text-on-accent">Yes, show it</button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-line px-3 py-2">Not yet</button>
          </span>
        )}
      </div>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (question.trim()) { void send({ mode: 'chat', message: question.trim() }); setQuestion(''); } }}>
        <label htmlFor="ptutor-q" className="sr-only">Ask the tutor about this problem</label>
        <input id="ptutor-q" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={4000} placeholder="Ask about this problem…"
          className="min-w-64 flex-1 rounded-lg border border-line bg-bg px-3 py-2" />
        <button type="submit" disabled={busy || !question.trim()} className="rounded-lg border border-line px-3 py-2 disabled:opacity-50">Ask</button>
      </form>
      {busy && <p role="status" className="mt-2 text-muted">The tutor is thinking…</p>}
      {error && <p role="alert" className="mt-2">{error}</p>}
      <div className="mt-3 space-y-3">{answers.map((a, i) => <TutorAnswerView key={i} answer={a} />)}</div>
    </section>
  );
}
