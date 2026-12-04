import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader } from '../components/ui';
import { loadAssessment } from '../lib/catalog';
import { db } from '../lib/db';
import { scoreDiagnostic, type CodingRating } from '../lib/diagnostic';
import { useLearner } from '../lib/learner';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';

/** HTML compiled at build time from our own Markdown with raw HTML disabled. */
function Compiled({ html }: { html: string }) {
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

const RATINGS: Array<[CodingRating, string]> = [['solved', 'Solved'], ['partly', 'Partly'], ['not_yet', 'Not yet']];

export function DiagnosticPage() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  const path = cat.status === 'ready' ? cat.value.paths.find((p) => p.id === id) : undefined;
  const assessment = useAsync(() => (path?.diagnostic ? loadAssessment(path.diagnostic) : Promise.resolve(null)), [path?.diagnostic]);
  const { enrollPath, refresh } = useLearner();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [coding, setCoding] = useState<Record<string, CodingRating>>({});

  if (cat.status === 'loading' || assessment.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (assessment.status === 'error') return <ErrorBox error={assessment.error} />;
  if (!path) return <ErrorBox error={new Error('No such path.')} />;
  const a = assessment.value;
  if (!a) return <ErrorBox error={new Error('This path has no diagnostic yet.')} />;

  const stageTitle = (sid: string) => path.stages.find((s) => s.id === sid)?.title ?? sid;
  const answered = Object.keys(answers).length;

  async function submit() {
    if (!path || !a) return;
    const stageResults = scoreDiagnostic(path, a, answers, coding);
    await enrollPath(path.id);
    await db.assessmentAttempts.add({
      assessmentId: a.id, pathId: path.id, answers, coding, stageResults, createdAt: new Date().toISOString(),
    });
    await refresh();
    navigate(`/paths/${path.id}?diagnostic=done`);
  }

  // Group items by stage so the learner sees what each block is testing.
  const stages = path.stages.filter((s) => a.questions.some((q) => q.stage === s.id) || a.coding.some((c) => c.stage === s.id));

  return (
    <>
      <PageHeader eyebrow="Diagnostic" title={a.title} lede={a.intro_html ? <Compiled html={a.intro_html} /> : undefined} />
      <p className="mb-6 text-muted">
        {a.questions.length} questions and {a.coding.length} coding tasks. Coding tasks are solved in your own editor and
        rated by you against the "solved when" line (automatic checking arrives with the in-browser editor in M5).
      </p>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-6">
        {stages.map((s) => (
          <section key={s.id} aria-labelledby={`h-${s.id}`}>
            <h2 id={`h-${s.id}`} className="mb-2 text-xl font-semibold">{stageTitle(s.id)}</h2>
            {a.questions.filter((q) => q.stage === s.id).map((q) => (
              <fieldset key={q.id} className="mb-3 rounded-xl border border-line p-4">
                <legend className="px-1 font-medium"><Compiled html={q.stem_html} /></legend>
                {q.options_html.map((opt, j) => (
                  <label key={j} className="mt-1 flex items-start gap-2">
                    <input
                      type={q.answers ? 'checkbox' : 'radio'}
                      name={q.id}
                      checked={(answers[q.id] ?? []).includes(j)}
                      onChange={() => setAnswers((prev) => {
                        const cur = prev[q.id] ?? [];
                        return { ...prev, [q.id]: q.answers ? (cur.includes(j) ? cur.filter((x) => x !== j) : [...cur, j]) : [j] };
                      })}
                      className="mt-1.5"
                    />
                    <Compiled html={opt} />
                  </label>
                ))}
              </fieldset>
            ))}
            {a.coding.filter((c) => c.stage === s.id).map((c) => (
              <Card key={c.id} className="mb-3">
                <h3 className="font-semibold">Coding task: {c.title}</h3>
                <p className="mt-1"><Compiled html={c.prompt_html} /></p>
                <p className="mt-2 text-sm text-muted"><strong>Solved when:</strong> <Compiled html={c.solved_when_html} /></p>
                <fieldset className="mt-3">
                  <legend className="text-sm font-medium">How did it go?</legend>
                  <div className="mt-1 flex flex-wrap gap-4">
                    {RATINGS.map(([value, label]) => (
                      <label key={value} className="flex items-center gap-2">
                        <input type="radio" name={c.id} checked={coding[c.id] === value} onChange={() => setCoding({ ...coding, [c.id]: value })} />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </Card>
            ))}
          </section>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent">See my results</button>
          <span className="text-sm text-muted">{answered} of {a.questions.length} answered. Unanswered questions count as not known.</span>
          <Link to={`/paths/${path.id}`} className="text-sm">Cancel</Link>
        </div>
      </form>
    </>
  );
}
