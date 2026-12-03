import { describe, expect, it } from 'vitest';
import { nextLesson, pathProgress } from './next';
import type { Catalog } from './types';

const lesson = (id: string, prerequisites: string[] = []) => ({
  id, title: id, type: 'text', track: 't', topics: [], prerequisites, course: 'c', chapter: 'ch',
});

const catalog: Catalog = {
  schema_version: 1, tracks: [], cs_subjects: [], providers: [], resources: [],
  courses: [{ id: 'c', title: 'C', track: 't', summary: '', chapters: [{ id: 'ch', title: 'Ch', lessons: ['a', 'b', 'c'] }] }],
  lessons: [lesson('a'), lesson('b', ['a']), lesson('c'), lesson('x')],
  paths: [
    { id: 'p', title: 'P', stages: [
      { id: 's1', title: 'Stage 1', items: [{ type: 'lesson', ref: 'a' }, { type: 'lesson', ref: 'b' }] },
      { id: 's2', title: 'Stage 2', planned: true },
      { id: 's3', title: 'Stage 3', items: [{ type: 'lesson', ref: 'c' }] },
    ] },
    { id: 'shared', title: 'Shared', stages: [{ id: 'z', title: 'Z', items: [{ type: 'chapter', ref: 'ch' }] }] },
  ],
};

describe('next lesson', () => {
  it('starts at the first lesson', () => {
    expect(nextLesson(catalog, 'p', new Set())?.lesson.id).toBe('a');
  });
  it('moves on after completion and names the stage', () => {
    const pos = nextLesson(catalog, 'p', new Set(['a', 'b']));
    expect(pos?.lesson.id).toBe('c');
    expect(pos?.stageTitle).toBe('Stage 3');
  });
  it('skips a lesson whose prerequisite is not done', () => {
    expect(nextLesson(catalog, 'p', new Set(['c']))?.lesson.id).toBe('a');
  });
  it('returns null when the path is finished', () => {
    expect(nextLesson(catalog, 'p', new Set(['a', 'b', 'c']))).toBeNull();
  });
  it('counts a lesson shared by two paths in both, once each', () => {
    const done = new Set(['a']);
    expect(pathProgress(catalog, 'p', done)).toEqual({ done: 1, total: 3, percent: 33 });
    expect(pathProgress(catalog, 'shared', done)).toEqual({ done: 1, total: 3, percent: 33 });
  });
});
