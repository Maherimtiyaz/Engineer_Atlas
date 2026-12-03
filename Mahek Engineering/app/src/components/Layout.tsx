import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { lessonById } from '../lib/catalog';
import { useLearner } from '../lib/learner';
import { nextLesson } from '../lib/next';
import { getMode, setMode, type ReadingMode } from '../lib/prefs';
import { useCatalog } from '../lib/useCatalog';

export const PRIMARY = [
  { to: '/', label: 'Dashboard' },
  { to: '/paths', label: 'Learning Paths' },
  { to: '/topics', label: 'Popular Topics' },
  { to: '/videos', label: 'Video Courses' },
  { to: '/cs', label: 'CS Fundamentals' },
  { to: '/practice', label: 'Practice' },
  { to: '/projects', label: 'Projects' },
  { to: '/progress', label: 'My Progress' },
];

export const UTILITIES = [
  { to: '/notes', label: 'My Notes' },
  { to: '/saved', label: 'Saved' },
  { to: '/search', label: 'Search' },
  { to: '/tutor', label: 'AI Tutor' },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-2.5 py-1.5 text-sm no-underline ${isActive ? 'bg-accent text-on-accent' : 'text-text hover:bg-surface'}`;

/** "You are here" strip: current path, stage and next lesson, with one Continue button. */
function HereStrip() {
  const cat = useCatalog();
  const { done, currentPath, ready } = useLearner();
  if (cat.status !== 'ready' || !ready) return null;
  const pathId = currentPath ?? cat.value.paths[0]?.id;
  const path = cat.value.paths.find((p) => p.id === pathId);
  if (!path) return null;
  const pos = nextLesson(cat.value, path.id, done);
  const course = pos && cat.value.courses.find((c) => c.id === lessonById(cat.value, pos.lesson.id)?.course);
  return (
    <div className="border-b border-line bg-surface" aria-label="Where you are">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
        <p className="text-muted">
          <span className="font-semibold text-text">{path.title}</span>
          {pos ? <> › {pos.stageTitle} › {course?.title} › <span className="text-text">{pos.lesson.title}</span></> : ' › All available lessons done'}
        </p>
        {pos && (
          <Link to={`/lessons/${pos.lesson.id}`} className="rounded-lg bg-accent px-3 py-1 font-semibold text-on-accent no-underline">
            Continue
          </Link>
        )}
      </div>
    </div>
  );
}

export function Layout() {
  const [mode, setModeState] = useState<ReadingMode>(getMode);
  useEffect(() => { setMode(mode); }, [mode]);

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-on-accent">
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="mr-2 text-lg font-bold text-text no-underline">Mahek&apos;s Engineering Lab</Link>
          <nav aria-label="Main" className="flex flex-wrap gap-1">
            {PRIMARY.map((l) => <NavLink key={l.to} to={l.to} end={l.to === '/'} className={linkClass}>{l.label}</NavLink>)}
          </nav>
          <nav aria-label="Utilities" className="ml-auto flex flex-wrap items-center gap-1">
            {UTILITIES.map((l) => <NavLink key={l.to} to={l.to} className={linkClass}>{l.label}</NavLink>)}
            <label className="ml-2 text-sm text-muted">
              <span className="sr-only">Reading mode</span>
              <select
                value={mode}
                onChange={(e) => setModeState(e.target.value as ReadingMode)}
                className="rounded-md border border-line bg-bg px-2 py-1 text-text"
              >
                <option value="light">Light</option>
                <option value="paper">Paper</option>
                <option value="night">Night</option>
              </select>
            </label>
          </nav>
        </div>
      </header>
      <HereStrip />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
