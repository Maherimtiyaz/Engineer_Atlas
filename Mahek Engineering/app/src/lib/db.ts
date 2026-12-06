import Dexie, { type Table } from 'dexie';
import { nextRevision, revisionKey, type RevisionState } from './revision';
import type { RubricLevel } from './types';

// Learner data, stored in this browser. From M6 it can also sync to the Lab server (see sync.ts).
// Rows carry updatedAt and version so the same shape can later sync to Postgres (one row = one record
// with a user_id added on the server). See docs/DATABASE_DESIGN.md §4.

// 'skipped_known': the learner chose to skip a lesson in a stage their diagnostic marked Known.
export type LessonStatus = 'in_progress' | 'done' | 'skipped_known';

export interface ProgressRow { lessonId: string; status: LessonStatus; completedAt?: string; updatedAt: string; version: number }
export interface NoteRow { id: string; lessonId?: string; title: string; body: string; createdAt: string; updatedAt: string; version: number }
export interface SavedRow { resourceId: string; createdAt: string }
// answers: one entry per question; a number for single-answer questions (older attempts) or a list of chosen
// option indices (multi-select, and all attempts from M4 on). -1 or [] means unanswered.
export interface QuizAttemptRow { id?: number; lessonId: string; answers: Array<number | number[]>; score: number; createdAt: string }

export type SubmissionResult = 'passed' | 'partly' | 'failed';
export interface SubmissionRow {
  id?: number; problemId: string; code: string; result: SubmissionResult; notes: string; createdAt: string;
  /** 'self' = the learner ran the downloaded tests locally and reported the result (M4). M5 adds 'browser'. */
  source: 'self' | 'browser';
}
export type RevisionRow = RevisionState;
export interface MetaRow { key: string; value: string }
export interface VideoProgressRow { key: string; resourceId: string; position: number; videoId: string; watchedAt: string }
export interface EnrollmentRow { pathId: string; startedAt: string; updatedAt: string }
export interface AssessmentAttemptRow {
  id?: number;
  assessmentId: string;
  pathId: string;
  /** Chosen option indices per question (a single number in attempts saved before M4). */
  answers: Record<string, number | number[]>;
  coding: Record<string, 'solved' | 'partly' | 'not_yet'>;
  stageResults: Array<{ stageId: string; correct: number; total: number; score: number; verdict: string; missed: string[] }>;
  createdAt: string;
}

/**
 * A project attempt (M8): one row per project. `scores` is the learner's self-assessment per rubric criterion.
 * `status` becomes 'complete' only when every milestone is ticked, every criterion is scored and a repository
 * link is given (see projects.ts).
 */
export interface ProjectAttemptRow {
  projectId: string;
  status: 'in_progress' | 'complete';
  repoUrl: string;
  milestones: Record<string, boolean>;
  scores: Record<string, RubricLevel>;
  reflection: string;
  startedAt: string;
  completedAt?: string;
  updatedAt: string;
  version: number;
}

/** Per synced record: the server version and data hash at the last sync (see sync.ts). Not learner data. */
export interface SyncStateRow { id: string; version: number; hash: string }

export class LabDB extends Dexie {
  progress!: Table<ProgressRow, string>;
  notes!: Table<NoteRow, string>;
  saved!: Table<SavedRow, string>;
  quizAttempts!: Table<QuizAttemptRow, number>;
  meta!: Table<MetaRow, string>;
  enrollments!: Table<EnrollmentRow, string>;
  assessmentAttempts!: Table<AssessmentAttemptRow, number>;
  videoProgress!: Table<VideoProgressRow, string>;
  submissions!: Table<SubmissionRow, number>;
  revisions!: Table<RevisionRow, string>;
  syncState!: Table<SyncStateRow, string>;
  projectAttempts!: Table<ProjectAttemptRow, string>;

