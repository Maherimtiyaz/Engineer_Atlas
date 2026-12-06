import type { AssessmentAttemptRow, ProjectAttemptRow, QuizAttemptRow, SubmissionRow } from './db';
import { LEVEL_SCORE } from './projects';
import type { Catalog, Stage } from './types';

// Skills and skill evidence (docs/IMPLEMENTATION_ROADMAP.md M7, Phase 0 brief F24).
//
// A skill is a topic from content/tracks.yaml ("Async programming", "Hashing", …). No separate skill list is
// authored: lessons are tagged with topics, every problem has a pattern that is a DSA topic, and every stage
// lists its topics. Evidence is computed from what is already stored, never stored itself:
//
//   source        from                                        counts for                 score
//   quiz          latest quiz attempt of each lesson          the lesson's topics        quiz score
//   problem       latest submission of each problem           the problem's pattern      passed 1, partly 0.5, failed 0
//   diagnostic    latest attempt of each diagnostic           each tested stage's topics that stage's score
//   stage_check   latest attempt of each stage gate           the stage's topics         gate question score
//   project       each completed project's self-assessment    each criterion's skill     Not yet 0, Partly 0.5, Meets 0.8, Exceeds 1
//
// A skill's level is the mean of its evidence scores. Only the latest evidence per item counts, so improving
// after a bad attempt raises the level. Levels:  strong >= 0.8,  developing >= 0.6,  weak < 0.6.
// A skill with no evidence is 'untested', never weak.

export type EvidenceSource = 'quiz' | 'problem' | 'diagnostic' | 'stage_check' | 'project';
export type SkillStatus = 'strong' | 'developing' | 'weak' | 'untested';

export const STRONG_AT = 0.8;
export const WEAK_BELOW = 0.6;

export const SOURCE_LABEL: Record<EvidenceSource, string> = {
  quiz: 'Lesson quiz', problem: 'Problem', diagnostic: 'Diagnostic', stage_check: 'Stage check', project: 'Project',
};

export interface Evidence {
  skill: string;
  source: EvidenceSource;
  /** Lesson, problem or assessment ID: links the evidence back to what produced it. */
  sourceId: string;
  /** Stage ID for diagnostic and stage-check evidence. */
  stageId?: string;
  score: number;
  at: string;
}

export interface SkillLevel {
  skill: string;
  trackIds: string[];
  level: number | null;
  status: SkillStatus;
  evidence: Evidence[];
}

export interface LearnerRecords {
  quizAttempts: readonly QuizAttemptRow[];
  submissions: readonly SubmissionRow[];
  assessmentAttempts: readonly AssessmentAttemptRow[];
  /** M8. Only projects marked complete count: the self-assessment is final then. */
  projectAttempts?: readonly ProjectAttemptRow[];
}

const PROBLEM_POINTS = { passed: 1, partly: 0.5, failed: 0 } as const;

function latestBy<T extends { createdAt: string }>(rows: readonly T[], key: (r: T) => string): T[] {
  const m = new Map<string, T>();
  for (const r of rows) {
    const k = key(r);
    const cur = m.get(k);
    if (!cur || r.createdAt > cur.createdAt) m.set(k, r);
  }
  return [...m.values()];
}

function findStage(catalog: Catalog, pathId: string, stageId: string): Stage | undefined {
  const inPath = catalog.paths.find((p) => p.id === pathId)?.stages.find((s) => s.id === stageId);
  return inPath ?? catalog.paths.flatMap((p) => p.stages).find((s) => s.id === stageId);
}

