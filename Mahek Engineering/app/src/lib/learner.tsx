import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db, doneLessonIds, setLessonStatus, toggleSaved, type LessonStatus } from './db';

// Shared learner state for the UI: which lessons are done, which resources are saved, current path.
interface LearnerState {
  ready: boolean;
  done: Set<string>;
  saved: Set<string>;
  currentPath: string | null;
  setStatus: (lessonId: string, status: LessonStatus) => Promise<void>;
  toggleSave: (resourceId: string) => Promise<void>;
  chooseCurrentPath: (pathId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<LearnerState | null>(null);

export function LearnerProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [currentPath, setCurrentPath] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [d, s, p] = await Promise.all([
      doneLessonIds(db),
      db.saved.toArray().then((rows) => new Set(rows.map((r) => r.resourceId))),
      db.meta.get('currentPath'),
    ]);
    setDone(d);
    setSaved(s);
    setCurrentPath(p?.value ?? null);
    setReady(true);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo<LearnerState>(() => ({
    ready, done, saved, currentPath, refresh,
    setStatus: async (lessonId, status) => { await setLessonStatus(db, lessonId, status); await refresh(); },
    toggleSave: async (resourceId) => { await toggleSaved(db, resourceId); await refresh(); },
    chooseCurrentPath: async (pathId) => { await db.meta.put({ key: 'currentPath', value: pathId }); await refresh(); },
  }), [ready, done, saved, currentPath, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLearner(): LearnerState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLearner must be used inside LearnerProvider');
  return v;
}
