import type { QuizQuestion } from '../lib/types';

/** HTML compiled at build time from our own Markdown with raw HTML disabled. */
export function Compiled({ html }: { html: string }) {
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** One multiple-choice question: radio buttons, or checkboxes for multi-select. Used by diagnostics and stage checks. */
export function QuestionField({ q, chosen, onChange }: { q: QuizQuestion; chosen: number[]; onChange: (next: number[]) => void }) {
  const multi = !!q.answers;
  return (
    <fieldset className="mb-3 rounded-xl border border-line p-4">
      <legend className="px-1 font-medium"><Compiled html={q.stem_html} /></legend>
      {q.options_html.map((opt, j) => (
        <label key={j} className="mt-1 flex items-start gap-2">
          <input
            type={multi ? 'checkbox' : 'radio'}
            name={q.id}
            checked={chosen.includes(j)}
            onChange={() => onChange(multi ? (chosen.includes(j) ? chosen.filter((x) => x !== j) : [...chosen, j]) : [j])}
            className="mt-1.5"
          />
          <Compiled html={opt} />
        </label>
      ))}
    </fieldset>
  );
}
