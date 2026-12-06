import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Compiled } from '../components/QuestionField';
import { TutorAnswerView } from '../components/TutorParts';
import { Card, ErrorBox, Loading, PageHeader, Pill, ProgressBar, ResourceRow } from '../components/ui';
import { ApiError, askTutor, type TutorAnswer } from '../lib/api';
import { lessonById, loadProject } from '../lib/catalog';
import { db, type ProjectAttemptRow } from '../lib/db';
import { RUBRIC_LEVELS, missingForCompletion, newAttempt, updateAttempt, validRepoUrl } from '../lib/projects';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';
import { useServer } from '../lib/useServer';
import type { Project, RubricLevel } from '../lib/types';

const STATUS_LABEL = { none: 'Not started', in_progress: 'In progress', complete: 'Complete' } as const;

export function ProjectsPage() {
  const cat = useCatalog();
  const attempts = useAsync(() => db.projectAttempts.toArray(), []);
  if (cat.status === 'loading' || attempts.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (attempts.status === 'error') return <ErrorBox error={attempts.error} />;
  const byId = new Map(attempts.value.map((a) => [a.projectId, a]));
  const projects = cat.value.projects ?? [];
  return (
    <>
      <PageHeader eyebrow="Projects" title="Guided and capstone projects"
        lede="One project per category. You build in your own GitHub repository; here you track milestones, assess yourself against the rubric and link the repository. Completed projects count as skill evidence." />
      <ul className="grid gap-3 md:grid-cols-2">
        {projects.map((p) => {
          const a = byId.get(p.id);
          return (
            <li key={p.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold"><Link to={`/projects/${p.id}`}>{p.title}</Link></h2>
                  <Pill>{STATUS_LABEL[a?.status ?? 'none']}</Pill>
                </div>
                <p className="text-sm text-muted">{p.category}{p.capstone ? ' · capstone' : ''} · {p.level} · about {p.est_hours} hours</p>
                <p className="mt-1">{p.summary}</p>
                <p className="mt-1 text-sm text-muted">Skills: {p.skills.join(', ')}</p>
                {a && (
                  <div className="mt-3">
                    <ProgressBar value={p.milestones.filter((m) => a.milestones[m]).length} total={p.milestones.length} label={`${p.title}: milestones done`} />
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ProjectPage() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  const project = useAsync(() => loadProject(id), [id]);
  const stored = useAsync(() => db.projectAttempts.get(id), [id]);
  const [attempt, setAttempt] = useState<ProjectAttemptRow | null>(null);
  const [repoDraft, setRepoDraft] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (stored.status === 'ready') {
      setAttempt(stored.value ?? null);
      setRepoDraft(stored.value?.repoUrl ?? '');
    }
  }, [stored]);

  if (cat.status === 'loading' || project.status === 'loading' || stored.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (project.status === 'error') return <ErrorBox error={new Error('No such project.')} />;
  const p = project.value;
  const c = cat.value;

  async function save(change: Partial<ProjectAttemptRow>, note = '') {
    const base = attempt ?? newAttempt(p.id, new Date());
    const next = updateAttempt(base, change, new Date());
    setAttempt(next);   // show the change at once; the write follows
    await db.projectAttempts.put(next);
    setMsg(note);
  }

  const missing = attempt ? missingForCompletion(p, attempt) : [];
  const repo = attempt ? validRepoUrl(attempt.repoUrl) : null;
  const ticked = attempt ? p.milestones.filter((m) => attempt.milestones[m.id]).length : 0;

  return (
    <>
      <PageHeader eyebrow={`Project · ${p.category}${p.capstone ? ' · capstone' : ''}`} title={p.title} lede={<Compiled html={p.summary_html} />} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Pill>{STATUS_LABEL[attempt?.status ?? 'none']}</Pill>
        <span className="text-sm text-muted">{p.level} · about {p.est_hours} hours · skills: {p.skills.join(', ')}</span>
      </div>
      {!attempt && (
        <button type="button" onClick={() => void save({}, 'Started. Your progress is saved in this browser.')} className="mb-4 rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent">
          Start this project
        </button>
      )}
      {msg && <p role="status" className="mb-4">{msg}</p>}

      <Card className="mb-4">
        <h2 className="text-lg font-semibold">Brief</h2>
        <div className="prose mt-2 max-w-none"><Compiled html={p.brief_html} /></div>
        {(p.prerequisites?.length ?? 0) > 0 && (
          <p className="mt-3 text-sm">Before you start: {p.prerequisites!.map((lid, i) => (
            <span key={lid}>{i > 0 && ' · '}<Link to={`/lessons/${lid}`}>{lessonById(c, lid)?.title ?? lid}</Link></span>
          ))}</p>
        )}
      </Card>

      <Card className="mb-4">
        <h2 className="text-lg font-semibold">Milestones <span className="text-sm font-normal text-muted">({ticked} of {p.milestones.length} done)</span></h2>
        <div className="mt-2 max-w-md"><ProgressBar value={ticked} total={p.milestones.length} label="Milestones done" /></div>
        <ol className="mt-2 space-y-4">
          {p.milestones.map((m, i) => (
            <li key={m.id}>
              <h3 className="font-semibold">{i + 1}. <Compiled html={m.title_html} /></h3>
              <ul className="ml-5 list-disc">{m.tasks_html.map((t, j) => <li key={j}><Compiled html={t} /></li>)}</ul>
              <p className="mt-1 text-sm"><strong>Done when:</strong> <Compiled html={m.done_when_html} /></p>
              <label className="mt-1 flex items-center gap-2">
                <input type="checkbox" disabled={!attempt} checked={!!attempt?.milestones[m.id]}
                  onChange={(e) => attempt && void save({ milestones: { ...attempt.milestones, [m.id]: e.target.checked } })} />
                Milestone {i + 1} done
              </label>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="mb-4">
        <h2 className="text-lg font-semibold">Rubric and self-assessment</h2>
        <p className="text-sm text-muted">Choose the level that honestly describes your project. "Meets" is the bar; each criterion counts as evidence for its skill once the project is complete.</p>
        {p.rubric.map((r) => (
          <fieldset key={r.id} className="mt-3 rounded-xl border border-line p-3">
            <legend className="px-1 font-semibold">{r.criterion} <span className="font-normal text-muted">· {r.skill}</span></legend>
            <div className="grid gap-2 md:grid-cols-4">
              {RUBRIC_LEVELS.map((lv) => (
                <label key={lv} className={`flex gap-2 rounded-lg border p-2 text-sm ${attempt?.scores[r.id] === lv ? 'border-accent' : 'border-line'}`}>
                  <input type="radio" name={r.id} disabled={!attempt} checked={attempt?.scores[r.id] === lv} className="mt-1"
                    onChange={() => attempt && void save({ scores: { ...attempt.scores, [r.id]: lv as RubricLevel } })} />
                  <span><strong>{lv}</strong><br /><Compiled html={r.levels_html[lv]} /></span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </Card>

      <Card className="mb-4">
        <h2 className="text-lg font-semibold">Your repository and reflection</h2>
        <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          const url = validRepoUrl(repoDraft);
          if (!url) { setMsg('The repository link must be a full https:// address.'); return; }
          void save({ repoUrl: url }, 'Repository link saved.');
        }}>
          <label className="flex min-w-64 flex-1 flex-col">
            <span className="font-medium">Repository link</span>
            <input value={repoDraft} disabled={!attempt} onChange={(e) => setRepoDraft(e.target.value)} placeholder="https://github.com/you/project"
              className="rounded-lg border border-line bg-bg px-3 py-2" />
          </label>
          <button type="submit" disabled={!attempt} className="rounded-lg border border-line px-3 py-2 disabled:opacity-50">Save link</button>
        </form>
        {repo && <p className="mt-2 text-sm">Linked: <a href={repo} target="_blank" rel="noopener noreferrer">{repo}</a></p>}
        <label className="mt-3 flex flex-col">
          <span className="font-medium">Reflection: what you learned, what you would do differently</span>
          <textarea key={attempt?.projectId ?? 'none'} defaultValue={attempt?.reflection ?? ''} disabled={!attempt} rows={4} maxLength={10_000}
            onBlur={(e) => attempt && e.target.value !== attempt.reflection && void save({ reflection: e.target.value }, 'Reflection saved.')}
            className="rounded-lg border border-line bg-bg px-3 py-2" />
        </label>
      </Card>

      {attempt && (
        <Card className="mb-4">
          <h2 className="text-lg font-semibold">Finish</h2>
          {attempt.status === 'complete' ? (
            <>
              <p>Completed on {attempt.completedAt?.slice(0, 10)}. Your self-assessment now counts as skill evidence on <Link to="/progress">My Progress</Link>.</p>
              <button type="button" onClick={() => void save({ status: 'in_progress' }, 'Reopened. It no longer counts as evidence until you complete it again.')} className="mt-2 rounded-lg border border-line px-3 py-2">Reopen the project</button>
            </>
          ) : (
            <>
              {missing.length > 0 && <p>Still needed: {missing.join('; ')}.</p>}
              <button type="button" disabled={missing.length > 0} onClick={() => void save({ status: 'complete' }, 'Project complete.')}
                className="mt-2 rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">Mark the project complete</button>
            </>
          )}
        </Card>
      )}

      <ProjectReview project={p} />

      {(p.resources?.length ?? 0) > 0 && (
        <Card className="mb-4">
          <h2 className="text-lg font-semibold">Resources</h2>
          <ul className="mt-2">
            {p.resources!.map((rid) => c.resources.find((r) => r.id === rid)).filter((r) => r !== undefined)
              .map((r) => <ResourceRow key={r.id} resource={r} catalog={c} />)}
          </ul>
        </Card>
      )}
      {p.stretch_html.length > 0 && (
        <Card className="mb-4">
          <h2 className="text-lg font-semibold">Stretch goals</h2>
          <ul className="ml-5 list-disc">{p.stretch_html.map((s, i) => <li key={i}><Compiled html={s} /></li>)}</ul>
        </Card>
      )}
    </>
  );
}

/** Optional tutor review (M8): the learner pastes their README or design notes; the tutor reviews them against the rubric. */
function ProjectReview({ project }: { project: Project }) {
  const [server] = useServer();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<TutorAnswer | null>(null);
  if (server.status === 'loading') return null;
  return (
    <Card className="mb-4">
      <h2 className="text-lg font-semibold">Optional: ask the tutor for a review</h2>
      {server.status === 'none' ? (
        <p className="text-muted">The AI tutor is available when the Lab runs with its server.</p>
      ) : !server.session.signed_in ? (
        <p><Link to="/tutor">Sign in</Link> to ask the tutor to review your README or design notes against this rubric.</p>
      ) : (
        <form onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !text.trim()) return;
          setBusy(true); setError('');
          try {
            setAnswer(await askTutor({ mode: 'review', project_id: project.id, code: text.slice(0, 20_000),
              message: 'Review my project against its rubric: for each criterion, what is there, what is missing, and the next step. Do not write the project for me.' }));
          } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Something went wrong.');
          } finally {
            setBusy(false);
          }
        }}>
          <label className="flex flex-col">
            <span className="text-sm text-muted">Paste your README, design notes or a short description of what you built (not secrets or keys). The tutor reads only what you paste.</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={20_000} aria-label="Text for the tutor to review"
              className="mt-1 rounded-lg border border-line bg-bg px-3 py-2" />
          </label>
          <button type="submit" disabled={busy || !text.trim()} className="mt-2 rounded-lg border border-line px-3 py-2 disabled:opacity-50">Ask for a review</button>
          {busy && <p role="status" className="mt-2 text-muted">The tutor is reading…</p>}
          {error && <p role="alert" className="mt-2">{error}</p>}
          {answer && <div className="mt-3"><TutorAnswerView answer={answer} /></div>}
        </form>
      )}
    </Card>
  );
}
