import Dexie, { type Table } from 'dexie';

// Learner data, stored only in this browser until sync arrives (M6).
// Rows carry updatedAt and version so the same shape can later sync to Postgres (one row = one record
// with a user_id added on the server). See docs/DATABASE_DESIGN.md §4.

export type LessonStatus = 'in_progress' | 'done';

export interface ProgressRow { lessonId: string; status: LessonStatus; completedAt?: string; updatedAt: string; version: number }
export interface NoteRow { id: string; lessonId?: string; title: string; body: string; createdAt: string; updatedAt: string; version: number }
export interface SavedRow { resourceId: string; createdAt: string }
export interface QuizAttemptRow { id?: number; lessonId: string; answers: number[]; score: number; createdAt: string }
export interface MetaRow { key: string; value: string }

export class LabDB extends Dexie {
  progress!: Table<ProgressRow, string>;
  notes!: Table<NoteRow, string>;
  saved!: Table<SavedRow, string>;
  quizAttempts!: Table<QuizAttemptRow, number>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'mahek-lab') {
    super(name);
    this.version(1).stores({
      progress: 'lessonId, status, updatedAt',
      notes: 'id, lessonId, updatedAt',
      saved: 'resourceId, createdAt',
      quizAttempts: '++id, lessonId, createdAt',
      meta: 'key',
    });
  }
}

export const db = new LabDB();

const now = () => new Date().toISOString();

export async function setLessonStatus(d: LabDB, lessonId: string, status: LessonStatus): Promise<void> {
  const prev = await d.progress.get(lessonId);
  await d.progress.put({
    lessonId,
    status,
    completedAt: status === 'done' ? now() : undefined,
    updatedAt: now(),
    version: (prev?.version ?? 0) + 1,
  });
}

export async function doneLessonIds(d: LabDB): Promise<Set<string>> {
  const rows = await d.progress.where('status').equals('done').toArray();
  return new Set(rows.map((r) => r.lessonId));
}

/** The note attached to a lesson (one per lesson); created on first save. */
export async function saveLessonNote(d: LabDB, lessonId: string, title: string, body: string): Promise<NoteRow> {
  const existing = await d.notes.where('lessonId').equals(lessonId).first();
  const row: NoteRow = existing
    ? { ...existing, title, body, updatedAt: now(), version: existing.version + 1 }
    : { id: crypto.randomUUID(), lessonId, title, body, createdAt: now(), updatedAt: now(), version: 1 };
  await d.notes.put(row);
  return row;
}

export async function toggleSaved(d: LabDB, resourceId: string): Promise<boolean> {
  if (await d.saved.get(resourceId)) {
    await d.saved.delete(resourceId);
    return false;
  }
  await d.saved.put({ resourceId, createdAt: now() });
  return true;
}

// ---- Export / import ---------------------------------------------------------------------------

export const EXPORT_FORMAT = 'mahek-lab-export';
export const EXPORT_SCHEMA = 1;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  data: { progress: ProgressRow[]; notes: NoteRow[]; saved: SavedRow[]; quizAttempts: QuizAttemptRow[]; meta: MetaRow[] };
}

export async function exportAll(d: LabDB): Promise<ExportFile> {
  const [progress, notes, saved, quizAttempts, meta] = await Promise.all([
    d.progress.toArray(), d.notes.toArray(), d.saved.toArray(), d.quizAttempts.toArray(), d.meta.toArray(),
  ]);
  return { format: EXPORT_FORMAT, schemaVersion: EXPORT_SCHEMA, exportedAt: now(), data: { progress, notes, saved, quizAttempts, meta } };
}

export interface ImportResult { progress: number; notes: number; saved: number; quizAttempts: number; skippedOlder: number }

/**
 * Merge an export into this browser. For records with an id, the newer updatedAt wins; nothing is
 * deleted. Throws on a file that is not a Lab export.
 */
export async function importAll(d: LabDB, input: unknown): Promise<ImportResult> {
  const file = input as Partial<ExportFile>;
  if (!file || file.format !== EXPORT_FORMAT || typeof file.schemaVersion !== 'number' || !file.data) {
    throw new Error('This file is not a Mahek Lab export.');
  }
  if (file.schemaVersion > EXPORT_SCHEMA) throw new Error('This export comes from a newer version of the app.');
  const { progress = [], notes = [], saved = [], quizAttempts = [], meta = [] } = file.data;
  const result: ImportResult = { progress: 0, notes: 0, saved: 0, quizAttempts: 0, skippedOlder: 0 };

  await d.transaction('rw', [d.progress, d.notes, d.saved, d.quizAttempts, d.meta], async () => {
    for (const row of progress) {
      const cur = await d.progress.get(row.lessonId);
      if (cur && cur.updatedAt >= row.updatedAt) { result.skippedOlder++; continue; }
      await d.progress.put(row); result.progress++;
    }
    for (const row of notes) {
      const cur = await d.notes.get(row.id);
      if (cur && cur.updatedAt >= row.updatedAt) { result.skippedOlder++; continue; }
      await d.notes.put(row); result.notes++;
    }
    for (const row of saved) {
      if (!(await d.saved.get(row.resourceId))) { await d.saved.put(row); result.saved++; }
    }
    const seen = new Set((await d.quizAttempts.toArray()).map((a) => `${a.lessonId}|${a.createdAt}`));
    for (const row of quizAttempts) {
      const key = `${row.lessonId}|${row.createdAt}`;
      if (seen.has(key)) continue;
      const rest = { ...row };
      delete rest.id;
      await d.quizAttempts.add(rest); result.quizAttempts++;
    }
    for (const row of meta) if (!(await d.meta.get(row.key))) await d.meta.put(row);
  });
  return result;
}
