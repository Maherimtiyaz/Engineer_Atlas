// Shapes of the JSON compiled by tools/labcontent. Keep in sync with tools/labcontent/compile.py.

export interface Track { id: string; title: string; topics: string[] }
export interface CsSubject extends Track { resources: string[]; course?: string }
export interface Provider { id: string; name: string; url: string; kind: string }

export type FreeStatus = 'free' | 'free_account' | 'free_audit' | 'freemium' | 'paid';

export interface Resource {
  id: string;
  title: string;
  provider: string;
  type: 'playlist' | 'video' | 'doc' | 'course' | 'book' | 'lab' | 'repo';
  url: string;
  subject: string;
  difficulty: string;
  language: 'en' | 'hi';
  free_status: FreeStatus;
  prerequisites?: string[];
  item_count?: number;
  last_verified: string;
  free_confirmed: boolean;
  access_caveats?: string;
  quality_note: string;
  link_status?: 'ok' | 'broken' | 'blocked' | 'error' | 'owner_mismatch' | 'unchecked';
  items_fetched?: string;
}

export interface PlaylistItem { position: number; video_id: string; title: string; available: boolean }
export interface Playlist { resource: string; playlist_id: string; fetched: string; item_count: number; items: PlaylistItem[] }

export interface Chapter { id: string; title: string; lessons: string[] }
export interface Course { id: string; title: string; track: string; level?: string; summary: string; chapters: Chapter[] }

export interface StageItem { type: 'lesson' | 'course' | 'chapter' | 'project'; ref: string }
export interface Stage {
  id: string; title: string; topics?: string[]; planned?: boolean; capstone?: boolean; items?: StageItem[];
  /** M7: the stage_gate assessment that must be passed for the stage to be complete. */
  gate?: string;
}
export interface LearningPath { id: string; title: string; summary?: string; diagnostic?: string; stages: Stage[] }

export interface LessonSummary {
  id: string;
  title: string;
  type: string;
  track: string;
  topics: string[];
  est_min?: number;
  prerequisites: string[];
  course: string;
  chapter: string;
}

export interface Catalog {
  schema_version: number;
  tracks: Track[];
  cs_subjects: CsSubject[];
  providers: Provider[];
  resources: Resource[];
  courses: Course[];
  paths: LearningPath[];
  lessons: LessonSummary[];
  assessments: AssessmentSummary[];
  problems: ProblemSummary[];
  sheets: Sheet[];
  /** M8. Older compiled content has none. */
  projects?: ProjectSummary[];
}

// ---- Projects (M8) -------------------------------------------------------------------------------------
export type RubricLevel = 'Not yet' | 'Partly' | 'Meets' | 'Exceeds';
export interface RubricCriterionSummary { id: string; criterion: string; skill: string }
export interface ProjectSummary {
  id: string; title: string; category: string; capstone: boolean; level: string; est_hours: number; summary: string;
  skills: string[]; milestones: string[]; rubric: RubricCriterionSummary[];
}
export interface Milestone { id: string; title: string; tasks: string[]; done_when: string; title_html: string; tasks_html: string[]; done_when_html: string }
export interface RubricCriterion extends RubricCriterionSummary { levels: Record<RubricLevel, string>; levels_html: Record<RubricLevel, string> }
export interface Project extends Omit<ProjectSummary, 'milestones' | 'rubric'> {
  brief_html: string; summary_html: string; resources?: string[]; prerequisites?: string[];
  milestones: Milestone[]; rubric: RubricCriterion[]; stretch_html: string[];
}

export type Difficulty = 'easy' | 'medium' | 'hard';
export interface ProblemSummary { id: string; kind: 'solve' | 'debug'; title: string; pattern: string; difficulty: Difficulty }
export interface Sheet { id: string; title: string; description?: string; problems: string[] }
export interface ProblemTest { args: unknown[]; expected: unknown; visible: boolean }
export interface Problem extends ProblemSummary {
  function: string;
  helpers?: 'linked_list' | 'binary_tree';
  compare?: 'exact' | 'unordered' | 'unordered_nested' | 'float';
  statement_html: string;
  starter: string;
  hints_html: string[];
  complexity: string;
  time_limit_ms: number;
  visible_tests: ProblemTest[];
  hidden_test_count: number;
  test_file_name: string;
  test_file: string;
  /** Every case, for in-browser Check; hidden ones are shown only as pass/fail. */
  check_tests: ProblemTest[];
}

/** M7: what passing a stage gate takes. min_score: fraction of the gate's questions; min_problems_solved: the stage's
 * solve problems (pattern is a stage topic) with a passing submission. */
export interface PassRule { min_score?: number; min_problems_solved?: number }
/** `path` is '' for stage gates: one gate can serve stages in several paths. */
export interface AssessmentSummary {
  id: string; kind: 'diagnostic' | 'stage_gate' | 'mock'; path: string; title: string; questions: number; coding: number;
  pass_rule?: PassRule;
}

/** Diagnostic questions name a stage; stage-gate questions do not. */
export interface AssessmentQuestion extends QuizQuestion { stage?: string }
export interface CodingTask {
  id: string; stage: string; title?: string; prompt: string; solved_when: string;
  prompt_html: string; solved_when_html: string;
}
export interface Assessment extends Omit<AssessmentSummary, 'questions' | 'coding'> {
  intro?: string;
  intro_html?: string;
  questions: AssessmentQuestion[];
  coding: CodingTask[];
}

export interface QuizQuestion {
  id: string; stem: string; options: string[]; explanation?: string;
  /** Single-answer questions have `answer`; multi-select questions have `answers`. */
  answer?: number; answers?: number[];
  // Compiled from Markdown at build time with raw HTML disabled (tools/labcontent/compile.py).
  stem_html: string; options_html: string[]; explanation_html?: string;
}
export interface LessonReference { resource: string; role?: string; note?: string }

export interface Lesson extends Omit<LessonSummary, 'course' | 'chapter'> {
  objectives: string[];
  real_world?: string;
  references?: LessonReference[];
  walkthrough?: string;
  guided_exercise?: string;
  independent_exercise?: string;
  quiz?: QuizQuestion[];
  assignment?: string;
  completion: string;
  review_by?: string;
  visual?: string;
  visual_alt?: string;
  visual_caption?: string;
  visual_caption_html?: string;
  not_applicable?: string[];
  explanation_html: string;
  // Inline Markdown compiled at build time with raw HTML disabled.
  objectives_html: string[];
  real_world_html?: string;
  guided_exercise_html?: string;
  independent_exercise_html?: string;
  assignment_html?: string;
  completion_html?: string;
}

export interface SearchDoc { id: string; kind: 'lesson' | 'resource' | 'topic' | 'path' | 'problem' | 'project'; title: string; text: string; href: string }