  constructor(name = 'mahek-lab') {
    super(name);
    this.version(1).stores({
      progress: 'lessonId, status, updatedAt',
      notes: 'id, lessonId, updatedAt',
      saved: 'resourceId, createdAt',
      quizAttempts: '++id, lessonId, createdAt',
      meta: 'key',
    });
    // v2 (M2): path enrolments and diagnostic attempts. Existing v1 data is kept as it is.
    this.version(2).stores({
      enrollments: 'pathId, startedAt',
      assessmentAttempts: '++id, assessmentId, pathId, createdAt',
    });
    // v3 (M3): which videos of a playlist the learner has watched.
    this.version(3).stores({ videoProgress: 'key, resourceId, watchedAt' });
    // v4 (M4): problem submissions and the spaced-revision list.
    this.version(4).stores({
      submissions: '++id, problemId, createdAt',
      revisions: 'key, itemType, dueAt',
    });
    // v5 (M6): bookkeeping for sync with the Lab server.
    this.version(5).stores({ syncState: 'id' });
    // v6 (M8): project attempts (repository link, milestones, self-assessment).
    this.version(6).stores({ projectAttempts: 'projectId, status, updatedAt' });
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

export async function skippedLessonIds(d: LabDB): Promise<Set<string>> {
  const rows = await d.progress.where('status').equals('skipped_known').toArray();
  return new Set(rows.map((r) => r.lessonId));
}

export const videoKey = (resourceId: string, position: number) => `${resourceId}#${position}`;

export async function toggleVideoWatched(d: LabDB, resourceId: string, position: number, videoId: string): Promise<boolean> {
  const key = videoKey(resourceId, position);
  if (await d.videoProgress.get(key)) {
    await d.videoProgress.delete(key);
    return false;
  }
  await d.videoProgress.put({ key, resourceId, position, videoId, watchedAt: now() });
  return true;
}

/** Update the revision list after an attempt (see revision.ts for the 3/7/21-day rule). */
export async function applyRevision(d: LabDB, itemType: RevisionRow['itemType'], itemId: string, success: boolean,
  now = new Date()): Promise<RevisionRow | null> {
  const key = revisionKey(itemType, itemId);
  const next = nextRevision(await d.revisions.get(key), itemType, itemId, success, now);
  if (next) await d.revisions.put(next);
  else await d.revisions.delete(key);
  return next;
}

export async function recordSubmission(d: LabDB, sub: Omit<SubmissionRow, 'id' | 'createdAt'>, now = new Date()): Promise<void> {
  await d.submissions.add({ ...sub, createdAt: now.toISOString() });
  await applyRevision(d, 'problem', sub.problemId, sub.result === 'passed', now);
}

/** A lesson quiz under 80% goes on the revision list. */
export const QUIZ_PASS = 80;

export async function recordQuizAttempt(d: LabDB, lessonId: string, answers: Array<number | number[]>, score: number,
  now = new Date()): Promise<void> {
  await d.quizAttempts.add({ lessonId, answers, score, createdAt: now.toISOString() });
  await applyRevision(d, 'quiz', lessonId, score >= QUIZ_PASS, now);
}

/** Enrol in a path (idempotent) and make it the current path. */
export async function enroll(d: LabDB, pathId: string): Promise<void> {
  const existing = await d.enrollments.get(pathId);
  await d.transaction('rw', [d.enrollments, d.meta], async () => {
    if (!existing) await d.enrollments.put({ pathId, startedAt: now(), updatedAt: now() });
    await d.meta.put({ key: 'currentPath', value: pathId });
  });
}

/**
 * The latest attempt recorded for a path. Pass `assessmentId` to count only that assessment: from M7 a path also
 * has stage-check attempts, which must not replace the diagnostic's stage verdicts.
 */
export async function latestAttempt(d: LabDB, pathId: string, assessmentId?: string): Promise<AssessmentAttemptRow | undefined> {
  const rows = await d.assessmentAttempts.where('pathId').equals(pathId).sortBy('createdAt');
  return (assessmentId ? rows.filter((r) => r.assessmentId === assessmentId) : rows).at(-1);
}

/**
 * Mark every not-yet-done lesson in the given stages as skipped_known. Lessons already done stay done.
 * Returns the number of lessons changed. The learner can undo any skip from the lesson page.
 */
export async function skipLessons(d: LabDB, lessonIds: string[]): Promise<number> {
  let changed = 0;
  for (const id of lessonIds) {
    const cur = await d.progress.get(id);
    if (cur?.status === 'done' || cur?.status === 'skipped_known') continue;
    await setLessonStatus(d, id, 'skipped_known');
    changed++;
  }
  return changed;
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
export const EXPORT_SCHEMA = 5; // v1–v4 files (M1–M7) are still accepted; v5 adds project attempts (M8)

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  data: {
    progress: ProgressRow[]; notes: NoteRow[]; saved: SavedRow[]; quizAttempts: QuizAttemptRow[]; meta: MetaRow[];
    enrollments?: EnrollmentRow[]; assessmentAttempts?: AssessmentAttemptRow[]; videoProgress?: VideoProgressRow[];
    submissions?: SubmissionRow[]; revisions?: RevisionRow[]; projectAttempts?: ProjectAttemptRow[];
  };
}

export async function exportAll(d: LabDB): Promise<ExportFile> {
  const [progress, notes, saved, quizAttempts, meta, enrollments, assessmentAttempts, videoProgress, submissions, revisions,
    projectAttempts] = await Promise.all([
    d.progress.toArray(), d.notes.toArray(), d.saved.toArray(), d.quizAttempts.toArray(), d.meta.toArray(),
    d.enrollments.toArray(), d.assessmentAttempts.toArray(), d.videoProgress.toArray(), d.submissions.toArray(),
    d.revisions.toArray(), d.projectAttempts.toArray(),
  ]);
  return {
    format: EXPORT_FORMAT, schemaVersion: EXPORT_SCHEMA, exportedAt: now(),
    data: { progress, notes, saved, quizAttempts, meta, enrollments, assessmentAttempts, videoProgress, submissions, revisions, projectAttempts },
  };
}

export interface ImportResult {
  progress: number; notes: number; saved: number; quizAttempts: number; enrollments: number; assessmentAttempts: number;
  videos: number; submissions: number; revisions: number; projectAttempts: number; skippedOlder: number;
}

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
  const { progress = [], notes = [], saved = [], quizAttempts = [], meta = [], enrollments = [], assessmentAttempts = [],
    videoProgress = [], submissions = [], revisions = [], projectAttempts = [] } = file.data;
  const result: ImportResult = {
    progress: 0, notes: 0, saved: 0, quizAttempts: 0, enrollments: 0, assessmentAttempts: 0, videos: 0, submissions: 0,
    revisions: 0, projectAttempts: 0, skippedOlder: 0,
  };

  await d.transaction('rw', [d.progress, d.notes, d.saved, d.quizAttempts, d.meta, d.enrollments, d.assessmentAttempts,
    d.videoProgress, d.submissions, d.revisions, d.projectAttempts], async () => {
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
    for (const row of enrollments) {
      const cur = await d.enrollments.get(row.pathId);
      if (cur && cur.updatedAt >= row.updatedAt) continue;
      await d.enrollments.put(row); result.enrollments++;
    }
    const seenAttempts = new Set((await d.assessmentAttempts.toArray()).map((a) => `${a.assessmentId}|${a.createdAt}`));
    for (const row of assessmentAttempts) {
      if (seenAttempts.has(`${row.assessmentId}|${row.createdAt}`)) continue;
      const rest = { ...row };
      delete rest.id;
      await d.assessmentAttempts.add(rest); result.assessmentAttempts++;
    }
    for (const row of videoProgress) {
      if (!(await d.videoProgress.get(row.key))) { await d.videoProgress.put(row); result.videos++; }
    }
    const seenSubs = new Set((await d.submissions.toArray()).map((s) => `${s.problemId}|${s.createdAt}`));
    for (const row of submissions) {
      if (seenSubs.has(`${row.problemId}|${row.createdAt}`)) continue;
      const rest = { ...row };
      delete rest.id;
      await d.submissions.add(rest); result.submissions++;
    }
    for (const row of revisions) {
      const cur = await d.revisions.get(row.key);
      if (cur && cur.updatedAt >= row.updatedAt) continue;
      await d.revisions.put(row); result.revisions++;
    }
    for (const row of projectAttempts) {
      const cur = await d.projectAttempts.get(row.projectId);
      if (cur && cur.updatedAt >= row.updatedAt) { result.skippedOlder++; continue; }
      await d.projectAttempts.put(row); result.projectAttempts++;
    }
  });
  return result;
}
