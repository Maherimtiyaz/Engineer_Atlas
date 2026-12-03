import { lessonById, pathLessonIds, stageLessonIds } from './catalog';
import type { Catalog, LessonSummary } from './types';

export interface Position {
  pathId: string;
  stageTitle: string;
  lesson: LessonSummary;
}

/**
 * The next lesson to study on a path: the first lesson, in path order, that is not complete and whose
 * prerequisites are all complete. "Complete" means done, or skipped because a diagnostic showed the stage is
 * known. Returns null when everything available is complete.
 */
export function nextLesson(catalog: Catalog, pathId: string, done: ReadonlySet<string>): Position | null {
  const path = catalog.paths.find((p) => p.id === pathId);
  if (!path) return null;
  for (const stage of path.stages) {
    for (const id of stageLessonIds(catalog, stage)) {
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
