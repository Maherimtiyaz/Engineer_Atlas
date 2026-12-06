import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { db } from '../lib/db';
import { newerSide, resolveConflict, syncNow, type Conflict } from '../lib/sync';
import { useServer } from '../lib/useServer';
import { useAsync } from '../lib/useAsync';
import { NoServer } from './TutorParts';
import { Card } from './ui';

const KIND_LABEL: Record<string, string> = {
  progress: 'Lesson progress', notes: 'Note', saved: 'Saved resource', quizAttempts: 'Quiz attempt',
  enrollments: 'Path enrolment', assessmentAttempts: 'Diagnostic or stage-check attempt', videoProgress: 'Watched video',
  submissions: 'Submission', revisions: 'Revision item', meta: 'Current path', projectAttempts: 'Project',
};

function describe(data: Record<string, unknown> | null): string {
  if (!data) return 'deleted';
  const when = String(data.updatedAt ?? data.createdAt ?? data.watchedAt ?? '');
  const what = data.status ?? data.result ?? data.title ?? (data.score !== undefined ? `${data.score}%` : '');
  return [what, when.slice(0, 16).replace('T', ' ')].filter(Boolean).join(', ') || 'changed';
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function SyncCard({ onSynced }: { onSynced: () => void }) {
  const [server, refresh] = useServer();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [confirmText, setConfirmText] = useState('');
  const lastSync = useAsync(() => db.meta.get('lastSync'), [msg]);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMsg('');
    try {
      setMsg(await work());
      onSynced();
    } catch (e) {
      setMsg(e instanceof ApiError || e instanceof Error ? e.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  const sync = () => run(async () => {
    const r = await syncNow(db);
    setConflicts(r.conflicts);
    return `Synced: ${r.pushed} sent, ${r.pulled} received${r.conflicts.length ? `, ${r.conflicts.length} to choose below` : ''}.`;
  });

  const resolve = (items: Array<[Conflict, 'mine' | 'server']>) => run(async () => {
    for (const [c, keep] of items) await resolveConflict(db, c, keep);
    const done = new Set(items.map(([c]) => `${c.kind}|${c.key}`));
    setConflicts((cs) => cs.filter((c) => !done.has(`${c.kind}|${c.key}`)));
    return `Kept your choice for ${items.length} item${items.length === 1 ? '' : 's'}.`;
  });

  const newer = conflicts.map((c) => [c, newerSide(c)] as const).filter(([, side]) => side !== null) as Array<[Conflict, 'mine' | 'server']>;

  return (
    <Card>
      <h2 className="text-lg font-semibold">Sync</h2>
      {server.status === 'loading' && <p className="text-muted">Checking for the Lab server…</p>}
      {server.status === 'none' && <NoServer what="Sync between browsers" />}
      {server.status === 'ready' && !server.session.signed_in && (
        <p><Link to="/tutor">Sign in</Link> to sync your progress, notes and submissions between browsers.</p>
      )}
      {server.status === 'ready' && server.session.signed_in && (
        <>
          <p className="text-sm text-muted">
            Signed in as {server.session.login}. Sync copies this browser's progress, notes, attempts and submissions to the Lab
            server and brings back changes made elsewhere. When the same item changed in two places, you choose which to keep.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => void sync()} className="rounded-lg bg-accent px-3 py-1 font-semibold text-on-accent disabled:opacity-50">Sync now</button>
            <span className="text-sm text-muted">{lastSync.status === 'ready' && lastSync.value ? `Last synced ${lastSync.value.value.slice(0, 16).replace('T', ' ')} UTC.` : 'Not synced yet.'}</span>
          </div>
          {conflicts.length > 0 && (
            <div className="mt-3">
              <h3 className="font-semibold">Changed in two places</h3>
              {newer.length > 0 && (
                <button type="button" disabled={busy} onClick={() => void resolve(newer)} className="mt-1 rounded-lg border border-line px-3 py-1 text-sm">
                  Keep the newer copy of each ({newer.length})
                </button>
              )}
              <ul className="mt-2 space-y-2">
                {conflicts.map((c) => (
                  <li key={`${c.kind}|${c.key}`} className="rounded-lg border border-line p-2 text-sm">
                    <p className="font-semibold">{KIND_LABEL[c.kind] ?? c.kind}: {c.key}</p>
                    <p>This browser: {describe(c.local)} · Server: {describe(c.server.deleted ? null : c.server.data)}</p>
                    <div className="mt-1 flex gap-2">
                      <button type="button" disabled={busy} onClick={() => void resolve([[c, 'mine']])} className="rounded-lg border border-line px-2 py-1">Keep this browser's</button>
                      <button type="button" disabled={busy} onClick={() => void resolve([[c, 'server']])} className="rounded-lg border border-line px-2 py-1">Keep the server's</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold">Your data on the server</summary>
            <div className="mt-2 space-y-2 text-sm">
              <button type="button" disabled={busy} className="rounded-lg border border-line px-3 py-1"
                onClick={() => void run(async () => {
                  const data = await api<{ exported_at: string }>('me/export');
                  download(`mahek-lab-server-export-${data.exported_at.slice(0, 10)}.json`, JSON.stringify(data, null, 1));
                  return 'Downloaded everything the server holds about you.';
                })}>Download what the server holds</button>
              <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await api('me', { method: 'DELETE', body: { confirm: confirmText } });
                  await db.syncState.clear();
                  setConfirmText('');
                  refresh();
                  return 'Your account and all its data were deleted from the server. This browser keeps its own copy.';
                });
              }}>
                <label htmlFor="delete-confirm">Type <strong>delete my data</strong> to delete your account and everything it holds on the server:</label>
                <input id="delete-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1" />
                <button type="submit" disabled={busy || confirmText !== 'delete my data'} className="rounded-lg border border-line px-3 py-1 disabled:opacity-50">Delete from the server</button>
              </form>
            </div>
          </details>
        </>
      )}
      {msg && <p role="status" className="mt-2 text-sm">{msg}</p>}
    </Card>
  );
}
