import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LabDB } from './db';
import {
  applyServer, canonical, DELETED, hashOf, newerSide, planSync, readLocal, recordId,
  type BaseRec, type LocalRec, type ServerRec,
} from './sync';

const id = (k: string) => recordId('notes', k);
const L = (key: string, hash: string): LocalRec => ({ kind: 'notes', key, data: { id: key, body: hash }, hash });
const S = (key: string, hash: string, version: number, deleted = false): ServerRec => ({
  kind: 'notes', key, data: deleted ? null : { id: key, body: hash }, deleted, version, updated_at: '', hash: deleted ? DELETED : hash,
});
const B = (key: string, hash: string, version: number): BaseRec => ({ id: id(key), version, hash });
const m = <T>(...pairs: Array<[string, T]>) => new Map(pairs);

describe('planSync', () => {
  it('pushes new local records and pulls new server records', () => {
    const p = planSync(m([id('a'), L('a', 'h1')]), m([id('b'), S('b', 'h2', 1)]), new Map());
    expect(p.push).toEqual([{ kind: 'notes', key: 'a', base_version: 0, data: { id: 'a', body: 'h1' }, hash: 'h1' }]);
    expect(p.apply.map((r) => r.key)).toEqual(['b']);
    expect(p.synced).toEqual([B('b', 'h2', 1)]);
  });

  it('does nothing when neither side changed', () => {
    const p = planSync(m([id('a'), L('a', 'h1')]), m([id('a'), S('a', 'h1', 3)]), m([id('a'), B('a', 'h1', 3)]));
    expect(p).toEqual({ apply: [], push: [], conflicts: [], synced: [] });
  });

  it('pushes a local edit with the version last seen', () => {
    const p = planSync(m([id('a'), L('a', 'h2')]), m([id('a'), S('a', 'h1', 3)]), m([id('a'), B('a', 'h1', 3)]));
    expect(p.push[0].base_version).toBe(3);
  });

  it('takes a server edit when this browser did not change', () => {
    const p = planSync(m([id('a'), L('a', 'h1')]), m([id('a'), S('a', 'h9', 4)]), m([id('a'), B('a', 'h1', 3)]));
    expect(p.apply.map((r) => r.hash)).toEqual(['h9']);
    expect(p.synced).toEqual([B('a', 'h9', 4)]);
  });

  it('lists a conflict when both sides changed differently', () => {
    const p = planSync(m([id('a'), L('a', 'mine')]), m([id('a'), S('a', 'theirs', 4)]), m([id('a'), B('a', 'h1', 3)]));
    expect(p.conflicts).toHaveLength(1);
    expect(p.push).toEqual([]);
    expect(p.apply).toEqual([]);
  });

  it('treats identical changes on both sides as in sync', () => {
    const p = planSync(m([id('a'), L('a', 'same')]), m([id('a'), S('a', 'same', 4)]), m([id('a'), B('a', 'h1', 3)]));
    expect(p.conflicts).toEqual([]);
    expect(p.synced).toEqual([B('a', 'same', 4)]);
  });

  it('pushes a local delete and applies a server delete', () => {
    const del = planSync(new Map(), m([id('a'), S('a', 'h1', 2)]), m([id('a'), B('a', 'h1', 2)]));
    expect(del.push).toEqual([{ kind: 'notes', key: 'a', base_version: 2, data: null, hash: DELETED }]);
    const remote = planSync(m([id('a'), L('a', 'h1')]), m([id('a'), S('a', '', 3, true)]), m([id('a'), B('a', 'h1', 2)]));
    expect(remote.apply).toHaveLength(1);
    expect(remote.synced).toEqual([B('a', DELETED, 3)]);
  });

  it('lists a conflict when one side deleted and the other edited', () => {
    const p = planSync(new Map(), m([id('a'), S('a', 'edited', 3)]), m([id('a'), B('a', 'h1', 2)]));
    expect(p.conflicts[0].local).toBeNull();
  });

  it('on a first sync, identical records on both sides are not conflicts', () => {
    const p = planSync(m([id('a'), L('a', 'x')]), m([id('a'), S('a', 'x', 1)]), new Map());
    expect(p.conflicts).toEqual([]);
    expect(p.synced).toEqual([B('a', 'x', 1)]);
  });
});

describe('records in this browser', () => {
  it('hashes data independent of key order', async () => {
    expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
    expect(await hashOf({ a: 1, b: 2 })).toBe(await hashOf({ b: 2, a: 1 }));
    expect(await hashOf(null)).toBe(DELETED);
  });

  it('reads rows with natural keys, without local ids, and only the current path from meta', async () => {
    const d = new LabDB(`sync-${Math.random()}`);
    await d.quizAttempts.add({ lessonId: 'lesson.x', answers: [1], score: 50, createdAt: '2026-12-01T00:00:00Z' });
    await d.meta.bulkPut([{ key: 'currentPath', value: 'path.p' }, { key: 'lastSync', value: 'x' }]);
    const local = await readLocal(d);
    const quiz = local.get(recordId('quizAttempts', 'lesson.x|2026-12-01T00:00:00Z'))!;
    expect(quiz.data).toEqual({ lessonId: 'lesson.x', answers: [1], score: 50, createdAt: '2026-12-01T00:00:00Z' });
    expect([...local.keys()].filter((k) => k.startsWith('meta'))).toEqual([recordId('meta', 'currentPath')]);
  });

  it('applies server records: adds, updates in place, deletes, and round-trips to the same hash', async () => {
    const d = new LabDB(`sync-${Math.random()}`);
    const data = { problemId: 'problem.two-sum', code: 'x', result: 'passed', notes: '', createdAt: '2026-12-02', source: 'browser' };
    const rec: ServerRec = { kind: 'submissions', key: 'problem.two-sum|2026-12-02', data, deleted: false, version: 1, updated_at: '', hash: await hashOf(data) };
    await applyServer(d, rec);
    await applyServer(d, { ...rec, data: { ...data, notes: 'edited' }, version: 2 });
    expect(await d.submissions.count()).toBe(1);
    const local = await readLocal(d);
    const got = local.get(recordId('submissions', rec.key))!;
    expect(got.data.notes).toBe('edited');
    expect(got.hash).toBe(await hashOf({ ...data, notes: 'edited' }));
    await applyServer(d, { ...rec, data: null, deleted: true, version: 3 });
    expect(await d.submissions.count()).toBe(0);
  });

  it('suggests the newer side of a conflict by timestamp', () => {
    const c = (mine: string, theirs: string) => ({
      kind: 'notes' as const, key: 'k', local: { updatedAt: mine }, server: { ...S('k', 'x', 2), data: { updatedAt: theirs } },
    });
    expect(newerSide(c('2026-12-02', '2026-12-01'))).toBe('mine');
    expect(newerSide(c('2026-12-01', '2026-12-02'))).toBe('server');
    expect(newerSide(c('2026-12-01', '2026-12-01'))).toBeNull();
  });
});
