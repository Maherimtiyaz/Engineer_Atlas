import { useState } from 'react';
import { correctSet, isCorrect, isMulti, scorePercent } from '../lib/quiz';
import type { QuizQuestion } from '../lib/types';

/** HTML compiled at build time from our own Markdown with raw HTML disabled. */
function Compiled({ html }: { html: string }) {
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * A conceptual quiz: single-answer questions use radio buttons, multi-select ones use checkboxes. Graded
 * all-or-nothing per question; each answer shows its explanation after checking.
 */
export function QuizForm({ questions, onChecked }: {
  questions: QuizQuestion[];
  onChecked: (answers: number[][], percent: number) => Promise<void> | void;
}) {
  const [chosen, setChosen] = useState<Record<string, number[]>>({});
  const [checked, setChecked] = useState(false);
  const answeredAll = questions.every((q) => (chosen[q.id]?.length ?? 0) > 0);
  const correct = questions.filter((q) => isCorrect(q, chosen[q.id])).length;

  function pick(q: QuizQuestion, j: number) {
    setChecked(false);
    setChosen((prev) => {
      const cur = prev[q.id] ?? [];
      const next = isMulti(q) ? (cur.includes(j) ? cur.filter((x) => x !== j) : [...cur, j].sort()) : [j];
      return { ...prev, [q.id]: next };
    });
  }

  async function check() {
    // Save first, then show the result, so the attempt (and any revision item) is stored before feedback appears.
    await onChecked(questions.map((q) => chosen[q.id] ?? []), scorePercent(questions, chosen));
    setChecked(true);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void check(); }}>
      {questions.map((q, i) => (
        <fieldset key={q.id} className="mb-4 rounded-xl border border-line p-4">
          <legend className="px-1 font-medium">
            {i + 1}. <Compiled html={q.stem_html} />
            {isMulti(q) && <span className="ml-1 text-sm font-normal text-muted">(select all that apply)</span>}
          </legend>
          {q.options.map((opt, j) => (
            <label key={j} className="mt-1 flex items-start gap-2">
              <input
                type={isMulti(q) ? 'checkbox' : 'radio'}
                name={q.id}
                checked={(chosen[q.id] ?? []).includes(j)}
                onChange={() => pick(q, j)}
                className="mt-1.5"
              />
              <Compiled html={q.options_html[j] ?? opt} />
            </label>
          ))}
          {checked && (
            <p role="status" className="mt-2 text-sm">
              {isCorrect(q, chosen[q.id]) ? <strong className="text-good">Correct.</strong> : (
                <strong>Not quite{isMulti(q) ? ` (the answer is ${correctSet(q).length} options)` : ''}.</strong>
              )}{' '}
              {q.explanation_html && <Compiled html={q.explanation_html} />}
            </p>
          )}
        </fieldset>
      ))}
      <button type="submit" disabled={!answeredAll} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">
        Check answers
      </button>
      {checked && <p className="mt-2" role="status">Score: {correct} of {questions.length}</p>}
    </form>
  );
}
