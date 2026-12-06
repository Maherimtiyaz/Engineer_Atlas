import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { LabDB, exportAll, importAll } from './db';
import { stageState } from './gates';
import { LEVEL_SCORE, missingForCompletion, newAttempt, updateAttempt, validRepoUrl } from './projects';
import { collectEvidence, suggestionsFor } from './skills';
import type { Catalog, Project } from './types';

const project: Project = {
  id: 'project.x', title: 'X', category: 'Backend', capstone: true, level: 'intermediate', est_hours: 10, summary: 's',
  skills: ['REST APIs', 'Testing'], brief_html: '', summary_html: '', stretch_html: [],
  milestones: [1, 2, 3].map((i) => ({ id: `m${i}`, title: `M${i}`, title_html: '', tasks: [], tasks_html: [], done_when: '', done_when_html: '' })),
  rubric: [
    { id: 'r1', criterion: 'API', skill: 'REST APIs', levels: {} as never, levels_html: {} as never },
    { id: 'r2', criterion: 'Tests', skill: 'Testing', levels: {} as never, levels_html: {} as never },
  ],
} as unknown as Project;

const catalog = {
  schema_version: 1, cs_subjects: [], providers: [], resources: [], courses: [], sheets: [], problems: [], assessments: [], lessons: [],
  tracks: [{ id: 'backend', title: 'Backend', topics: ['REST APIs', 'Testing'] }],
  projects: [{ ...project, milestones: ['m1', 'm2', 'm3'], rubric: project.rubric.map(({ id, criterion, skill }) => ({ id, criterion, skill })) }],
  paths: [{ id: 'path.a', title: 'A', stages: [{ id: 's.cap', title: 'Capstone', capstone: true, items: [{ type: 'project', ref: 'project.x' }] }] }],
} as unknown as Catalog;

const t0 = new Date('2026-12-06T10:00:00Z');
const t1 = new Date('2026-12-07T10:00:00Z');

describe('project attempts', () => {
  it('accepts only absolute https repository links without credentials', () => {
    expect(validRepoUrl(' https://github.com/me/app ')).toBe('https://github.com/me/app');
    for (const bad of ['', 'http://github.com/me/app', 'javascript:alert(1)', 'github.com/me/app', '/me/app', 'https://user:pw@github.com/x']) {
      expect(validRepoUrl(bad), bad).toBeNull();
    }
  });

  it('lists what is missing before a project can be completed', () => {
    const a = newAttempt('project.x', t0);
    expect(missingForCompletion(project, a)).toEqual(['3 milestones not ticked', '2 rubric criteria not self-assessed', 'a repository link (https)']);
    const ready = updateAttempt(a, { milestones: { m1: true, m2: true, m3: true }, scores: { r1: 'Meets', r2: 'Partly' }, repoUrl: 'https://github.com/me/x' }, t0);
    expect(missingForCompletion(project, ready)).toEqual([]);
  });

  it('sets completedAt on completion, keeps it on later edits and clears it on reopening', () => {
    const a = newAttempt('project.x', t0);
    const done = updateAttempt(a, { status: 'complete' }, t0);
    expect(done).toMatchObject({ completedAt: t0.toISOString(), version: 2 });
    expect(updateAttempt(done, { reflection: 'r' }, t1).completedAt).toBe(t0.toISOString());
    expect(updateAttempt(done, { status: 'in_progress' }, t1).completedAt).toBeUndefined();
  });
});

describe('projects as evidence and stage items', () => {
  const scored = updateAttempt(newAttempt('project.x', t0), { scores: { r1: 'Meets', r2: 'Not yet' } }, t0);

  it('counts a project only once it is complete, one piece of evidence per scored criterion', () => {
    const base = { quizAttempts: [], submissions: [], assessmentAttempts: [] };
    expect(collectEvidence(catalog, { ...base, projectAttempts: [scored] })).toEqual([]);
    const done = updateAttempt(scored, { status: 'complete' }, t1);
    expect(collectEvidence(catalog, { ...base, projectAttempts: [done] }).map((e) => [e.skill, e.source, e.score, e.at])).toEqual([
      ['REST APIs', 'project', LEVEL_SCORE.Meets, t1.toISOString()],
      ['Testing', 'project', 0, t1.toISOString()],
    ]);
  });

  it('suggests projects for a skill after lessons and problems', () => {
    expect(suggestionsFor(catalog, 'Testing', new Set(), new Set())).toEqual([{ kind: 'project', id: 'project.x', title: 'X' }]);
  });

  it('completes a project-only stage when the project is complete', () => {
    const stage = catalog.paths[0].stages[0];
    expect(stageState(catalog, stage, new Set(), null)).toBe('not_started');
    expect(stageState(catalog, stage, new Set(), null, new Set(['project.x']))).toBe('complete');
  });
});

describe('project attempts in export and import', () => {
  const dbs: LabDB[] = [];
  afterEach(async () => { for (const d of dbs.splice(0)) await d.delete(); });

  it('round-trips and keeps the newer attempt', async () => {
    const src = new LabDB('proj-src'); const dst = new LabDB('proj-dst'); dbs.push(src, dst);
    const older = newAttempt('project.x', t0);
    const newer = updateAttempt(older, { reflection: 'newer' }, t1);
    await src.projectAttempts.put(newer);
    await dst.projectAttempts.put(older);
    const file = JSON.parse(JSON.stringify(await exportAll(src)));
    expect(file.data.projectAttempts).toEqual([newer]);
    expect((await importAll(dst, file)).projectAttempts).toBe(1);
    expect((await dst.projectAttempts.get('project.x'))?.reflection).toBe('newer');
    // Importing the older copy back over the newer one changes nothing.
    await src.projectAttempts.put(older);
    await importAll(dst, JSON.parse(JSON.stringify(await exportAll(src))));
    expect((await dst.projectAttempts.get('project.x'))?.reflection).toBe('newer');
  });
});