/** Every piece of evidence, newest first. */
export function collectEvidence(catalog: Catalog, records: LearnerRecords): Evidence[] {
  const out: Evidence[] = [];
  const lessons = new Map(catalog.lessons.map((l) => [l.id, l]));
  const problems = new Map(catalog.problems.map((p) => [p.id, p]));
  const kinds = new Map(catalog.assessments.map((a) => [a.id, a.kind]));

  for (const a of latestBy(records.quizAttempts, (r) => r.lessonId)) {
    for (const skill of lessons.get(a.lessonId)?.topics ?? []) {
      out.push({ skill, source: 'quiz', sourceId: a.lessonId, score: a.score / 100, at: a.createdAt });
    }
  }
  for (const s of latestBy(records.submissions, (r) => r.problemId)) {
    const p = problems.get(s.problemId);
    if (p) out.push({ skill: p.pattern, source: 'problem', sourceId: p.id, score: PROBLEM_POINTS[s.result], at: s.createdAt });
  }
  for (const a of latestBy(records.assessmentAttempts, (r) => r.assessmentId)) {
    const kind = kinds.get(a.assessmentId);
    if (kind !== 'diagnostic' && kind !== 'stage_gate') continue;
    for (const r of a.stageResults) {
      if (r.total === 0) continue;
      for (const skill of findStage(catalog, a.pathId, r.stageId)?.topics ?? []) {
        out.push({
          skill, source: kind === 'diagnostic' ? 'diagnostic' : 'stage_check', sourceId: a.assessmentId, stageId: r.stageId,
          score: r.score, at: a.createdAt,
        });
      }
    }
  }
  const rubrics = new Map((catalog.projects ?? []).map((p) => [p.id, p.rubric]));
  for (const a of records.projectAttempts ?? []) {
    if (a.status !== 'complete') continue;
    for (const r of rubrics.get(a.projectId) ?? []) {
      const level = a.scores[r.id];
      if (level) out.push({ skill: r.skill, source: 'project', sourceId: a.projectId, score: LEVEL_SCORE[level], at: a.completedAt ?? a.updatedAt });
    }
  }
  return out.sort((x, y) => y.at.localeCompare(x.at));
}

export function statusFor(level: number | null): SkillStatus {
  if (level === null) return 'untested';
  if (level >= STRONG_AT) return 'strong';
  if (level >= WEAK_BELOW) return 'developing';
  return 'weak';
}

/** One entry per topic in the catalog's tracks, in track order. */
export function skillLevels(catalog: Catalog, evidence: readonly Evidence[]): SkillLevel[] {
  const tracksOf = new Map<string, string[]>();
  for (const t of [...catalog.tracks, ...catalog.cs_subjects]) {
    for (const topic of t.topics) tracksOf.set(topic, [...(tracksOf.get(topic) ?? []), t.id]);
  }
  const bySkill = new Map<string, Evidence[]>();
  for (const e of evidence) bySkill.set(e.skill, [...(bySkill.get(e.skill) ?? []), e]);
  return [...tracksOf.entries()].map(([skill, trackIds]) => {
    const ev = bySkill.get(skill) ?? [];
    const level = ev.length ? ev.reduce((sum, e) => sum + e.score, 0) / ev.length : null;
    return { skill, trackIds, level, status: statusFor(level), evidence: ev };
  });
}

/** Weak skills, weakest first; ties broken by more evidence first (more certain). */
export function weakSkills(levels: readonly SkillLevel[]): SkillLevel[] {
  return levels.filter((s) => s.status === 'weak')
    .sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || b.evidence.length - a.evidence.length || a.skill.localeCompare(b.skill));
}

export interface Suggestion { kind: 'lesson' | 'problem' | 'project'; id: string; title: string }

/** Up to `limit` next steps for a skill: incomplete lessons tagged with it, then unsolved problems, then projects. */
export function suggestionsFor(
  catalog: Catalog, skill: string, completed: ReadonlySet<string>, solved: ReadonlySet<string>, limit = 3,
): Suggestion[] {
  const lessons: Suggestion[] = catalog.lessons.filter((l) => l.topics.includes(skill) && !completed.has(l.id))
    .map((l) => ({ kind: 'lesson', id: l.id, title: l.title }));
  const problems: Suggestion[] = catalog.problems.filter((p) => p.pattern === skill && !solved.has(p.id))
    .map((p) => ({ kind: 'problem', id: p.id, title: p.title }));
  const projects: Suggestion[] = (catalog.projects ?? []).filter((p) => p.skills.includes(skill))
    .map((p) => ({ kind: 'project', id: p.id, title: p.title }));
  return [...lessons, ...problems, ...projects].slice(0, limit);
}
