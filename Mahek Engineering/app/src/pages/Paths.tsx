import { Link, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Pill } from '../components/ui';
import { lessonById, pathLessonIds } from '../lib/catalog';
import { useLearner } from '../lib/learner';
import { pathProgress } from '../lib/next';
import { useCatalog } from '../lib/useCatalog';
import type { Catalog, Stage } from '../lib/types';

// The 10 paths from the Phase 0 brief (§7). Only paths with content appear as links.
const PLANNED_PATHS = [
  'Python Backend Engineer', 'AI Engineer with Python', 'Machine Learning Engineer', 'Production AI Engineer',
  'DevOps Foundations', 'Software Engineering Fundamentals', 'DSA and Interview Preparation', 'Low-Level Design',
  'System Design', 'AI Security Engineer',
];

export function Paths() {
  const cat = useCatalog();
  const { done, currentPath, chooseCurrentPath } = useLearner();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const built = new Map(cat.value.paths.map((p) => [p.title, p]));
  return (
    <>
      <PageHeader eyebrow="Learning Paths" title="Career roadmaps" lede="Each path is a sequence of stages. A lesson shared by several paths is written once and counts in all of them." />
      <ul className="grid gap-3 md:grid-cols-2">
        {PLANNED_PATHS.map((title) => {
          const p = built.get(title);
          const prog = p && pathProgress(cat.value, p.id, done);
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
                    <p className="mt-2 text-sm text-muted">{prog?.done} of {prog?.total} available lessons done</p>
                    {currentPath !== p.id && (
                      <button type="button" onClick={() => void chooseCurrentPath(p.id)} className="mt-3 rounded-lg border border-line px-3 py-1 text-sm">
                        Make this my current path
                      </button>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted">Planned. Content is written from M2 onward.</p>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function StageBlock({ catalog, stage, done }: { catalog: Catalog; stage: Stage; done: Set<string> }) {
  const ids = pathLessonIds({ ...catalog, paths: [{ id: '_', title: '', stages: [stage] }] }, '_');
  return (
    <Card>
      <h2 className="text-lg font-semibold">{stage.title}</h2>
      {stage.planned && !ids.length ? (
        <p className="text-sm text-muted">Planned.</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {ids.map((id) => {
            const l = lessonById(catalog, id);
            return (
              <li key={id}>
                <span aria-hidden>{done.has(id) ? '✓ ' : '○ '}</span>
                <Link to={`/lessons/${id}`}>{l?.title ?? id}</Link>
                <span className="sr-only">{done.has(id) ? ' (done)' : ' (not done)'}</span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

export function PathDetail() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  const { done } = useLearner();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const path = cat.value.paths.find((p) => p.id === id);
  if (!path) return <ErrorBox error={new Error('No such path.')} />;
  const prog = pathProgress(cat.value, path.id, done);
  return (
    <>
      <PageHeader eyebrow="Learning Path" title={path.title} lede={`${path.summary ?? ''} ${prog.done} of ${prog.total} available lessons done.`} />
      <div className="space-y-3">
        {path.stages.map((s) => <StageBlock key={s.id} catalog={cat.value} stage={s} done={done} />)}
      </div>
    </>
  );
}
