import { lessonById, pathLessonIds } from './catalog';
import type { Catalog, LessonSummary } from './types';

export interface Position {
  pathId: string;
  stageTitle: string;
  lesson: LessonSummary;
}

/**
 * The next lesson to study on a path: the first lesson, in path order, that is not done and whose
 * prerequisites are all done. Returns null when everything available is finished.
 */
export function nextLesson(catalog: Catalog, pathId: string, done: ReadonlySet<string>): Position | null {
  const path = catalog.paths.find((p) => p.id === pathId);
  if (!path) return null;
  for (const stage of path.stages) {
    const tmp: Catalog = { ...catalog, paths: [{ ...path, stages: [stage] }] };
    for (const id of pathLessonIds(tmp, pathId)) {
      if (done.has(id)) continue;
      const lesson = lessonById(catalog, id);
      if (!lesson) continue;
      if (lesson.prerequisites.every((p) => done.has(p))) return { pathId, stageTitle: stage.title, lesson };
    }
  }
  return null;
}

export interface PathProgress { done: number; total: number; percent: number }

/** Progress is computed from lesson completion, never stored (see docs/DATABASE_DESIGN.md §4). */
export function pathProgress(catalog: Catalog, pathId: string, done: ReadonlySet<string>): PathProgress {
  const ids = pathLessonIds(catalog, pathId);
  const n = ids.filter((id) => done.has(id)).length;
  return { done: n, total: ids.length, percent: ids.length ? Math.round((100 * n) / ids.length) : 0 };
}
