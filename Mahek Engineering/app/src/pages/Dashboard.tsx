import { Link } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader } from '../components/ui';
import { useLearner } from '../lib/learner';
import { nextLesson, pathProgress } from '../lib/next';
import { useCatalog } from '../lib/useCatalog';

export function Dashboard() {
  const cat = useCatalog();
  const { done, currentPath } = useLearner();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  const path = c.paths.find((p) => p.id === currentPath) ?? c.paths[0];
  const pos = path ? nextLesson(c, path.id, done) : null;
  const prog = path ? pathProgress(c, path.id, done) : null;

  return (
    <>
      <PageHeader eyebrow="Dashboard" title="What to do next" lede="Your current path, where you are in it, and the next step." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Next lesson</h2>
          {pos ? (
            <>
              <p className="mt-1 text-muted">{path?.title} › {pos.stageTitle}</p>
              <p className="mt-2 text-xl font-semibold">{pos.lesson.title}</p>
              {pos.lesson.est_min && <p className="text-sm text-muted">About {pos.lesson.est_min} minutes</p>}
              <Link to={`/lessons/${pos.lesson.id}`} className="mt-4 inline-block rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent no-underline">
                Continue
              </Link>
            </>
          ) : (
            <p className="mt-2 text-muted">Every lesson available in this path is done. More stages arrive as content is written.</p>
          )}
        </Card>
        {path && prog && (
          <Card>
            <h2 className="text-lg font-semibold">{path.title}</h2>
            <p className="mt-1 text-muted">{prog.done} of {prog.total} available lessons done</p>
            <div className="mt-3 h-3 rounded-full bg-bg" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prog.percent} aria-label={`${path.title} progress`}>
              <div className="h-3 rounded-full bg-good" style={{ width: `${prog.percent}%` }} />
            </div>
            <ol className="mt-4 space-y-1 text-sm">
              {path.stages.map((s) => (
                <li key={s.id} className={s.planned ? 'text-muted' : ''}>{s.title}{s.planned ? ' (planned)' : ''}</li>
              ))}
            </ol>
            <Link to={`/paths/${path.id}`} className="mt-3 inline-block text-sm">Open the path</Link>
          </Card>
        )}
      </div>
    </>
  );
}
