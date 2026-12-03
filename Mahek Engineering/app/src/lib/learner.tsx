import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db, doneLessonIds, enroll, setLessonStatus, skippedLessonIds, toggleSaved, type LessonStatus } from './db';

// Shared learner state for the UI.
interface LearnerState {
  ready: boolean;
  /** Lessons marked done. */
  done: Set<string>;
  /** Lessons skipped because their stage was marked Known by a diagnostic. */
  skipped: Set<string>;
  /** done ∪ skipped: what counts as complete for unlocking and "Continue". */
  completed: Set<string>;
  saved: Set<string>;
  enrolled: Set<string>;
  currentPath: string | null;
  setStatus: (lessonId: string, status: LessonStatus) => Promise<void>;
  toggleSave: (resourceId: string) => Promise<void>;
  enrollPath: (pathId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<LearnerState | null>(null);

export function LearnerProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [enrolled, setEnrolled] = useState<Set<string>>(new Set());
  const [currentPath, setCurrentPath] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [d, sk, s, e, p] = await Promise.all([
      doneLessonIds(db),
      skippedLessonIds(db),
      db.saved.toArray().then((rows) => new Set(rows.map((r) => r.resourceId))),
      db.enrollments.toArray().then((rows) => new Set(rows.map((r) => r.pathId))),
      db.meta.get('currentPath'),
    ]);
    setDone(d);
    setSkipped(sk);
    setSaved(s);
    setEnrolled(e);
    setCurrentPath(p?.value ?? null);
    setReady(true);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo<LearnerState>(() => ({
    ready, done, skipped, completed: new Set([...done, ...skipped]), saved, enrolled, currentPath, refresh,
    setStatus: async (lessonId, status) => { await setLessonStatus(db, lessonId, status); await refresh(); },
    toggleSave: async (resourceId) => { await toggleSaved(db, resourceId); await refresh(); },
    enrollPath: async (pathId) => { await enroll(db, pathId); await refresh(); },
  }), [ready, done, skipped, saved, enrolled, currentPath, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLearner(): LearnerState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLearner must be used inside LearnerProvider');
  return v;
}
