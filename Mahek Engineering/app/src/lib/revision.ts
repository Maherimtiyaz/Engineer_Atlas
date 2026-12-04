// Spaced revision (docs/IMPLEMENTATION_ROADMAP.md M4): something you got wrong comes back after 3 days;
// each correct review pushes it out to 7, then 21 days; one more correct review and it leaves the list.
// Any wrong answer starts the cycle again at 3 days.

export const INTERVALS_DAYS = [3, 7, 21] as const;

export interface RevisionState {
  key: string;          // `${itemType}:${itemId}`
  itemType: 'problem' | 'quiz';
  itemId: string;
  stage: number;        // index into INTERVALS_DAYS
  dueAt: string;        // ISO date-time
  updatedAt: string;
}

const DAY = 24 * 60 * 60 * 1000;

export function revisionKey(itemType: RevisionState['itemType'], itemId: string): string {
  return `${itemType}:${itemId}`;
}

/**
 * Next revision state after an attempt. Returns null when the item should not be (or no longer be) on the list.
 */
export function nextRevision(
  current: RevisionState | undefined,
  itemType: RevisionState['itemType'],
  itemId: string,
  success: boolean,
  now: Date,
): RevisionState | null {
  const base = { key: revisionKey(itemType, itemId), itemType, itemId, updatedAt: now.toISOString() };
  if (!success) return { ...base, stage: 0, dueAt: new Date(now.getTime() + INTERVALS_DAYS[0] * DAY).toISOString() };
  if (!current) return null;                       // solved first time: nothing to revise
  const stage = current.stage + 1;
  if (stage >= INTERVALS_DAYS.length) return null;  // mastered
  return { ...base, stage, dueAt: new Date(now.getTime() + INTERVALS_DAYS[stage] * DAY).toISOString() };
}

export function isDue(r: RevisionState, now: Date): boolean {
  return new Date(r.dueAt).getTime() <= now.getTime();
}
