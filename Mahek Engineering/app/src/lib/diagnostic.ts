import { isCorrect } from './quiz';
import type { Assessment, LearningPath } from './types';

// How a diagnostic turns into a verdict per stage (docs/USER_JOURNEYS.md J1).
//   score = (correct questions + coding points) / (questions + coding tasks) for that stage
//   coding points: solved = 1, partly = 0.5, not yet = 0 (the learner rates against `solved_when`)
//   Known  >= 0.8   - lessons in the stage can be skipped
//   Gap    >= 0.4   - study the stage, focusing on what was missed
//   New    <  0.4   - study the stage from the start
// A stage with no diagnostic items has verdict 'untested'.

export type CodingRating = 'solved' | 'partly' | 'not_yet';
export type Verdict = 'known' | 'gap' | 'new' | 'untested';

export const KNOWN_AT = 0.8;
export const GAP_AT = 0.4;

const CODING_POINTS: Record<CodingRating, number> = { solved: 1, partly: 0.5, not_yet: 0 };

export interface StageResult {
  stageId: string;
  correct: number;
  total: number;
  score: number;
  verdict: Verdict;
  missed: string[];
}

export function verdictFor(score: number, total: number): Verdict {
  if (total === 0) return 'untested';
  if (score >= KNOWN_AT) return 'known';
  if (score >= GAP_AT) return 'gap';
  return 'new';
}

export function scoreDiagnostic(
  path: LearningPath,
  assessment: Assessment,
  answers: Record<string, readonly number[]>,
  coding: Record<string, CodingRating>,
): StageResult[] {
  return path.stages.map((stage) => {
    const qs = assessment.questions.filter((q) => q.stage === stage.id);
    const cs = assessment.coding.filter((c) => c.stage === stage.id);
    const missed: string[] = [];
    let correct = 0;
    for (const q of qs) {
      if (isCorrect(q, answers[q.id])) correct += 1;
      else missed.push(q.id);
    }
    for (const c of cs) {
      const pts = CODING_POINTS[coding[c.id] ?? 'not_yet'];
      correct += pts;
      if (pts < 1) missed.push(c.id);
    }
    const total = qs.length + cs.length;
    const score = total ? correct / total : 0;
    return { stageId: stage.id, correct, total, score, verdict: verdictFor(score, total), missed };
  });
}
