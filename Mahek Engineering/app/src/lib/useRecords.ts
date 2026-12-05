import { db, type AssessmentAttemptRow, type QuizAttemptRow, type RevisionRow, type SubmissionRow } from './db';
import { useAsync } from './useAsync';

export interface Records {
  quizAttempts: QuizAttemptRow[];
  submissions: SubmissionRow[];
  assessmentAttempts: AssessmentAttemptRow[];
  revisions: RevisionRow[];
}

/** Everything skill evidence and stage gates are computed from (M7). Reload by changing `key`. */
export function useRecords(key: unknown) {
  return useAsync<Records>(async () => {
    const [quizAttempts, submissions, assessmentAttempts, revisions] = await Promise.all([
      db.quizAttempts.toArray(), db.submissions.toArray(), db.assessmentAttempts.toArray(), db.revisions.toArray(),
    ]);
    return { quizAttempts, submissions, assessmentAttempts, revisions };
  }, [key]);
}
