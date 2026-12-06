import { stageLessonIds, stageProjectIds } from './catalog';
import type { AssessmentAttemptRow, SubmissionRow } from './db';
import { isCorrect } from './quiz';
import type { Assessment, Catalog, PassRule, Stage } from './types';

// Stage gates (docs/IMPLEMENTATION_ROADMAP.md M7). A stage may name a `gate`: a stage_gate assessment with a
// pass rule. The rule can ask for a minimum score on the gate's questions, a minimum number of the stage's
// problems solved, or both. A stage is complete when every lesson in it is complete (done, or skipped as known
// after a diagnostic) and its gate, if it has one, is passed.
//
// Gate status is computed from stored attempts and submissions every time; it is never stored, so it cannot
// drift from the evidence (the same rule as path progress, docs/DATABASE_DESIGN.md §4).

/** Solve problems whose pattern is one of the stage's topics. Mirrors tools/labcontent/validate.py gate_problem_ids. */
export function gateProblemIds(catalog: Catalog, stage: Stage): string[] {
  const topics = new Set(stage.topics ?? []);
  return catalog.problems.filter((p) => p.kind === 'solve' && topics.has(p.pattern)).map((p) => p.id);
}

/** Problems with at least one passing submission (browser check or the learner's own test run). */
export function solvedProblemIds(subs: readonly SubmissionRow[]): Set<string> {
  return new Set(subs.filter((s) => s.result === 'passed').map((s) => s.problemId));
}

/** The latest attempt per assessment ID. */
export function latestByAssessment(rows: readonly AssessmentAttemptRow[]): Map<string, AssessmentAttemptRow> {
  const out = new Map<string, AssessmentAttemptRow>();
  for (const r of rows) {
    const cur = out.get(r.assessmentId);
    if (!cur || r.createdAt > cur.createdAt) out.set(r.assessmentId, r);
  }
  return out;
}

export interface GateQuizPart { needed: number; score: number | null; correct: number; total: number; passed: boolean; at?: string }
export interface GateProblemPart { needed: number; solved: number; available: number; passed: boolean; solvedIds: string[] }
export interface GateStatus { gateId: string; rule: PassRule; quiz?: GateQuizPart; problems?: GateProblemPart; passed: boolean }

/**
 * Where the learner stands against a stage's gate, or null if the stage has none (or names an unknown gate).
 * The quiz part uses the latest attempt of the gate, wherever it was taken: a gate shared by two paths has the
 * same questions in both.
 */
export function gateStatus(
  catalog: Catalog,
  stage: Stage,
  latestAttempts: ReadonlyMap<string, AssessmentAttemptRow>,
  solved: ReadonlySet<string>,
): GateStatus | null {
  if (!stage.gate) return null;
  const summary = catalog.assessments.find((a) => a.id === stage.gate && a.kind === 'stage_gate');
  if (!summary?.pass_rule) return null;
  const rule = summary.pass_rule;
  const status: GateStatus = { gateId: summary.id, rule, passed: true };
  if (rule.min_score !== undefined) {
    const attempt = latestAttempts.get(summary.id);
    const r = attempt?.stageResults[0];
    const score = r ? r.score : null;
    const passed = score !== null && score >= rule.min_score;
    status.quiz = { needed: rule.min_score, score, correct: r?.correct ?? 0, total: r?.total ?? summary.questions, passed, at: attempt?.createdAt };
    status.passed &&= passed;
  }
  if (rule.min_problems_solved !== undefined) {
    const ids = gateProblemIds(catalog, stage);
    const solvedIds = ids.filter((id) => solved.has(id));
    const passed = solvedIds.length >= rule.min_problems_solved;
    status.problems = { needed: rule.min_problems_solved, solved: solvedIds.length, available: ids.length, passed, solvedIds };
    status.passed &&= passed;
  }
  return status;
}

export interface GateScore { correct: number; total: number; score: number; missed: string[] }

/** Score the gate's questions (all-or-nothing for multi-select, as everywhere else). Unanswered counts as wrong. */
export function scoreGate(assessment: Assessment, answers: Record<string, readonly number[]>): GateScore {
  const missed: string[] = [];
  let correct = 0;
  for (const q of assessment.questions) {
    if (isCorrect(q, answers[q.id])) correct += 1;
    else missed.push(q.id);
  }
  const total = assessment.questions.length;
  return { correct, total, score: total ? correct / total : 0, missed };
}

/** The row stored for a gate attempt: one stage result, verdict 'passed' or 'not_yet' for the quiz part. */
export function gateAttemptRow(
  assessment: Assessment, pathId: string, stageId: string, answers: Record<string, number[]>, rule: PassRule, now: Date,
): AssessmentAttemptRow {
  const s = scoreGate(assessment, answers);
  const verdict = rule.min_score !== undefined && s.score >= rule.min_score ? 'passed' : 'not_yet';
  return {
    assessmentId: assessment.id, pathId, answers, coding: {},
    stageResults: [{ stageId, correct: s.correct, total: s.total, score: s.score, verdict, missed: s.missed }],
    createdAt: now.toISOString(),
  };
}

export type StageState = 'planned' | 'not_started' | 'in_progress' | 'check_due' | 'complete';

export const STAGE_STATE_LABEL: Record<StageState, string> = {
  planned: 'Planned', not_started: 'Not started', in_progress: 'In progress', check_due: 'Stage check due', complete: 'Complete',
};

/**
 * A stage's state from its items (lessons, and from M8 projects) and its gate. A project item is complete when its
 * attempt is marked complete. A stage with no items and no gate is 'planned'.
 */
export function stageState(
  catalog: Catalog, stage: Stage, completed: ReadonlySet<string>, gate: GateStatus | null,
  completedProjects: ReadonlySet<string> = new Set(),
): StageState {
  const items = [...stageLessonIds(catalog, stage), ...stageProjectIds(stage)];
  const done = new Set([...completed, ...completedProjects]);
  return itemsState(items, done, gate);
}

function itemsState(lessons: string[], completed: ReadonlySet<string>, gate: GateStatus | null): StageState {
  if (!lessons.length && !gate) return 'planned';
  const lessonsDone = lessons.filter((id) => completed.has(id)).length;
  const allLessons = lessonsDone === lessons.length;
  if (allLessons && (!gate || gate.passed)) return 'complete';
  if (allLessons && lessons.length > 0) return 'check_due';
  const gateStarted = !!gate && ((gate.problems?.solved ?? 0) > 0 || gate.quiz?.score != null);
  return lessonsDone > 0 || gateStarted ? 'in_progress' : 'not_started';
}
