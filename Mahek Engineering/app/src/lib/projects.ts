import type { ProjectAttemptRow } from './db';
import type { Project, RubricLevel } from './types';

// Projects (docs/IMPLEMENTATION_ROADMAP.md M8). The learner works in their own repository and records progress
// here: milestones ticked, a self-assessment against the rubric, a reflection and the repository link.

export const RUBRIC_LEVELS: readonly RubricLevel[] = ['Not yet', 'Partly', 'Meets', 'Exceeds'];

/** Skill evidence per rubric level. "Meets" is the bar for a strong skill (0.8, skills.ts STRONG_AT). */
export const LEVEL_SCORE: Record<RubricLevel, number> = { 'Not yet': 0, Partly: 0.5, Meets: 0.8, Exceeds: 1 };

/**
 * A repository link the app will show and store: an absolute https URL. Anything else (javascript:, http:,
 * relative paths) is refused, because the link is rendered on the page.
 */
export function validRepoUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function newAttempt(projectId: string, now: Date): ProjectAttemptRow {
  const t = now.toISOString();
  return { projectId, status: 'in_progress', repoUrl: '', milestones: {}, scores: {}, reflection: '', startedAt: t, updatedAt: t, version: 1 };
}

/** What is still missing before the project can be marked complete. Empty means it can be. */
export function missingForCompletion(project: Project, a: ProjectAttemptRow): string[] {
  const missing: string[] = [];
  const open = project.milestones.filter((m) => !a.milestones[m.id]).length;
  if (open) missing.push(`${open} milestone${open === 1 ? '' : 's'} not ticked`);
  const unscored = project.rubric.filter((r) => !a.scores[r.id]).length;
  if (unscored) missing.push(`${unscored} rubric criteri${unscored === 1 ? 'on' : 'a'} not self-assessed`);
  if (!validRepoUrl(a.repoUrl)) missing.push('a repository link (https)');
  return missing;
}

/** A changed copy of an attempt, with updatedAt and version moved on. Reopening clears completedAt. */
export function updateAttempt(a: ProjectAttemptRow, change: Partial<ProjectAttemptRow>, now: Date): ProjectAttemptRow {
  const next = { ...a, ...change, updatedAt: now.toISOString(), version: a.version + 1 };
  if (next.status === 'complete' && !next.completedAt) next.completedAt = now.toISOString();
  if (next.status !== 'complete') delete next.completedAt;
  return next;
}
