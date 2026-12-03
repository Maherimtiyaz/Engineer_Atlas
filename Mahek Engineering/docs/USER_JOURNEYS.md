# USER_JOURNEYS.md

One learner, intermediate level [C]. Each journey lists the screens and the data it touches.

## J1. First visit: find my real level
1. Dashboard shows "Choose a path". The learner picks **AI Engineer with Python**.
2. A short **diagnostic** (12–20 questions: concepts plus 3 small coding tasks) runs per stage.
3. The result marks stages as *known* (skippable), *gaps* (recommended lessons), or *new*.
4. The Dashboard now shows: current stage, the first gap lesson, and an estimate of the hours left.
   Data: `assessment_attempt`, `skill_evidence`, `path_enrollment`.

## J2. A normal study session (60–120 min)
1. Dashboard → **Continue**. This opens the next lesson: objectives, prerequisites (with a link back if one
   is unfinished), the explanation, and a video at its exact playlist position.
2. Code walkthrough, then a guided exercise in the editor: **Run** for visible output, **Check** to run
   the tests.
3. Independent exercise, then a 5-question quiz. A wrong answer shows why.
4. Notes are written beside the lesson and saved as the learner types.
5. Completion criteria met → the lesson is ticked, and progress for its chapter, course, stage and every
   path that contains it updates.
   Data: `lesson_progress`, `submission`, `quiz_attempt`, `note`.

## J3. Practice by pattern
Practice → DSA → *Sliding window* → problem list in difficulty order → solve in the editor → hidden
tests → result with time taken. A failed problem goes onto the **revision list**, due again in 3, 7 and
21 days. Data: `submission`, `revision_item`.

## J4. Stuck: ask the tutor (M6+)
1. From any exercise: **Ask tutor**. It receives the lesson, the learner's code, the error and the test
   results.
2. Hint level 1 (a nudge) → level 2 (where to look) → level 3 (an approach). It never pastes a full
   solution unless the learner asks to "show solution", which is recorded.
3. The answer cites the relevant lesson and resource. Data: `tutor_session`, `tutor_message`.

## J5. Watch a course
Video Courses → **CampusX: 100 Days of Machine Learning** → the videos in their original order, with
"watched" ticks. Each video links to the lessons that use it. Data: `resource_item_progress`.

## J6. Build a project
Projects → *RAG over my notes* → brief, milestones, rubric → the learner works in their own GitHub repo
and links it → self-assessment against the rubric → optional tutor review of the README and design →
**skill evidence** recorded. Data: `project_attempt`, `skill_evidence`.

## J7. Review my progress
My Progress → per path: stages done, quiz averages, problems solved per pattern, revision due, weak
skills. Export everything as JSON or Markdown at any time.

## J8. Change device (M6+)
Sign in → local data merges with the server copy (newest wins per record; conflicts are listed, never
silently dropped).
