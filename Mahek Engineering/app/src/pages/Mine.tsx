import MiniSearch from 'minisearch';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Pill, ResourceRow } from '../components/ui';
import { lessonById, loadSearchDocs } from '../lib/catalog';
import { db, exportAll, importAll, type NoteRow, type QuizAttemptRow } from '../lib/db';
import { SyncCard } from '../components/SyncCard';
import { useLearner } from '../lib/learner';
import { solvedProblemIds } from '../lib/gates';
import { pathProgress } from '../lib/next';
import { isDue } from '../lib/revision';
import { SOURCE_LABEL, collectEvidence, skillLevels, suggestionsFor, weakSkills, type SkillLevel } from '../lib/skills';
import { useRecords } from '../lib/useRecords';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';
import type { SearchDoc } from '../lib/types';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const STATUS_LABEL = { strong: 'Strong', developing: 'Developing', weak: 'Weak', untested: 'No evidence yet' } as const;

function SkillsCard({ levels, completed, solved }: { levels: SkillLevel[]; completed: Set<string>; solved: Set<string> }) {
  const cat = useCatalog();
  if (cat.status !== 'ready') return null;
  const c = cat.value;
  const weak = weakSkills(levels);
  const tested = levels.filter((s) => s.status !== 'untested');
  const count = (st: SkillLevel['status']) => levels.filter((s) => s.status === st).length;
  const sourceTitle = (e: SkillLevel['evidence'][number]) =>
    e.source === 'quiz' ? lessonById(c, e.sourceId)?.title ?? e.sourceId
      : e.source === 'problem' ? c.problems.find((p) => p.id === e.sourceId)?.title ?? e.sourceId
        : e.source === 'project' ? c.projects?.find((p) => p.id === e.sourceId)?.title ?? e.sourceId
        : c.assessments.find((a) => a.id === e.sourceId)?.title ?? e.sourceId;
  return (
    <Card className="mb-4">
      <h2 className="text-lg font-semibold">Skills</h2>
      <p className="text-sm text-muted">
        {count('strong')} strong · {count('developing')} developing · {count('weak')} weak · {count('untested')} with no evidence yet.
        Evidence comes from lesson quizzes, problems, diagnostics, stage checks and completed projects.
        Strong is 80% or more, weak is under 60%.
      </p>
      <h3 className="mt-3 font-semibold">Weak skills</h3>
      {weak.length ? (
        <ul className="mt-1 space-y-2" aria-label="Weak skills">
          {weak.map((s) => {
            const next = suggestionsFor(c, s.skill, completed, solved);
            return (
              <li key={s.skill}>
                <strong>{s.skill}</strong> <span className="text-muted">· {Math.round((s.level ?? 0) * 100)}% from {s.evidence.length} piece{s.evidence.length === 1 ? '' : 's'} of evidence</span>
                {next.length > 0 && (
                  <span className="block text-sm">Next: {next.map((n, i) => (
                    <span key={n.id}>{i > 0 && ' · '}<Link to={n.kind === 'lesson' ? `/lessons/${n.id}` : n.kind === 'project' ? `/projects/${n.id}` : `/practice/${n.id}`}>{n.title}</Link></span>
                  ))}</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="text-muted">{tested.length ? 'None. Every skill with evidence is at 60% or more.' : 'No evidence yet: take a lesson quiz, solve a problem or take a diagnostic.'}</p>}
      {tested.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer">All {tested.length} skills with evidence</summary>
          <table className="mt-2 w-full text-sm">
            <thead><tr className="text-left"><th scope="col">Skill</th><th scope="col">Level</th><th scope="col">Evidence</th></tr></thead>
            <tbody>
              {tested.map((s) => (
                <tr key={s.skill} className="border-t border-line align-top">
                  <th scope="row" className="py-1 pr-2 text-left font-medium">{s.skill}</th>
                  <td className="py-1 pr-2">{Math.round((s.level ?? 0) * 100)}% · {STATUS_LABEL[s.status]}</td>
                  <td className="py-1">{s.evidence.map((e) => `${SOURCE_LABEL[e.source]}: ${sourceTitle(e)} ${Math.round(e.score * 100)}%`).join('; ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </Card>
  );
}

export function ProgressPage() {
  const cat = useCatalog();
  const { done, completed, skipped, refresh } = useLearner();
  const attempts = useAsync<QuizAttemptRow[]>(() => db.quizAttempts.orderBy('createdAt').reverse().toArray(), [done]);
  const subs = useAsync(() => db.submissions.toArray(), [done]);
  const records = useRecords(done);
  const [msg, setMsg] = useState('');
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;

  async function onImport(file: File) {
    try {
      const res = await importAll(db, JSON.parse(await file.text()));
      await refresh();
      setMsg(`Imported ${res.progress} progress records, ${res.notes} notes, ${res.saved} saved resources, ${res.quizAttempts} quiz attempts, ${res.enrollments} path enrolments, ${res.assessmentAttempts} diagnostic and stage-check attempts, ${res.submissions} problem submissions and ${res.projectAttempts} projects. ${res.skippedOlder} older records were kept as they were.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Import failed.');
    }
  }

  // Conceptual and practical skill are tracked separately (Phase 0 brief §9).
  const latestQuiz = new Map<string, number>();
  if (attempts.status === 'ready') for (const a of attempts.value) if (!latestQuiz.has(a.lessonId)) latestQuiz.set(a.lessonId, a.score);
  const quizAvg = latestQuiz.size ? Math.round([...latestQuiz.values()].reduce((x, y) => x + y, 0) / latestQuiz.size) : null;
  const solvedIds = new Set(subs.status === 'ready' ? subs.value.filter((s) => s.result === 'passed').map((s) => s.problemId) : []);
  const solveProblems = c.problems.filter((p) => p.kind === 'solve');
  const patterns = c.tracks.find((t) => t.id === 'dsa')?.topics ?? [];
  const patternsStarted = patterns.filter((pt) => solveProblems.some((p) => p.pattern === pt && solvedIds.has(p.id))).length;

  return (
    <>
      <PageHeader eyebrow="My Progress" title="Where you stand" lede="Everything here is stored in this browser. Export a backup now and then, or sign in to sync between browsers when the Lab runs with its server." />
      <div className="mb-4 grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Conceptual</h2>
          <p className="mt-1 text-3xl font-bold">{quizAvg === null ? '–' : `${quizAvg}%`}</p>
          <p className="text-sm text-muted">Average of your latest score on {latestQuiz.size} lesson quiz{latestQuiz.size === 1 ? '' : 'zes'}.</p>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Practical</h2>
          <p className="mt-1 text-3xl font-bold">{[...solvedIds].filter((id) => solveProblems.some((p) => p.id === id)).length} / {solveProblems.length}</p>
          <p className="text-sm text-muted">Problems solved (debugging challenges not counted), in {patternsStarted} of {patterns.length} patterns. <Link to="/practice">Practice</Link></p>
        </Card>
      </div>
      {records.status === 'ready' && (() => {
        const r = records.value;
        const solved = solvedProblemIds(r.submissions);
        const levels = skillLevels(c, collectEvidence(c, r));
        const now = new Date();
        const due = r.revisions.filter((x) => isDue(x, now)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
        const later = r.revisions.length - due.length;
        return (
          <>
            <SkillsCard levels={levels} completed={completed} solved={solved} />
            <Card className="mb-4">
              <h2 className="text-lg font-semibold">Revision due</h2>
              {due.length ? (
                <ul className="mt-1" aria-label="Revision due">
                  {due.map((x) => (
                    <li key={x.key}>
                      {x.itemType === 'quiz'
                        ? <>Quiz: <Link to={`/lessons/${x.itemId}`}>{lessonById(c, x.itemId)?.title ?? x.itemId}</Link></>
                        : <>Problem: <Link to={`/practice/${x.itemId}`}>{c.problems.find((p) => p.id === x.itemId)?.title ?? x.itemId}</Link></>}
                      <span className="text-sm text-muted"> · due {x.dueAt.slice(0, 10)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted">Nothing due today.</p>}
              {later > 0 && <p className="mt-1 text-sm text-muted">{later} more item{later === 1 ? '' : 's'} later. <Link to="/practice">See the full list</Link></p>}
            </Card>
          </>
        );
      })()}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Paths</h2>
          <ul className="mt-2 space-y-2">
            {c.paths.map((p) => {
              const pr = pathProgress(c, p.id, completed);
              return <li key={p.id}><Link to={`/paths/${p.id}`}>{p.title}</Link> <span className="text-muted">· {pr.done}/{pr.total} ({pr.percent}%)</span></li>;
            })}
          </ul>
          <h2 className="mt-4 text-lg font-semibold">Completed lessons</h2>
          {done.size ? (
            <ul className="mt-2">{[...done].map((id) => <li key={id}><Link to={`/lessons/${id}`}>{lessonById(c, id)?.title ?? id}</Link></li>)}</ul>
          ) : <p className="text-muted">None yet.</p>}
          {skipped.size > 0 && <p className="mt-2 text-sm text-muted">{skipped.size} lesson{skipped.size === 1 ? '' : 's'} skipped as known.</p>}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Recent quiz attempts</h2>
          {attempts.status === 'ready' && attempts.value.length ? (
            <ul className="mt-2">
              {attempts.value.slice(0, 10).map((a) => <li key={a.id}>{lessonById(c, a.lessonId)?.title ?? a.lessonId}: {a.score}% <span className="text-sm text-muted">({a.createdAt.slice(0, 10)})</span></li>)}
            </ul>
          ) : <p className="text-muted">None yet.</p>}
          <h2 className="mt-4 text-lg font-semibold">Backup</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className="rounded-lg border border-line px-3 py-1" onClick={() => void exportAll(db).then((f) => download(`mahek-lab-export-${f.exportedAt.slice(0, 10)}.json`, JSON.stringify(f, null, 1)))}>
              Export my data
            </button>
            <label className="cursor-pointer rounded-lg border border-line px-3 py-1">
              Import a backup
              <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); }} />
            </label>
          </div>
          {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
        </Card>
      </div>
      <SyncCard onSynced={() => void refresh()} />
    </>
  );
}

export function NotesPage() {
  const cat = useCatalog();
  const notes = useAsync<NoteRow[]>(() => db.notes.orderBy('updatedAt').reverse().toArray(), []);
  const [q, setQ] = useState('');
  if (cat.status === 'loading' || notes.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (notes.status === 'error') return <ErrorBox error={notes.error} />;
  const shown = notes.value.filter((n) => !q || `${n.title} ${n.body}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader eyebrow="My Notes" title="Your notes" lede="Notes are written on each lesson page and saved in this browser." />
      <label className="mb-4 block">
        <span className="sr-only">Search notes</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes" className="w-full max-w-md rounded-lg border border-line bg-bg px-3 py-2" />
      </label>
      {shown.length ? (
        <div className="space-y-3">
          {shown.map((n) => (
            <Card key={n.id}>
              <h2 className="font-semibold">{n.lessonId ? <Link to={`/lessons/${n.lessonId}`}>{n.title}</Link> : n.title}</h2>
              <p className="text-sm text-muted">Updated {n.updatedAt.slice(0, 10)}{n.lessonId && lessonById(cat.value, n.lessonId) ? '' : ' · lesson no longer exists'}</p>
              {/* Plain text only: learner text is never rendered as HTML. */}
              <pre className="mt-2 whitespace-pre-wrap font-sans">{n.body}</pre>
            </Card>
          ))}
        </div>
      ) : <p className="text-muted">{q ? 'No notes match.' : 'No notes yet.'}</p>}
    </>
  );
}

export function SavedPage() {
  const cat = useCatalog();
  const { saved } = useLearner();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const rows = cat.value.resources.filter((r) => saved.has(r.id));
  return (
    <>
      <PageHeader eyebrow="Saved Resources" title="Saved for later" />
      {rows.length ? <Card><ul>{rows.map((r) => <ResourceRow key={r.id} resource={r} catalog={cat.value} />)}</ul></Card> : <p className="text-muted">Nothing saved yet. Use the Save button next to any resource.</p>}
    </>
  );
}

export function SearchPage() {
  const docs = useAsync(loadSearchDocs, []);
  const [q, setQ] = useState('');
  const index = useMemo(() => {
    if (docs.status !== 'ready') return null;
    const ms = new MiniSearch<SearchDoc>({ fields: ['title', 'text'], storeFields: ['title', 'kind', 'href'], searchOptions: { boost: { title: 3 }, prefix: true, fuzzy: 0.2 } });
    ms.addAll(docs.value);
    return ms;
  }, [docs]);
  const [results, setResults] = useState<Array<{ id: string; title: string; kind: string; href: string }>>([]);
  useEffect(() => {
    if (!index || q.trim().length < 2) { setResults([]); return; }
    setResults(index.search(q).slice(0, 25).map((r) => ({ id: String(r.id), title: r.title as string, kind: r.kind as string, href: r.href as string })));
  }, [q, index]);

  if (docs.status === 'error') return <ErrorBox error={docs.error} />;
  return (
    <>
      <PageHeader eyebrow="Search" title="Search the Lab" lede="Lessons, topics, paths and resources. Works offline." />
      <label className="block">
        <span className="sr-only">Search</span>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. TaskGroup, subnetting, LangGraph" className="w-full max-w-xl rounded-lg border border-line bg-bg px-3 py-2" />
      </label>
      <ul className="mt-4 space-y-2" aria-live="polite">
        {results.map((r) => (
          <li key={r.id}>
            <Pill>{r.kind}</Pill>{' '}
            {r.href.startsWith('#') ? <Link to={r.href.slice(1)}>{r.title}</Link> : <a href={r.href} target="_blank" rel="noopener noreferrer">{r.title}</a>}
          </li>
        ))}
      </ul>
      {q.trim().length >= 2 && !results.length && <p className="mt-4 text-muted">No results.</p>}
    </>
  );
}

export function NotFound() {
  return <PageHeader title="Page not found" lede={<Link to="/">Back to the Dashboard</Link>} />;
}
