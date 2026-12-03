import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Pill, ResourceRow } from '../components/ui';
import { lessonById, loadLesson } from '../lib/catalog';
import { db, saveLessonNote } from '../lib/db';
import { useLearner } from '../lib/learner';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';
import type { Lesson, QuizQuestion } from '../lib/types';

/** Renders HTML compiled at build time from our own Markdown with raw HTML disabled. Never use for learner text. */
function Compiled({ html, as: Tag = 'span' }: { html: string; as?: 'span' | 'p' | 'div' }) {
  return <Tag dangerouslySetInnerHTML={{ __html: html }} />;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Quiz({ lesson }: { lesson: Lesson }) {
  const questions = lesson.quiz ?? [];
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState(false);
  const score = questions.filter((q) => answers[q.id] === q.answer).length;

  async function check() {
    setChecked(true);
    await db.quizAttempts.add({
      lessonId: lesson.id,
      answers: questions.map((q) => answers[q.id] ?? -1),
      score: Math.round((100 * score) / questions.length),
      createdAt: new Date().toISOString(),
    });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void check(); }}>
      {questions.map((q: QuizQuestion, i) => (
        <fieldset key={q.id} className="mb-4 rounded-xl border border-line p-4">
          <legend className="px-1 font-medium">{i + 1}. <Compiled html={q.stem_html} /></legend>
          {q.options.map((opt, j) => (
            <label key={j} className="mt-1 flex items-start gap-2">
              <input
                type="radio"
                name={q.id}
                checked={answers[q.id] === j}
                onChange={() => { setAnswers({ ...answers, [q.id]: j }); setChecked(false); }}
                className="mt-1.5"
              />
              <Compiled html={q.options_html[j] ?? opt} />
            </label>
          ))}
          {checked && (
            <p role="status" className="mt-2 text-sm">
              {answers[q.id] === q.answer ? <strong className="text-good">Correct.</strong> : <strong>Not quite.</strong>} {q.explanation_html && <Compiled html={q.explanation_html} />}
            </p>
          )}
        </fieldset>
      ))}
      <button type="submit" disabled={Object.keys(answers).length < questions.length} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">
        Check answers
      </button>
      {checked && <p className="mt-2" role="status">Score: {score} of {questions.length}</p>}
    </form>
  );
}

function NoteBox({ lessonId, title }: { lessonId: string; title: string }) {
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('');
  const loaded = useRef(false);
  useEffect(() => {
    loaded.current = false;
    void db.notes.where('lessonId').equals(lessonId).first().then((n) => {
      setBody(n?.body ?? '');
      loaded.current = true;
    });
  }, [lessonId]);
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      void saveLessonNote(db, lessonId, title, body).then(() => setStatus('Saved in this browser'));
    }, 500);
    return () => clearTimeout(t);
  }, [body, lessonId, title]);
  return (
    <div>
      <label htmlFor="lesson-note" className="sr-only">Your notes for this lesson</label>
      <textarea
        id="lesson-note"
        value={body}
        onChange={(e) => { setBody(e.target.value); setStatus('Saving…'); }}
        rows={8}
        placeholder="Write the key ideas in your own words."
        className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm"
      />
      <p className="text-sm text-muted" role="status">{status}</p>
    </div>
  );
}

