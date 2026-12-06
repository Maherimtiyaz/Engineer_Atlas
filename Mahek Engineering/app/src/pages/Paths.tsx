import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Pill, ProgressBar } from '../components/ui';
import { lessonById, stageLessonIds, stageProjectIds } from '../lib/catalog';
import { db, latestAttempt, skipLessons } from '../lib/db';
import type { Verdict } from '../lib/diagnostic';
import { STAGE_STATE_LABEL, gateStatus, latestByAssessment, solvedProblemIds, stageState, type GateStatus } from '../lib/gates';
import { useLearner } from '../lib/learner';
import { pathProgress } from '../lib/next';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';
import { useRecords } from '../lib/useRecords';
import type { Catalog, Stage } from '../lib/types';

// The 10 paths from the Phase 0 brief (§7). Paths with content are links; the rest are listed as planned.
const PLANNED_PATHS = [
  'Python Backend Engineer', 'AI Engineer with Python', 'Machine Learning Engineer', 'Production AI Engineer',
  'DevOps Foundations', 'Software Engineering Fundamentals', 'DSA and Interview Preparation', 'Low-Level Design',
  'System Design', 'AI Security Engineer',
];

const VERDICT_LABEL: Record<Verdict, string> = { known: 'Known', gap: 'Gap', new: 'New', untested: 'Not tested' };

