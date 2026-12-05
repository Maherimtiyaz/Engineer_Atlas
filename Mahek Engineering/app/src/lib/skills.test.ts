import { describe, expect, it } from 'vitest';
import type { AssessmentAttemptRow, SubmissionRow } from './db';
import { gateAttemptRow, gateProblemIds, gateStatus, latestByAssessment, scoreGate, solvedProblemIds, stageState } from './gates';
import { collectEvidence, skillLevels, statusFor, suggestionsFor, weakSkills } from './skills';
import type { Assessment, Catalog } from './types';

const lesson = (id: string, topics: string[]) => ({
  id, title: `Lesson ${id}`, type: 'text', track: 'python', topics, prerequisites: [], course: 'c', chapter: 'ch',
});
const problem = (id: string, pattern: string, kind: 'solve' | 'debug' = 'solve') => ({ id, kind, title: `Problem ${id}`, pattern, difficulty: 'easy' as const });

const catalog: Catalog = {
  schema_version: 1, cs_subjects: [], providers: [], resources: [], courses: [], sheets: [],
  tracks: [
    { id: 'python', title: 'Python', topics: ['Async programming', 'Decorators'] },
    { id: 'dsa', title: 'DSA', topics: ['Arrays', 'Hashing', 'Graphs'] },
  ],
  lessons: [lesson('l1', ['Async programming']), lesson('l2', ['Async programming', 'Decorators'])],
  problems: [problem('p1', 'Arrays'), problem('p2', 'Hashing'), problem('p3', 'Hashing'), problem('d1', 'Arrays', 'debug'), problem('g1', 'Graphs')],
  assessments: [
    { id: 'diag', kind: 'diagnostic', path: 'path.a', title: 'D', questions: 4, coding: 0 },
    { id: 'gate.async', kind: 'stage_gate', path: '', title: 'G', questions: 4, coding: 0, pass_rule: { min_score: 0.75 } },
    { id: 'gate.dsa', kind: 'stage_gate', path: '', title: 'G2', questions: 0, coding: 0, pass_rule: { min_problems_solved: 2 } },
  ],
  paths: [
    { id: 'path.a', title: 'A', diagnostic: 'diag', stages: [
      { id: 's.async', title: 'Async', topics: ['Async programming'], gate: 'gate.async', items: [{ type: 'lesson', ref: 'l1' }, { type: 'lesson', ref: 'l2' }] },
      { id: 's.dsa', title: 'Arrays', topics: ['Arrays', 'Hashing'], gate: 'gate.dsa', planned: true },
      { id: 's.later', title: 'Later', topics: ['Graphs'], planned: true },
    ] },
  ],
};
const [sAsync, sDsa, sLater] = catalog.paths[0].stages;

const gateAssessment: Assessment = {
  id: 'gate.async', kind: 'stage_gate', path: '', title: 'G',
  questions: ['a', 'b', 'c', 'd'].map((id) => ({ id, stem: id, options: ['x', 'y'], answer: 1, stem_html: id, options_html: ['x', 'y'] })),
  coding: [],
};

const sub = (problemId: string, result: SubmissionRow['result'], createdAt: string): SubmissionRow => ({ problemId, result, code: '', notes: '', createdAt, source: 'browser' });
const attempt = (assessmentId: string, stageId: string, score: number, createdAt: string, pathId = 'path.a'): AssessmentAttemptRow => ({
  assessmentId, pathId, answers: {}, coding: {}, createdAt,
  stageResults: [{ stageId, correct: score * 4, total: 4, score, verdict: 'x', missed: [] }],
});

