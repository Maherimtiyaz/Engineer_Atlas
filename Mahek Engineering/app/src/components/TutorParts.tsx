import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, githubLoginUrl, type SessionInfo, type TutorAnswer } from '../lib/api';

/** Turns "[1]" markers into links to the cited lesson, problem or resource. */
function withCitations(text: string, a: TutorAnswer): ReactNode[] {
  return text.split(/(\[\d+\])/g).map((part, i) => {
    const m = /^\[(\d+)\]$/.exec(part);
    const c = m ? a.citations.find((x) => x.n === Number(m[1])) : undefined;
    if (!c) return <Fragment key={i}>{part}</Fragment>;
    return c.href.startsWith('#/')
      ? <Link key={i} to={c.href.slice(1)} title={c.title}>[{c.n}]</Link>
      : <a key={i} href={c.href} target="_blank" rel="noreferrer noopener" title={c.title}>[{c.n}]</a>;
  });
}

/** The answer is model output: rendered as text (never as HTML), with fenced code blocks shown as code. */
export function TutorAnswerView({ answer }: { answer: TutorAnswer }) {
  const parts = answer.answer.split(/```[a-zA-Z]*\n?/);
  return (
    <div className="rounded-lg border border-line p-3" data-testid="tutor-answer">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
        Tutor{answer.hint_level ? ` · hint ${answer.hint_level} of 3` : answer.mode === 'solution' ? ' · full solution' : answer.mode === 'review' ? ' · project review' : ''}
      </p>
      {parts.map((p, i) => (i % 2 === 1
        ? <pre key={i} className="code my-2 whitespace-pre-wrap">{p.replace(/\n$/, '')}</pre>
        : <p key={i} className="whitespace-pre-wrap">{withCitations(p.trim(), answer)}</p>))}
      {answer.citations.length > 0 && (
        <ol className="mt-2 text-sm">
          {answer.citations.map((c) => (
            <li key={c.n}>[{c.n}] {c.href.startsWith('#/')
              ? <Link to={c.href.slice(1)}>{c.title}</Link>
              : <a href={c.href} target="_blank" rel="noreferrer noopener">{c.title}</a>} <span className="text-muted">({c.kind})</span></li>
          ))}
        </ol>
      )}
      <p className="mt-2 text-xs text-muted">{answer.label}</p>
    </div>
  );
}

export function SignIn({ session, onChange }: { session: SessionInfo; onChange: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {session.github_signin && (
        <a href={githubLoginUrl()} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent no-underline">Sign in with GitHub</a>
      )}
      {session.dev_login && (
        <button type="button" className="rounded-lg border border-line px-4 py-2"
          onClick={() => void api('auth/dev-login', { method: 'POST' }).then(onChange)}>
          Sign in (local development)
        </button>
      )}
      {!session.github_signin && !session.dev_login && <p className="text-muted">Sign-in is not configured on this server.</p>}
    </div>
  );
}

export function NoServer({ what }: { what: string }) {
  return (
    <p className="text-muted">
      {what} needs the Lab server, and this copy of the app runs without it. Your progress stays in this browser;
      use <Link to="/progress">My Progress → Export my data</Link> for backups.
    </p>
  );
}
