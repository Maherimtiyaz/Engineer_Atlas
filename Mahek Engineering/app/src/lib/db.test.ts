import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { LabDB, doneLessonIds, exportAll, importAll, saveLessonNote, setLessonStatus, toggleSaved } from './db';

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

    const file = JSON.parse(JSON.stringify(await exportAll(src)));
    const dst = fresh();
    const res = await importAll(dst, file);
    expect(res).toMatchObject({ progress: 1, notes: 1, saved: 1, quizAttempts: 1 });

    const again = await exportAll(dst);
    expect(again.data.progress).toEqual(file.data.progress);
    expect(again.data.notes).toEqual(file.data.notes);
    expect(again.data.saved).toEqual(file.data.saved);
    const withoutId = (rows: Array<{ id?: number }>) => rows.map((r) => ({ ...r, id: undefined }));
    expect(withoutId(again.data.quizAttempts)).toEqual(withoutId(file.data.quizAttempts));
    expect(again.data.meta).toEqual(file.data.meta);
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

  it('rejects files that are not Lab exports', async () => {
    await expect(importAll(fresh(), { hello: 'world' })).rejects.toThrow('not a Mahek Lab export');
  });
});
