import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, Loading, PageHeader } from '../components/ui';
import { NoServer, SignIn, TutorAnswerView } from '../components/TutorParts';
import { api, ApiError, askTutor, tutorStatus, type TutorAnswer, type TutorStatus } from '../lib/api';
import { lessonById } from '../lib/catalog';
import { useCatalog } from '../lib/useCatalog';
import { useServer } from '../lib/useServer';

const SIGNIN_MESSAGE: Record<string, string> = {
  ok: 'You are signed in.',
  denied: 'That GitHub account is not allowed to use this Lab.',
  failed: 'Sign-in did not complete. Try again.',
};

interface Turn { question: string; answer?: TutorAnswer; error?: string }

export function Tutor() {
  const [params] = useSearchParams();
  const lessonId = params.get('lesson') ?? undefined;
  const signin = params.get('signin');
  const cat = useCatalog();
  const [server, refresh] = useServer();
  const [status, setStatus] = useState<TutorStatus | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const last = useRef<HTMLDivElement>(null);
  const signedIn = server.status === 'ready' && server.session.signed_in;

  useEffect(() => {
    if (signedIn) void tutorStatus().then(setStatus).catch(() => setStatus(null));
  }, [signedIn, turns.length]);
  // Braces matter: newer browsers return a Promise from scrollIntoView, and React treats a returned value as cleanup.
  useEffect(() => { last.current?.scrollIntoView({ block: 'nearest' }); }, [turns]);

  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setQuestion('');
    setTurns((t) => [...t, { question: q }]);
    const history = turns.flatMap((t) => [{ role: 'learner' as const, text: t.question },
      ...(t.answer ? [{ role: 'tutor' as const, text: t.answer.answer }] : [])]).slice(-10);
    try {
      const answer = await askTutor({ message: q, lesson_id: lessonId, history });
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, answer } : x)));
    } catch (e) {
      const error = e instanceof ApiError ? e.message : 'Something went wrong.';
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error } : x)));
    } finally {
      setBusy(false);
    }
  }

  const lesson = lessonId && cat.status === 'ready' ? lessonById(cat.value, lessonId) : undefined;
  return (
    <>
      <PageHeader eyebrow="AI Tutor" title="AI tutor"
        lede="Ask about a lesson or your code. The tutor cites the Lab's own lessons and resources, gives hints in three levels on problem pages, and shows a full solution only when you ask for one." />
      {signin && SIGNIN_MESSAGE[signin] && <p role="status" className="mb-4">{SIGNIN_MESSAGE[signin]}</p>}
      {server.status === 'loading' && <Loading />}
      {server.status === 'none' && <Card><NoServer what="The tutor" /></Card>}
      {server.status === 'ready' && !signedIn && (
        <Card>
          <p className="mb-3">Sign in to use the tutor. Your questions go to the Lab server, which calls the model; no API key is ever in your browser.</p>
          <SignIn session={server.session} onChange={refresh} />
        </Card>
      )}
      {server.status === 'ready' && signedIn && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
            <span>Signed in as {server.session.login}.</span>
            {status && (status.available
              ? <span>Model {status.model}; this month ${status.budget.spent_usd.toFixed(2)} of ${status.budget.cap_usd.toFixed(2)} used.</span>
              : <span>The tutor is not configured on this server.</span>)}
            <button type="button" className="rounded-lg border border-line px-3 py-1"
              onClick={() => void api('auth/logout', { method: 'POST' }).then(refresh)}>Sign out</button>
          </div>
          {lesson && <p>Asking about the lesson <Link to={`/lessons/${lesson.id}`}>{lesson.title}</Link>.</p>}
          <section aria-label="Conversation" className="space-y-3">
            {turns.map((t, i) => (
              <div key={i} className="space-y-2">
                <p className="rounded-lg border border-line bg-surface p-3"><span className="sr-only">You asked: </span>{t.question}</p>
                {t.answer && <TutorAnswerView answer={t.answer} />}
                {t.error && <p role="alert">{t.error}</p>}
              </div>
            ))}
            {busy && <p role="status" className="text-muted">The tutor is thinking…</p>}
            <div ref={last} />
          </section>
          <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="space-y-2">
            <label htmlFor="tutor-q" className="block font-semibold">Your question</label>
            <textarea id="tutor-q" value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} maxLength={4000}
              className="w-full rounded-lg border border-line bg-bg p-2"
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void ask(); } }} />
            <button type="submit" disabled={busy || !question.trim()} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">Ask</button>
          </form>
        </div>
      )}
    </>
  );
}