describe('stage gates', () => {
  it('counts only solve problems whose pattern is a stage topic', () => {
    expect(gateProblemIds(catalog, sDsa)).toEqual(['p1', 'p2', 'p3']);
    expect(solvedProblemIds([sub('p1', 'passed', '1'), sub('p2', 'partly', '1')])).toEqual(new Set(['p1']));
  });

  it('scores the gate questions all-or-nothing and records passed or not yet', () => {
    expect(scoreGate(gateAssessment, { a: [1], b: [1], c: [0] })).toEqual({ correct: 2, total: 4, score: 0.5, missed: ['c', 'd'] });
    const now = new Date('2026-12-05T10:00:00Z');
    expect(gateAttemptRow(gateAssessment, 'path.a', 's.async', { a: [1], b: [1], c: [1] }, { min_score: 0.75 }, now).stageResults[0].verdict).toBe('passed');
    expect(gateAttemptRow(gateAssessment, 'path.a', 's.async', { a: [1], b: [1] }, { min_score: 0.75 }, now).stageResults[0].verdict).toBe('not_yet');
  });

  it('uses the latest attempt of the gate against min_score', () => {
    const latest = latestByAssessment([attempt('gate.async', 's.async', 1, '2026-12-01'), attempt('gate.async', 's.async', 0.5, '2026-12-02')]);
    const g = gateStatus(catalog, sAsync, latest, new Set());
    expect(g?.quiz).toMatchObject({ needed: 0.75, score: 0.5, passed: false });
    expect(g?.passed).toBe(false);
    expect(gateStatus(catalog, sAsync, new Map(), new Set())?.quiz?.score).toBeNull();
    expect(gateStatus(catalog, sLater, new Map(), new Set())).toBeNull();
  });

  it('passes a problem gate once enough stage problems are solved', () => {
    expect(gateStatus(catalog, sDsa, new Map(), new Set(['p1', 'g1']))?.problems).toMatchObject({ solved: 1, needed: 2, available: 3, passed: false });
    expect(gateStatus(catalog, sDsa, new Map(), new Set(['p1', 'p3']))?.passed).toBe(true);
  });

  it('completes a stage only when its lessons are complete and its gate is passed', () => {
    const passed = latestByAssessment([attempt('gate.async', 's.async', 0.75, '2026-12-02')]);
    const failed = latestByAssessment([attempt('gate.async', 's.async', 0.5, '2026-12-02')]);
    const st = (done: string[], latest = new Map<string, AssessmentAttemptRow>(), solved = new Set<string>(), stage = sAsync) =>
      stageState(catalog, stage, new Set(done), gateStatus(catalog, stage, latest, solved));
    expect(st([])).toBe('not_started');
    expect(st(['l1'])).toBe('in_progress');
    expect(st(['l1', 'l2'])).toBe('check_due');
    expect(st(['l1', 'l2'], failed)).toBe('check_due');
    expect(st(['l1', 'l2'], passed)).toBe('complete');
    expect(st(['l1'], passed)).toBe('in_progress');        // passing the check does not skip the lessons
    expect(st([], new Map(), new Set(), sDsa)).toBe('not_started');
    expect(st([], new Map(), new Set(['p2']), sDsa)).toBe('in_progress');
    expect(st([], new Map(), new Set(['p2', 'p3']), sDsa)).toBe('complete');
    expect(st([], new Map(), new Set(), sLater)).toBe('planned');
  });
});

describe('skill evidence', () => {
  const records = {
    quizAttempts: [
      { lessonId: 'l1', answers: [], score: 20, createdAt: '2026-12-01' },
      { lessonId: 'l1', answers: [], score: 40, createdAt: '2026-12-02' },   // latest per lesson counts
      { lessonId: 'l2', answers: [], score: 100, createdAt: '2026-12-01' },
    ],
    submissions: [sub('p1', 'failed', '2026-12-01'), sub('p1', 'passed', '2026-12-03'), sub('p2', 'partly', '2026-12-02'), sub('unknown', 'passed', '2026-12-02')],
    assessmentAttempts: [
      { ...attempt('diag', 's.async', 0.25, '2026-12-01'), stageResults: [
        { stageId: 's.async', correct: 1, total: 4, score: 0.25, verdict: 'new', missed: [] },
        { stageId: 's.dsa', correct: 0, total: 0, score: 0, verdict: 'untested', missed: [] },  // untested: no evidence
      ] },
      attempt('gate.async', 's.async', 0.5, '2026-12-04'),
    ],
  };
  const ev = collectEvidence(catalog, records);

  it('collects the latest evidence of each item from every source, newest first', () => {
    expect(ev.map((e) => [e.skill, e.source, e.sourceId, e.score])).toEqual([
      ['Async programming', 'stage_check', 'gate.async', 0.5],
      ['Arrays', 'problem', 'p1', 1],
      ['Async programming', 'quiz', 'l1', 0.4],
      ['Hashing', 'problem', 'p2', 0.5],
      ['Async programming', 'quiz', 'l2', 1],
      ['Decorators', 'quiz', 'l2', 1],
      ['Async programming', 'diagnostic', 'diag', 0.25],
    ]);
  });

  it('averages evidence into a level and a status; no evidence is untested, not weak', () => {
    const levels = new Map(skillLevels(catalog, ev).map((s) => [s.skill, s]));
    expect(levels.get('Async programming')?.level).toBeCloseTo((0.5 + 0.4 + 1 + 0.25) / 4);
    expect(levels.get('Async programming')?.status).toBe('weak');
    expect(levels.get('Arrays')?.status).toBe('strong');
    expect(levels.get('Hashing')?.status).toBe('weak');
    expect(levels.get('Graphs')).toMatchObject({ level: null, status: 'untested' });
    expect(levels.get('Arrays')?.trackIds).toEqual(['dsa']);
    expect(weakSkills([...levels.values()]).map((s) => s.skill)).toEqual(['Hashing', 'Async programming']);
    expect([statusFor(0.8), statusFor(0.6), statusFor(0.59)]).toEqual(['strong', 'developing', 'weak']);
  });

  it('suggests incomplete lessons first, then unsolved problems', () => {
    expect(suggestionsFor(catalog, 'Async programming', new Set(['l1']), new Set())).toEqual([{ kind: 'lesson', id: 'l2', title: 'Lesson l2' }]);
    expect(suggestionsFor(catalog, 'Hashing', new Set(), new Set(['p2'])).map((s) => s.id)).toEqual(['p3']);
  });
});
