import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../components/icons';
import { Card, ErrorBox, Loading, PageHeader, ProgressBar, SectionHeading } from '../components/ui';
import { useLearner } from '../lib/learner';
import { nextLesson, pathProgress } from '../lib/next';
import type { Catalog } from '../lib/types';
import { useCatalog } from '../lib/useCatalog';

const STEPS: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: 'book', title: 'Read one idea', text: 'Short lessons, one idea each, with links to the best free videos and docs when you want more.' },
  { icon: 'terminal', title: 'Practise in the browser', text: 'Python runs right on the page. Write a solution, press Run, and tests tell you what still fails.' },
  { icon: 'check', title: 'Check yourself', text: 'Quizzes and stage checks show what has stuck, and revision brings back what is fading.' },
  { icon: 'build', title: 'Build and prove it', text: 'Guided projects and capstones, rated against a rubric, become evidence of your skills.' },
];

function Stats({ c }: { c: Catalog }) {
  const items: Array<[number, string]> = [
    [c.lessons.length, 'lessons'],
    [c.problems.filter((p) => p.kind === 'solve').length, 'problems to solve'],
    [c.problems.filter((p) => p.kind === 'debug').length, 'debugging challenges'],
    [(c.projects ?? []).length, 'projects and capstones'],
    [c.paths.length, 'career paths'],
  ];
  return (
    <dl className="stats my-10">
      {items.map(([n, label]) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="stat-num">{n}</dd>
        </div>
      ))}
    </dl>
  );
}

function Topics({ c }: { c: Catalog }) {
  return (
    <section className="mt-14" aria-labelledby="topics-heading">
      <SectionHeading id="topics-heading" title="Topics you can study" lede={<>Every topic has lessons, free resources and practice. <span className="highlight">Start anywhere.</span></>} />
      <ul className="flex flex-wrap gap-2">
        {c.tracks.map((t) => (
          <li key={t.id}><Link to={`/topics/${t.id}`} className="chip">{t.title}</Link></li>
        ))}
      </ul>
    </section>
  );
}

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
        <section className="hero">
          <p className="badge"><span className="badge-dot" aria-hidden />Backend + AI · Python · at your own pace</p>
          <h1 className="hero-title mx-auto mt-5 max-w-3xl">Learn backend and AI by building</h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted">
            Read one idea, practise it in Python right in your browser, then prove it with a check.{' '}
            <span className="highlight">Your plan, your pace.</span>
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" className="btn btn-primary" onClick={() => document.getElementById('choose-path')?.scrollIntoView()}>
              Choose a path
            </button>
            <Link to="/search" className="btn btn-ghost"><Icon name="search" size={16} />Search the Lab <kbd aria-hidden>Ctrl K</kbd></Link>
          </div>
        </section>
        <Stats c={c} />

        <SectionHeading id="choose-path" title="Choose your first path" lede={<>Its diagnostic finds what you already know, <span className="highlight">so you start at the right stage.</span></>} />
        <ul className="grid gap-3 md:grid-cols-2">
          {c.paths.map((p) => (
            <li key={p.id}>
              <Card className="h-full">
                <h3 className="text-lg font-semibold">{p.title}</h3>
                <p className="text-muted">{p.summary}</p>
                <Link to={p.diagnostic ? `/paths/${p.id}/diagnostic` : `/paths/${p.id}`} className="btn btn-primary mt-4 text-sm">
                  {p.diagnostic ? 'Start with the diagnostic' : 'Open the path'}
                </Link>
              </Card>
            </li>
          ))}
        </ul>

        <section className="mt-14" aria-labelledby="how-heading">
          <SectionHeading id="how-heading" title="How studying here works" lede={<>Four steps for every idea. <span className="highlight">Proof, not guesswork.</span></>} />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <Card className="h-full">
                  <div className="flex items-center justify-between">
                    <span className="icon-tile"><Icon name={s.icon} /></span>
                    <span className="step-no" aria-hidden>0{i + 1}</span>
                  </div>
                  <h3 className="mt-4 font-semibold">{s.title}</h3>
                  <p className="mt-1 text-sm text-muted">{s.text}</p>
                </Card>
              </li>
            ))}
          </ul>
        </section>
        <Topics c={c} />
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
          <div className="flex items-center gap-3">
            <span className="icon-tile"><Icon name="book" /></span>
            <h2 className="text-lg font-semibold">Next lesson</h2>
          </div>
          {pos ? (
            <>
              <p className="mt-3 text-muted">{path.title} › {pos.stageTitle}</p>
              <p className="mt-2 text-xl font-semibold">{pos.lesson.title}</p>
              {pos.lesson.est_min && <p className="text-sm text-muted">About {pos.lesson.est_min} minutes</p>}
              <Link to={`/lessons/${pos.lesson.id}`} className="btn btn-primary mt-4">Continue</Link>
            </>
          ) : (
            <p className="mt-2 text-muted">No lesson is available right now: everything written so far is complete, or the next stages are still planned. <Link to="/paths">See all paths</Link>.</p>
          )}
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <span className="icon-tile"><Icon name="check" /></span>
            <h2 className="text-lg font-semibold">{path.title}</h2>
          </div>
          <p className="mt-3 text-muted">{prog.done} of {prog.total} available lessons complete</p>
          <div className="mt-3"><ProgressBar value={prog.done} total={prog.total} label={`${path.title} progress`} caption="Lessons" /></div>
          <ol className="mt-4 space-y-1 text-sm">
            {path.stages.map((s, i) => (
              <li key={s.id} className={s.planned ? 'text-muted' : ''}>
                <span className="step-no mr-2" aria-hidden>{String(i + 1).padStart(2, '0')}</span>{s.title}{s.planned ? ' (planned)' : ''}
              </li>
            ))}
          </ol>
          <Link to={`/paths/${path.id}`} className="mt-3 inline-block text-sm">Open the path</Link>
        </Card>
      </div>
      <Topics c={c} />
    </>
  );
}
