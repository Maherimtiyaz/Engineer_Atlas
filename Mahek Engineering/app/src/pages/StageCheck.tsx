import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Compiled, QuestionField } from '../components/QuestionField';
import { Card, ErrorBox, Loading, PageHeader, Pill } from '../components/ui';
import { loadAssessment } from '../lib/catalog';
import { db } from '../lib/db';
import { gateAttemptRow, gateProblemIds, gateStatus, latestByAssessment, solvedProblemIds, type GateScore } from '../lib/gates';
import { correctSet } from '../lib/quiz';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';
import { useRecords } from '../lib/useRecords';

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** A stage check (M7): the gate's questions and/or the stage's problems, against the gate's pass rule. */
export function StageCheck() {
  const { id = '', stageId = '' } = useParams();
  const cat = useCatalog();
  const path = cat.status === 'ready' ? cat.value.paths.find((p) => p.id === id) : undefined;
  const stage = path?.stages.find((s) => s.id === stageId);
  const gate = useAsync(() => (stage?.gate ? loadAssessment(stage.gate) : Promise.resolve(null)), [stage?.gate]);
  const [version, setVersion] = useState(0);
  const records = useRecords(version);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [result, setResult] = useState<GateScore | null>(null);

  if (cat.status === 'loading' || gate.status === 'loading' || records.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (gate.status === 'error') return <ErrorBox error={gate.error} />;
  if (records.status === 'error') return <ErrorBox error={records.error} />;
  if (!path || !stage) return <ErrorBox error={new Error('No such stage.')} />;
  const a = gate.value;
  const c = cat.value;
  const rule = c.assessments.find((x) => x.id === stage.gate)?.pass_rule;
  if (!a || !rule) return <ErrorBox error={new Error('This stage has no stage check.')} />;

  const solved = solvedProblemIds(records.value.submissions);
  const status = gateStatus(c, stage, latestByAssessment(records.value.assessmentAttempts), solved)!;
  const problems = gateProblemIds(c, stage).map((pid) => c.problems.find((p) => p.id === pid)!);

  async function submit() {
    if (!a || !rule || !path || !stage) return;
    const row = gateAttemptRow(a, path.id, stage.id, answers, rule, new Date());
    await db.assessmentAttempts.add(row);
    const r = row.stageResults[0];
    setResult({ correct: r.correct, total: r.total, score: r.score, missed: r.missed });
    setVersion((v) => v + 1);
  }

  return (
    <>
      <PageHeader eyebrow={`Stage check · ${path.title}`} title={stage.title} lede={a.intro_html ? <Compiled html={a.intro_html} /> : undefined} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">To pass this stage check</h2>
          <Pill>{status.passed ? 'Passed' : 'Not passed yet'}</Pill>
        </div>
        <ul className="mt-2 list-disc pl-5">
          {status.quiz && (
            <li>
              Score at least {pct(status.quiz.needed)} on the {a.questions.length} questions below.{' '}
              <span className="text-muted">
                {status.quiz.score === null ? 'Not taken yet.' : `Your latest: ${status.quiz.correct} of ${status.quiz.total} (${pct(status.quiz.score)}).`}
              </span>
            </li>
          )}
          {status.problems && (
            <li>
              Solve {status.problems.needed} of this stage's {status.problems.available} problems.{' '}
              <span className="text-muted">Solved so far: {status.problems.solved}.</span>
            </li>
          )}
        </ul>
        <p className="mt-2 text-sm text-muted">The stage is complete when its lessons are complete and this check is passed.</p>
      </Card>

      {status.problems && (
        <Card className="mb-4">
          <h2 className="text-lg font-semibold">Problems for this stage</h2>
          <ul className="mt-2 space-y-1">
            {problems.map((p) => (
              <li key={p.id}>
                <span aria-hidden>{solved.has(p.id) ? '✓ ' : '○ '}</span>
                <Link to={`/practice/${p.id}`}>{p.title}</Link>
                <span className="text-sm text-muted"> · {p.pattern} · {p.difficulty}</span>
                <span className="sr-only"> ({solved.has(p.id) ? 'solved' : 'not solved yet'})</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {status.quiz && (
        <section aria-labelledby="h-questions">
          <h2 id="h-questions" className="mb-2 text-xl font-semibold">Questions</h2>
          {result ? (
            <Card className="mb-4">
              <p role="status" className="text-lg font-semibold">
                {result.score >= status.quiz.needed ? 'Passed' : 'Not yet'}: {result.correct} of {result.total} ({pct(result.score)}).
                {result.score < status.quiz.needed && ` You need ${pct(status.quiz.needed)}.`}
              </p>
              {result.missed.length > 0 && (
                <>
                  <h3 className="mt-3 font-semibold">To review</h3>
                  <ul className="mt-1 space-y-3">
                    {a.questions.filter((q) => result.missed.includes(q.id)).map((q) => (
                      <li key={q.id}>
                        <Compiled html={q.stem_html} />
                        <p className="text-sm">Answer: <Compiled html={correctSet(q).map((i) => q.options_html[i]).join('; ')} /></p>
                        {q.explanation_html && <p className="text-sm text-muted"><Compiled html={q.explanation_html} /></p>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="rounded-lg border border-line px-3 py-1" onClick={() => { setResult(null); setAnswers({}); }}>Take it again</button>
                <Link to={`/paths/${path.id}`} className="rounded-lg border border-line px-3 py-1 no-underline">Back to the path</Link>
              </div>
            </Card>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              {a.questions.map((q) => (
                <QuestionField key={q.id} q={q} chosen={answers[q.id] ?? []} onChange={(next) => setAnswers((prev) => ({ ...prev, [q.id]: next }))} />
              ))}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent">Check my answers</button>
                <span className="text-sm text-muted">{Object.keys(answers).length} of {a.questions.length} answered. Unanswered questions count as wrong.</span>
              </div>
            </form>
          )}
        </section>
      )}
      {!status.quiz && <p><Link to={`/paths/${path.id}`}>Back to the path</Link></p>}
    </>
  );
}