export function LessonPage() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  const lesson = useAsync(() => loadLesson(id), [id]);
  const { done, skipped, completed, setStatus } = useLearner();
  if (cat.status === 'loading' || lesson.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (lesson.status === 'error') return <ErrorBox error={lesson.error} />;
  const c = cat.value;
  const l = lesson.value;
  const summary = lessonById(c, l.id);
  const course = c.courses.find((x) => x.id === summary?.course);
  const isDone = done.has(l.id);
  const isSkipped = skipped.has(l.id);
  const missingPrereqs = (l.prerequisites ?? []).filter((p) => !completed.has(p));

  return (
    <article>
      <PageHeader eyebrow={course?.title} title={l.title} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {l.est_min && <Pill>About {l.est_min} min</Pill>}
        {l.topics.map((t) => <Pill key={t}>{t}</Pill>)}
        {isDone && <Pill>Done</Pill>}
        {isSkipped && <Pill>Skipped as known</Pill>}
      </div>

      {missingPrereqs.length > 0 && (
        <Card className="mb-4">
          <p className="font-semibold">Do these first:</p>
          <ul>{missingPrereqs.map((p) => <li key={p}><Link to={`/lessons/${p}`}>{lessonById(c, p)?.title ?? p}</Link></li>)}</ul>
        </Card>
      )}

      {/* The 12-part template (docs/CURRICULUM_ARCHITECTURE.md §6), in order. Parts the lesson marks
          not_applicable are absent from its data and are not shown. */}
      <Section title="1. You will be able to">
        <ul className="list-disc pl-6">{l.objectives_html.map((o) => <li key={o}><Compiled html={o} /></li>)}</ul>
      </Section>

      <Section title="2. Before you start">
        {(l.prerequisites ?? []).length === 0 ? <p className="text-muted">No earlier lessons needed.</p> : (
          <ul className="list-disc pl-6">
            {l.prerequisites.map((p) => (
              <li key={p}>
                <Link to={`/lessons/${p}`}>{lessonById(c, p)?.title ?? p}</Link>
                {completed.has(p) ? <span className="text-sm text-muted"> · complete</span> : <strong className="text-sm"> · do this first</strong>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="3. Explanation"><div className="prose max-w-3xl"><Compiled as="div" html={l.explanation_html} /></div></Section>

      {l.real_world_html && <Section title="4. Where this matters"><Compiled as="p" html={l.real_world_html} /></Section>}

      {l.visual && (
        <Section title="5. Picture it">
          <figure>
            <pre className="code" role="img" aria-label={l.visual_alt}>{l.visual}</pre>
            {l.visual_caption_html && <figcaption className="mt-1 text-sm text-muted"><Compiled html={l.visual_caption_html} /></figcaption>}
          </figure>
        </Section>
      )}

      {l.references && l.references.length > 0 && (
        <Section title="6. Watch or read">
          <ul>
            {l.references.map((ref) => {
              const r = c.resources.find((x) => x.id === ref.resource);
              return r ? <ResourceRow key={ref.resource} resource={r} catalog={c} note={ref.note} /> : null;
            })}
          </ul>
        </Section>
      )}

      {l.walkthrough && <Section title="7. Code walkthrough"><pre className="code"><code>{l.walkthrough}</code></pre></Section>}
      {l.guided_exercise_html && <Section title="8. Guided exercise"><Compiled as="p" html={l.guided_exercise_html} /><p className="text-sm text-muted">The in-browser editor arrives in M5. Use your local Python for now.</p></Section>}
      {l.independent_exercise_html && <Section title="9. Independent exercise"><Compiled as="p" html={l.independent_exercise_html} /></Section>}
      {l.quiz && l.quiz.length > 0 && <Section title="10. Quiz"><Quiz lesson={l} /></Section>}
      {l.assignment_html && <Section title="11. Practical assignment"><Compiled as="p" html={l.assignment_html} /></Section>}

      <Section title="My notes"><NoteBox lessonId={l.id} title={l.title} /></Section>

      <Section title="12. Finish">
        <p className="text-muted">Done when: {l.completion_html ? <Compiled html={l.completion_html} /> : l.completion}</p>
        {isSkipped && (
          <p className="text-sm text-muted">You skipped this lesson because your diagnostic marked its stage as Known.
            {' '}<button type="button" className="underline" onClick={() => void setStatus(l.id, 'in_progress')}>Undo the skip</button></p>
        )}
        <button
          type="button"
          onClick={() => void setStatus(l.id, isDone ? 'in_progress' : 'done')}
          className={`mt-2 rounded-lg px-4 py-2 font-semibold ${isDone ? 'border border-line' : 'bg-accent text-on-accent'}`}
        >
          {isDone ? 'Mark as not done' : 'Mark lesson as done'}
        </button>
      </Section>
    </article>
  );
}
