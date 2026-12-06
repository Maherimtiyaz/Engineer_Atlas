import { db, type AssessmentAttemptRow, type ProjectAttemptRow, type QuizAttemptRow, type RevisionRow, type SubmissionRow } from './db';
import { useAsync } from './useAsync';

export interface Records {
  quizAttempts: QuizAttemptRow[];
  submissions: SubmissionRow[];
  assessmentAttempts: AssessmentAttemptRow[];
  revisions: RevisionRow[];
  projectAttempts: ProjectAttemptRow[];
}

/** Everything skill evidence and stage gates are computed from (M7). Reload by changing `key`. */
export function useRecords(key: unknown) {
  return useAsync<Records>(async () => {
    const [quizAttempts, submissions, assessmentAttempts, revisions, projectAttempts] = await Promise.all([
      db.quizAttempts.toArray(), db.submissions.toArray(), db.assessmentAttempts.toArray(), db.revisions.toArray(),
      db.projectAttempts.toArray(),
    ]);
    return { quizAttempts, submissions, assessmentAttempts, revisions, projectAttempts };
  }, [key]);
}
