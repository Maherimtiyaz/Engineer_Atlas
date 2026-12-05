import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { LabDB, doneLessonIds, enroll, recordQuizAttempt, recordSubmission, toggleVideoWatched, exportAll, importAll, latestAttempt, saveLessonNote, setLessonStatus, skipLessons, skippedLessonIds, toggleSaved } from './db';

let n = 0;
const dbs: LabDB[] = [];
function fresh(): LabDB {
  const d = new LabDB(`test-${n++}`);
  dbs.push(d);
  return d;
}
afterEach(async () => { for (const d of dbs.splice(0)) await d.delete(); });

describe('learner store', () => {
  it('tracks lesson completion and versions', async () => {
    const d = fresh();
    await setLessonStatus(d, 'lesson.a', 'in_progress');
    await setLessonStatus(d, 'lesson.a', 'done');
    expect(await doneLessonIds(d)).toEqual(new Set(['lesson.a']));
    expect((await d.progress.get('lesson.a'))?.version).toBe(2);
  });

  it('keeps one note per lesson and updates it', async () => {
    const d = fresh();
    const first = await saveLessonNote(d, 'lesson.a', 'A', 'one');
    const second = await saveLessonNote(d, 'lesson.a', 'A', 'two');
    expect(second.id).toBe(first.id);
    expect(await d.notes.count()).toBe(1);
    expect((await d.notes.get(first.id))?.body).toBe('two');
  });

  it('round-trips everything through export and import', async () => {
    const src = fresh();
    await setLessonStatus(src, 'lesson.a', 'done');
    await saveLessonNote(src, 'lesson.a', 'A', 'my note');
    await toggleSaved(src, 'r1');
    await src.quizAttempts.add({ lessonId: 'lesson.a', answers: [1, 1], score: 100, createdAt: '2026-12-02T10:00:00.000Z' });
    await src.meta.put({ key: 'currentPath', value: 'path.p' });
    await enroll(src, 'path.p');
    await toggleVideoWatched(src, 'yt-x', 3, 'vid3');
    await recordSubmission(src, { problemId: 'problem.p', code: 'def f(): ...', result: 'failed', notes: '', source: 'self' });
    await src.assessmentAttempts.add({ assessmentId: 'd', pathId: 'path.p', answers: { q1: 0 }, coding: { c1: 'solved' },
      stageResults: [{ stageId: 's', correct: 2, total: 2, score: 1, verdict: 'known', missed: [] }], createdAt: '2026-12-03T09:00:00.000Z' });

    const file = JSON.parse(JSON.stringify(await exportAll(src)));
    const dst = fresh();
    const res = await importAll(dst, file);
    expect(res).toMatchObject({ progress: 1, notes: 1, saved: 1, quizAttempts: 1, enrollments: 1, assessmentAttempts: 1, videos: 1, submissions: 1, revisions: 1 });

    const again = await exportAll(dst);
    expect(again.data.progress).toEqual(file.data.progress);
    expect(again.data.notes).toEqual(file.data.notes);
    expect(again.data.saved).toEqual(file.data.saved);
    const withoutId = (rows: Array<{ id?: number }>) => rows.map((r) => ({ ...r, id: undefined }));
    expect(withoutId(again.data.quizAttempts)).toEqual(withoutId(file.data.quizAttempts));
    expect(again.data.meta).toEqual(file.data.meta);
    expect(again.data.enrollments).toEqual(file.data.enrollments);
    expect(again.data.videoProgress).toEqual(file.data.videoProgress);
    expect(again.data.revisions).toEqual(file.data.revisions);
    expect(withoutId(again.data.submissions ?? [])).toEqual(withoutId(file.data.submissions));
    expect(withoutId(again.data.assessmentAttempts ?? [])).toEqual(withoutId(file.data.assessmentAttempts));
  });

  it('importing twice does not duplicate anything', async () => {
    const src = fresh();
    await setLessonStatus(src, 'lesson.a', 'done');
    await src.quizAttempts.add({ lessonId: 'lesson.a', answers: [0], score: 0, createdAt: '2026-12-02T10:00:00.000Z' });
    const file = await exportAll(src);
    const dst = fresh();
    await importAll(dst, file);
    const second = await importAll(dst, file);
    expect(second).toMatchObject({ progress: 0, quizAttempts: 0, skippedOlder: 1 });
    expect(await dst.quizAttempts.count()).toBe(1);
  });

  it('keeps the newer version of a note on import', async () => {
    const d = fresh();
    const note = await saveLessonNote(d, 'lesson.a', 'A', 'newer local text');
    const older = { ...note, body: 'older imported text', updatedAt: '2000-01-01T00:00:00.000Z' };
    const file = { ...(await exportAll(d)), data: { progress: [], notes: [older], saved: [], quizAttempts: [], meta: [] } };
    await importAll(d, file);
    expect((await d.notes.get(note.id))?.body).toBe('newer local text');
  });

  it('still imports a version 1 export from M1', async () => {
    const v1 = { format: 'mahek-lab-export', schemaVersion: 1, exportedAt: '2026-12-02T00:00:00.000Z', data: {
      progress: [{ lessonId: 'lesson.a', status: 'done', updatedAt: '2026-12-02T00:00:00.000Z', version: 1 }],
      notes: [], saved: [], quizAttempts: [], meta: [] } };
    const d = fresh();
    expect(await importAll(d, v1)).toMatchObject({ progress: 1, enrollments: 0 });
  });

  it('upgrades a version 1 database without losing data', async () => {
    const name = `upgrade-${n++}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({ progress: 'lessonId, status, updatedAt', notes: 'id, lessonId, updatedAt',
      saved: 'resourceId, createdAt', quizAttempts: '++id, lessonId, createdAt', meta: 'key' });
    await v1.table('progress').put({ lessonId: 'lesson.a', status: 'done', updatedAt: '2026-12-02T00:00:00.000Z', version: 1 });
    v1.close();
    const v2 = new LabDB(name);
    dbs.push(v2);
    expect(await doneLessonIds(v2)).toEqual(new Set(['lesson.a']));
    expect(await v2.enrollments.count()).toBe(0);
  });

  it('enrols idempotently and sets the current path', async () => {
    const d = fresh();
    await enroll(d, 'path.p');
    const first = await d.enrollments.get('path.p');
    await enroll(d, 'path.p');
    expect((await d.enrollments.get('path.p'))?.startedAt).toBe(first?.startedAt);
    expect((await d.meta.get('currentPath'))?.value).toBe('path.p');
  });

  it('skips only lessons that are not already done, and reports the latest attempt', async () => {
    const d = fresh();
    await setLessonStatus(d, 'lesson.a', 'done');
    expect(await skipLessons(d, ['lesson.a', 'lesson.b', 'lesson.b'])).toBe(1);
    expect(await doneLessonIds(d)).toEqual(new Set(['lesson.a']));
    expect(await skippedLessonIds(d)).toEqual(new Set(['lesson.b']));
    for (const createdAt of ['2026-12-01T00:00:00.000Z', '2026-12-03T00:00:00.000Z']) {
      await d.assessmentAttempts.add({ assessmentId: 'd', pathId: 'path.p', answers: {}, coding: {}, stageResults: [], createdAt });
    }
    expect((await latestAttempt(d, 'path.p'))?.createdAt).toBe('2026-12-03T00:00:00.000Z');
    // A later stage check on the same path does not replace the diagnostic's attempt (M7).
    await d.assessmentAttempts.add({ assessmentId: 'gate', pathId: 'path.p', answers: {}, coding: {}, stageResults: [], createdAt: '2026-12-04T00:00:00.000Z' });
    expect((await latestAttempt(d, 'path.p', 'd'))?.createdAt).toBe('2026-12-03T00:00:00.000Z');
  });

  it('toggles a watched video on and off', async () => {
    const d = fresh();
    expect(await toggleVideoWatched(d, 'yt-x', 1, 'v1')).toBe(true);
    expect(await d.videoProgress.count()).toBe(1);
    expect(await toggleVideoWatched(d, 'yt-x', 1, 'v1')).toBe(false);
    expect(await d.videoProgress.count()).toBe(0);
  });

  it('a failed submission goes on the revision list; solving it at review moves it to 7 days', async () => {
    const d = fresh();
    const t0 = new Date('2026-12-03T10:00:00.000Z');
    await recordSubmission(d, { problemId: 'problem.p', code: 'x', result: 'partly', notes: '', source: 'self' }, t0);
    expect(await d.revisions.get('problem:problem.p')).toMatchObject({ stage: 0, dueAt: '2026-12-06T10:00:00.000Z' });
    await recordSubmission(d, { problemId: 'problem.p', code: 'y', result: 'passed', notes: '', source: 'self' }, t0);
    expect(await d.revisions.get('problem:problem.p')).toMatchObject({ stage: 1, dueAt: '2026-12-10T10:00:00.000Z' });
    expect(await d.submissions.where('problemId').equals('problem.p').count()).toBe(2);
  });

  it('a quiz under 80% goes on the revision list; a pass does not add it', async () => {
    const d = fresh();
    await recordQuizAttempt(d, 'lesson.a', [[1]], 100);
    expect(await d.revisions.count()).toBe(0);
    await recordQuizAttempt(d, 'lesson.b', [[0], [2]], 50);
    expect(await d.revisions.get('quiz:lesson.b')).toMatchObject({ itemType: 'quiz', stage: 0 });
  });

  it('rejects files that are not Lab exports', async () => {
    await expect(importAll(fresh(), { hello: 'world' })).rejects.toThrow('not a Mahek Lab export');
  });
});
