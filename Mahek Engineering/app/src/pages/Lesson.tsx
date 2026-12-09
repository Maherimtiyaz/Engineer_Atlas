import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Pill, ResourceRow } from '../components/ui';
import { lessonById, loadLesson } from '../lib/catalog';
import { QuizForm } from '../components/QuizForm';
import { db, QUIZ_PASS, recordQuizAttempt, saveLessonNote } from '../lib/db';
import { useLearner } from '../lib/learner';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';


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
        {course?.level === 'advanced' && <Pill>Advanced</Pill>}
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

      <Section title="3. Explanation"><div className="prose max-w-3xl"><Compiled as="div" html={l.explanation_html} /></div>
        <p className="mt-2 text-sm"><Link to={`/tutor?lesson=${encodeURIComponent(l.id)}`}>Ask the AI tutor about this lesson</Link></p>
      </Section>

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
      {l.guided_exercise_html && <Section title="8. Guided exercise"><Compiled as="p" html={l.guided_exercise_html} /><p className="text-sm text-muted">Use your local Python for this one; the in-browser editor is on the Practice problems.</p></Section>}
      {l.independent_exercise_html && <Section title="9. Independent exercise"><Compiled as="p" html={l.independent_exercise_html} /></Section>}
      {l.quiz && l.quiz.length > 0 && (
        <Section title="10. Quiz">
          <QuizForm questions={l.quiz} onChecked={(answers, percent) => recordQuizAttempt(db, l.id, answers, percent)} />
          <p className="mt-2 text-sm text-muted">Under {QUIZ_PASS}% puts this quiz on your revision list (3, 7, then 21 days).</p>
        </Section>
      )}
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
