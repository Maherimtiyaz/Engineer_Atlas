import { Link } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader } from '../components/ui';
import { useLearner } from '../lib/learner';
import { nextLesson, pathProgress } from '../lib/next';
import { useCatalog } from '../lib/useCatalog';

export function Dashboard() {
  const cat = useCatalog();
  const { completed, currentPath, enrolled } = useLearner();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  const path = c.paths.find((p) => p.id === currentPath && enrolled.has(p.id));
  if (!path) {
    return (
      <>
        <PageHeader eyebrow="Dashboard" title="Choose your first path" lede="Pick a career path. Its diagnostic finds what you already know, so you start at the right stage." />
        <ul className="grid gap-3 md:grid-cols-2">
          {c.paths.map((p) => (
            <li key={p.id}>
              <Card>
                <h2 className="text-lg font-semibold">{p.title}</h2>
                <p className="text-muted">{p.summary}</p>
                <Link to={p.diagnostic ? `/paths/${p.id}/diagnostic` : `/paths/${p.id}`} className="mt-3 inline-block rounded-lg bg-accent px-3 py-1 text-sm font-semibold text-on-accent no-underline">
                  {p.diagnostic ? 'Start with the diagnostic' : 'Open the path'}
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      </>
    );
  }
  const pos = nextLesson(c, path.id, completed);
  const prog = pathProgress(c, path.id, completed);

  return (
    <>
      <PageHeader eyebrow="Dashboard" title="What to do next" lede="Your current path, where you are in it, and the next step." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Next lesson</h2>
          {pos ? (
            <>
              <p className="mt-1 text-muted">{path.title} › {pos.stageTitle}</p>
              <p className="mt-2 text-xl font-semibold">{pos.lesson.title}</p>
              {pos.lesson.est_min && <p className="text-sm text-muted">About {pos.lesson.est_min} minutes</p>}
              <Link to={`/lessons/${pos.lesson.id}`} className="mt-4 inline-block rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent no-underline">
                Continue
              </Link>
            </>
          ) : (
            <p className="mt-2 text-muted">No lesson is available right now: everything written so far is complete, or the next stages are still planned. <Link to="/paths">See all paths</Link>.</p>
          )}
        </Card>
        {(
          <Card>
            <h2 className="text-lg font-semibold">{path.title}</h2>
            <p className="mt-1 text-muted">{prog.done} of {prog.total} available lessons complete</p>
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
