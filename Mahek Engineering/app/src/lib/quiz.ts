import type { QuizQuestion } from './types';

/** The correct option indices of a question, for single-answer and multi-select questions alike. */
export function correctSet(q: QuizQuestion): number[] {
  return q.answers ?? (q.answer === undefined ? [] : [q.answer]);
}

export function isMulti(q: QuizQuestion): boolean {
  return Array.isArray(q.answers);
}

/** All-or-nothing: a multi-select answer is right only when exactly the correct options are chosen. */
export function isCorrect(q: QuizQuestion, chosen: readonly number[] | undefined): boolean {
  if (!chosen) return false;
  const want = correctSet(q);
  return chosen.length === want.length && want.every((i) => chosen.includes(i));
}

export function scorePercent(questions: QuizQuestion[], chosen: Record<string, readonly number[]>): number {
  if (!questions.length) return 0;
  return Math.round((100 * questions.filter((q) => isCorrect(q, chosen[q.id])).length) / questions.length);
}