export function Paths() {
  const cat = useCatalog();
  const { completed, currentPath, enrolled, enrollPath } = useLearner();
  const navigate = useNavigate();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const built = new Map(cat.value.paths.map((p) => [p.title, p]));
  return (
    <>
      <PageHeader eyebrow="Learning Paths" title="Career roadmaps" lede="Each path is a sequence of stages. Start with the diagnostic: it marks the stages you already know so you can skip them." />
      <ul className="grid gap-3 md:grid-cols-2">
        {PLANNED_PATHS.map((title) => {
          const p = built.get(title);
          const prog = p && pathProgress(cat.value, p.id, completed);
          return (
            <li key={title}>
              <Card>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold">{p ? <Link to={`/paths/${p.id}`}>{title}</Link> : title}</h2>
                  {p && currentPath === p.id && <Pill>Current</Pill>}
                </div>
                {p ? (
                  <>
                    <p className="text-muted">{p.summary}</p>
                    <p className="mt-2 text-sm text-muted">{p.stages.length} stages · {prog?.done} of {prog?.total} available lessons complete</p>
                    {prog && <div className="mt-2"><ProgressBar value={prog.done} total={prog.total} label={`${title}: lessons complete`} /></div>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!enrolled.has(p.id) && p.diagnostic && (
                        <button type="button" onClick={() => navigate(`/paths/${p.id}/diagnostic`)} className="rounded-lg bg-accent px-3 py-1 text-sm font-semibold text-on-accent">
                          Start with the diagnostic
                        </button>
                      )}
                      {!enrolled.has(p.id) && (
                        <button type="button" onClick={() => void enrollPath(p.id)} className="rounded-lg border border-line px-3 py-1 text-sm">
                          {p.diagnostic ? 'Start without it' : 'Start this path'}
                        </button>
                      )}
                      {enrolled.has(p.id) && currentPath !== p.id && (
                        <button type="button" onClick={() => void enrollPath(p.id)} className="rounded-lg border border-line px-3 py-1 text-sm">
                          Make this my current path
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted">Planned. Its content is written in later milestones.</p>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function GateLine({ pathId, stage, gate }: { pathId: string; stage: Stage; gate: GateStatus }) {
  const parts: string[] = [];
  if (gate.quiz) parts.push(gate.quiz.score === null ? `questions: not taken (pass mark ${Math.round(gate.quiz.needed * 100)}%)` : `questions: ${Math.round(gate.quiz.score * 100)}% of ${Math.round(gate.quiz.needed * 100)}% needed`);
  if (gate.problems) parts.push(`problems: ${gate.problems.solved} of ${gate.problems.needed} solved`);
  return (
    <p className="mt-3 text-sm">
      <strong>Stage check: {gate.passed ? 'passed' : 'not passed yet'}</strong> <span className="text-muted">({parts.join('; ')})</span>{' '}
      <Link to={`/paths/${pathId}/stages/${stage.id}/check`}>{gate.passed ? 'See the stage check' : gate.quiz && gate.quiz.score === null ? 'Take the stage check' : 'Open the stage check'}</Link>
    </p>
  );
}

function StageBlock({ catalog, pathId, stage, completed, done, verdict, gate, projects }: {
  catalog: Catalog; pathId: string; stage: Stage; completed: Set<string>; done: Set<string>; verdict?: Verdict; gate: GateStatus | null;
  projects: ReadonlyMap<string, 'in_progress' | 'complete'>;
}) {
  const ids = stageLessonIds(catalog, stage);
  const projectIds = stageProjectIds(stage);
  const completedProjects = new Set(projectIds.filter((pid) => projects.get(pid) === 'complete'));
  const state = stageState(catalog, stage, completed, gate, completedProjects);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{stage.title}{stage.capstone ? ' (capstone)' : ''}</h2>
        <div className="flex flex-wrap gap-2">
          {state !== 'planned' && <Pill>{STAGE_STATE_LABEL[state]}</Pill>}
          {verdict && <Pill>Diagnostic: {VERDICT_LABEL[verdict]}</Pill>}
        </div>
      </div>
      {stage.topics && stage.topics.length > 0 && <p className="text-sm text-muted">{stage.topics.join(' · ')}</p>}
      {projectIds.length > 0 && (
        <ul className="mt-2 space-y-1">
          {projectIds.map((pid) => {
            const pr = catalog.projects?.find((x) => x.id === pid);
            const st = projects.get(pid);
            const label = st === 'complete' ? 'complete' : st === 'in_progress' ? 'in progress' : 'not started';
            return (
              <li key={pid}>
                <span aria-hidden>{st === 'complete' ? '✓ ' : '○ '}</span>
                Project: <Link to={`/projects/${pid}`}>{pr?.title ?? pid}</Link>
                <span className="text-sm text-muted"> · {label}</span>
              </li>
            );
          })}
        </ul>
      )}
      {ids.length === 0 && projectIds.length > 0 ? null : ids.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{gate ? 'Lessons for this stage are planned; its problems are ready in Practice.' : 'Lessons for this stage are planned.'}</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {ids.map((id) => {
            const l = lessonById(catalog, id);
            const state = done.has(id) ? 'done' : completed.has(id) ? 'skipped (known)' : 'not done';
            return (
              <li key={id}>
                <span aria-hidden>{done.has(id) ? '✓ ' : completed.has(id) ? '↷ ' : '○ '}</span>
                <Link to={`/lessons/${id}`}>{l?.title ?? id}</Link>
                <span className="sr-only"> ({state})</span>
                {completed.has(id) && !done.has(id) && <span className="text-sm text-muted"> · skipped as known</span>}
              </li>
            );
          })}
        </ol>
      )}
      {gate && <GateLine pathId={pathId} stage={stage} gate={gate} />}
    </Card>
  );
}

export function PathDetail() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const cat = useCatalog();
  const { done, completed, enrolled, enrollPath, refresh } = useLearner();
  const diagnosticId = cat.status === 'ready' ? cat.value.paths.find((p) => p.id === id)?.diagnostic : undefined;
  // Only the diagnostic's attempts decide Known/Gap/New; stage checks are stored in the same table (M7).
  const attempt = useAsync(() => (diagnosticId ? latestAttempt(db, id, diagnosticId) : Promise.resolve(undefined)), [id, diagnosticId, enrolled]);
  const records = useRecords(enrolled);
  const [msg, setMsg] = useState('');
  if (cat.status === 'loading' || attempt.status === 'loading' || records.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (records.status === 'error') return <ErrorBox error={records.error} />;
  const c = cat.value;
  const path = c.paths.find((p) => p.id === id);
  if (!path) return <ErrorBox error={new Error('No such path.')} />;
  const prog = pathProgress(c, path.id, completed);
  const latest = latestByAssessment(records.value.assessmentAttempts);
  const solved = solvedProblemIds(records.value.submissions);
  const gates = new Map(path.stages.map((s) => [s.id, gateStatus(c, s, latest, solved)]));
  const projects = new Map((records.value.projectAttempts ?? []).map((a) => [a.projectId, a.status]));
  const doneProjects = new Set([...projects].filter(([, st]) => st === 'complete').map(([pid]) => pid));
  const stateOf = (s: Stage) => stageState(c, s, completed, gates.get(s.id) ?? null, doneProjects);
  const tracked = path.stages.filter((s) => stateOf(s) !== 'planned');
  const stagesDone = tracked.filter((s) => stateOf(s) === 'complete').length;
  const results = attempt.status === 'ready' ? attempt.value?.stageResults ?? [] : [];
  const verdictOf = (sid: string) => results.find((r) => r.stageId === sid)?.verdict as Verdict | undefined;
  const knownLessons = path.stages.filter((s) => verdictOf(s.id) === 'known').flatMap((s) => stageLessonIds(c, s))
    .filter((lid) => !completed.has(lid));

  async function skipKnown() {
    const n = await skipLessons(db, knownLessons);
    await refresh();
    setMsg(`${n} lesson${n === 1 ? '' : 's'} marked as skipped. You can undo this on any lesson page.`);
  }

  return (
    <>
      <PageHeader eyebrow="Learning Path" title={path.title} lede={`${path.summary ?? ''} ${prog.done} of ${prog.total} available lessons complete; ${stagesDone} of ${tracked.length} available stages complete.`} />
      <div className="mb-6 grid max-w-xl gap-2 text-sm">
        <ProgressBar value={prog.done} total={prog.total} label="Lessons complete" caption="Lessons" />
        <ProgressBar value={stagesDone} total={tracked.length} label="Stages complete" caption="Stages" />
      </div>
      {params.get('diagnostic') === 'done' && results.length > 0 && (
        <Card className="mb-4">
          <h2 className="text-lg font-semibold">Your diagnostic results</h2>
          <ul className="mt-2 space-y-1">
            {results.filter((r) => r.total > 0).map((r) => (
              <li key={r.stageId}>
                {path.stages.find((s) => s.id === r.stageId)?.title}: <strong>{VERDICT_LABEL[r.verdict as Verdict]}</strong>
                <span className="text-sm text-muted"> ({Math.round(r.score * 100)}%)</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">Known means 80% or more; Gap 40–79%; New below 40%.</p>
        </Card>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {!enrolled.has(path.id) && (
          <button type="button" onClick={() => void enrollPath(path.id)} className="rounded-lg border border-line px-3 py-1 text-sm">Start this path</button>
        )}
        {path.diagnostic && (
          <Link to={`/paths/${path.id}/diagnostic`} className="rounded-lg border border-line px-3 py-1 text-sm no-underline">
            {results.length ? 'Retake the diagnostic' : 'Take the diagnostic'}
          </Link>
        )}
        {knownLessons.length > 0 && (
          <button type="button" onClick={() => void skipKnown()} className="rounded-lg bg-accent px-3 py-1 text-sm font-semibold text-on-accent">
            Skip {knownLessons.length} lesson{knownLessons.length === 1 ? '' : 's'} in stages marked Known
          </button>
        )}
      </div>
      {msg && <p role="status" className="mb-4">{msg}</p>}
      <div className="space-y-3">
        {path.stages.map((s) => <StageBlock key={s.id} catalog={c} pathId={path.id} stage={s} completed={completed} done={done} verdict={verdictOf(s.id)} gate={gates.get(s.id) ?? null} projects={projects} />)}
      </div>
    </>
  );
}
