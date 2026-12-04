import { describe, expect, it } from 'vitest';
import { isCorrect, scorePercent } from './quiz';
import { isDue, nextRevision } from './revision';
import type { QuizQuestion } from './types';

const single: QuizQuestion = { id: 's', stem: '', options: ['a', 'b', 'c'], answer: 1, stem_html: '', options_html: [] };
const multi: QuizQuestion = { id: 'm', stem: '', options: ['a', 'b', 'c', 'd'], answers: [0, 2, 3], stem_html: '', options_html: [] };

describe('quiz grading', () => {
  it('grades single-answer questions', () => {
    expect(isCorrect(single, [1])).toBe(true);
    expect(isCorrect(single, [0])).toBe(false);
    expect(isCorrect(single, undefined)).toBe(false);
  });
  it('grades multi-select all-or-nothing, in any order', () => {
    expect(isCorrect(multi, [3, 0, 2])).toBe(true);
    expect(isCorrect(multi, [0, 2])).toBe(false);        // missing one
    expect(isCorrect(multi, [0, 1, 2, 3])).toBe(false);  // one extra
  });
  it('scores a quiz as a percentage', () => {
    expect(scorePercent([single, multi], { s: [1], m: [0] })).toBe(50);
    expect(scorePercent([], {})).toBe(0);
  });
});

describe('revision schedule (3, 7, 21 days)', () => {
  const t0 = new Date('2026-12-03T10:00:00.000Z');
  const days = (n: number) => new Date(t0.getTime() + n * 86_400_000).toISOString();

  it('does not add an item solved the first time', () => {
    expect(nextRevision(undefined, 'problem', 'p', true, t0)).toBeNull();
  });
  it('adds a failed item due in 3 days, then 7, then 21, then removes it', () => {
    const r0 = nextRevision(undefined, 'problem', 'p', false, t0)!;
    expect(r0).toMatchObject({ key: 'problem:p', stage: 0, dueAt: days(3) });
    const r1 = nextRevision(r0, 'problem', 'p', true, t0)!;
    expect(r1).toMatchObject({ stage: 1, dueAt: days(7) });
    const r2 = nextRevision(r1, 'problem', 'p', true, t0)!;
    expect(r2).toMatchObject({ stage: 2, dueAt: days(21) });
    expect(nextRevision(r2, 'problem', 'p', true, t0)).toBeNull();
  });
  it('sends a failed review back to 3 days', () => {
    const r1 = { key: 'quiz:l', itemType: 'quiz' as const, itemId: 'l', stage: 1, dueAt: days(7), updatedAt: t0.toISOString() };
    expect(nextRevision(r1, 'quiz', 'l', false, t0)).toMatchObject({ stage: 0, dueAt: days(3) });
  });
  it('knows when an item is due', () => {
    const r = nextRevision(undefined, 'problem', 'p', false, t0)!;
    expect(isDue(r, new Date(days(2)))).toBe(false);
    expect(isDue(r, new Date(days(3)))).toBe(true);
  });
});
