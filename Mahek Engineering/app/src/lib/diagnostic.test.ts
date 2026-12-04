import { describe, expect, it } from 'vitest';
import { scoreDiagnostic, verdictFor } from './diagnostic';
import type { Assessment, LearningPath } from './types';

const path: LearningPath = {
  id: 'p', title: 'P', stages: [
    { id: 's1', title: 'One' }, { id: 's2', title: 'Two' }, { id: 's3', title: 'Three' }, { id: 's4', title: 'Untested' },
  ],
};
const q = (id: string, stage: string, answer = 0) => ({
  id, stage, stem: id, options: ['a', 'b'], answer, stem_html: id, options_html: ['a', 'b'],
});
const assessment: Assessment = {
  id: 'd', kind: 'diagnostic', path: 'p', title: 'D',
  questions: [q('q1', 's1'), q('q2', 's1'), q('q3', 's1'), q('q4', 's2'), q('q5', 's2'), q('q6', 's3')],
  coding: [
    { id: 'c1', stage: 's1', prompt: '', solved_when: '', prompt_html: '', solved_when_html: '' },
    { id: 'c2', stage: 's2', prompt: '', solved_when: '', prompt_html: '', solved_when_html: '' },
  ],
};

describe('diagnostic scoring', () => {
  it('turns scores into verdicts at the documented thresholds', () => {
    expect(verdictFor(0.8, 5)).toBe('known');
    expect(verdictFor(0.79, 5)).toBe('gap');
    expect(verdictFor(0.4, 5)).toBe('gap');
    expect(verdictFor(0.39, 5)).toBe('new');
    expect(verdictFor(0, 0)).toBe('untested');
  });

  it('scores each stage from its questions and self-rated coding tasks', () => {
    const r = scoreDiagnostic(path, assessment,
      { q1: [0], q2: [0], q3: [0], q4: [0], q5: [1], q6: [1] },
      { c1: 'solved', c2: 'partly' });
    const by = Object.fromEntries(r.map((x) => [x.stageId, x]));
    expect(by.s1).toMatchObject({ correct: 4, total: 4, verdict: 'known', missed: [] });
    expect(by.s2).toMatchObject({ correct: 1.5, total: 3, verdict: 'gap', missed: ['q5', 'c2'] });
    expect(by.s3).toMatchObject({ correct: 0, total: 1, verdict: 'new', missed: ['q6'] });
    expect(by.s4).toMatchObject({ total: 0, verdict: 'untested' });
  });

  it('treats unanswered questions and unrated coding tasks as not known', () => {
    const r = scoreDiagnostic(path, assessment, {}, {});
    expect(r[0]).toMatchObject({ correct: 0, verdict: 'new' });
  });
});
