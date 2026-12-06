import type { Assessment, Catalog, Lesson, LessonSummary, Playlist, Problem, Project, SearchDoc, Stage } from './types';

const SUPPORTED_SCHEMA = 1;
let catalogPromise: Promise<Catalog> | null = null;
const lessonCache = new Map<string, Promise<Lesson>>();

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

export function loadCatalog(): Promise<Catalog> {
  catalogPromise ??= getJson<Catalog>('data/catalog.json').then((c) => {
    if (c.schema_version !== SUPPORTED_SCHEMA) {
      throw new Error(`Content schema ${c.schema_version} is not supported by this app (expects ${SUPPORTED_SCHEMA}).`);
    }
    return c;
  });
  return catalogPromise;
}

export function loadLesson(id: string): Promise<Lesson> {
  if (!/^[\w.-]+$/.test(id)) return Promise.reject(new Error('Invalid lesson id'));
  if (!lessonCache.has(id)) lessonCache.set(id, getJson<Lesson>(`data/lessons/${id}.json`));
  return lessonCache.get(id)!;
}

export function loadAssessment(id: string): Promise<Assessment> {
  if (!/^[\w.-]+$/.test(id)) return Promise.reject(new Error('Invalid assessment id'));
  return getJson<Assessment>(`data/assessments/${id}.json`);
}

/** The expanded video list of a playlist, or null if it has not been imported yet. */
export async function loadPlaylist(resourceId: string): Promise<Playlist | null> {
  if (!/^[\w.-]+$/.test(resourceId)) throw new Error('Invalid playlist id');
  const res = await fetch(`data/playlists/${resourceId}.json`);
  // Static hosts may answer a missing file with 404 or with the app's index.html (status 200): both mean "not imported".
  if (res.status === 404 || !(res.headers.get('content-type') ?? '').includes('json')) return null;
  if (!res.ok) throw new Error(`Could not load the playlist (HTTP ${res.status})`);
  return (await res.json()) as Playlist;
}

export function loadProblem(id: string): Promise<Problem> {
  if (!/^[\w.-]+$/.test(id)) return Promise.reject(new Error('Invalid problem id'));
  return getJson<Problem>(`data/problems/${id}.json`);
}

export function loadProject(id: string): Promise<Project> {
  if (!/^[\w.-]+$/.test(id)) return Promise.reject(new Error('Invalid project id'));
  return getJson<Project>(`data/projects/${id}.json`);
}

/** Project items of a stage (M8 capstones), in order. */
export function stageProjectIds(stage: Stage): string[] {
  return (stage.items ?? []).filter((i) => i.type === 'project').map((i) => i.ref);
}

export function loadSearchDocs(): Promise<SearchDoc[]> {
  return getJson<SearchDoc[]>('data/search.json');
}

/** Lessons of one stage in order, expanding course and chapter items. Unknown refs are skipped. */
export function stageLessonIds(catalog: Catalog, stage: Stage): string[] {
  const ids: string[] = [];
  for (const item of stage.items ?? []) {
    if (item.type === 'lesson') ids.push(item.ref);
    else if (item.type === 'chapter') {
      const ch = catalog.courses.flatMap((c) => c.chapters).find((x) => x.id === item.ref);
      if (ch) ids.push(...ch.lessons);
    } else if (item.type === 'course') {
      const co = catalog.courses.find((c) => c.id === item.ref);
      if (co) ids.push(...co.chapters.flatMap((ch) => ch.lessons));
    }
  }
  return [...new Set(ids)];
}

/** Lessons of a path in order. A lesson listed more than once appears once, at its first position. */
export function pathLessonIds(catalog: Catalog, pathId: string): string[] {
  const path = catalog.paths.find((p) => p.id === pathId);
  if (!path) return [];
  return [...new Set(path.stages.flatMap((s) => stageLessonIds(catalog, s)))];
}

export function lessonById(catalog: Catalog, id: string): LessonSummary | undefined {
  return catalog.lessons.find((l) => l.id === id);
}
