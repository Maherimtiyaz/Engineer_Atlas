// Sync of this browser's data with the Lab server (M6), with conflicts listed instead of overwritten.
//
// Every syncable row becomes a record (kind, key, data). `syncState` remembers, per record, the server version
// and a hash of the data as it was at the last sync. On each sync:
//   - changed only on the server  → copied into this browser;
//   - changed only here           → pushed, with the version last seen;
//   - changed on both, same data  → nothing to do;
//   - changed on both, different  → a conflict, shown to the learner, who picks which copy to keep.
// Attempts and submissions use a natural key (what + when), because their local numeric ids differ per browser.

import type { Table } from 'dexie';
import { api } from './api';
import type { LabDB } from './db';

export type SyncKind = 'progress' | 'notes' | 'saved' | 'quizAttempts' | 'enrollments' | 'assessmentAttempts'
  | 'videoProgress' | 'submissions' | 'revisions' | 'meta' | 'projectAttempts';

type Row = Record<string, unknown>;
interface KindDef { key: (r: Row) => string; autoId: boolean; include?: (r: Row) => boolean }

export const KINDS: Record<SyncKind, KindDef> = {
  progress: { key: (r) => String(r.lessonId), autoId: false },
  notes: { key: (r) => String(r.id), autoId: false },
  saved: { key: (r) => String(r.resourceId), autoId: false },
  quizAttempts: { key: (r) => `${r.lessonId}|${r.createdAt}`, autoId: true },
  enrollments: { key: (r) => String(r.pathId), autoId: false },
  assessmentAttempts: { key: (r) => `${r.assessmentId}|${r.createdAt}`, autoId: true },
  videoProgress: { key: (r) => String(r.key), autoId: false },
  submissions: { key: (r) => `${r.problemId}|${r.createdAt}`, autoId: true },
  revisions: { key: (r) => String(r.key), autoId: false },
  meta: { key: (r) => String(r.key), autoId: false, include: (r) => r.key === 'currentPath' },
  projectAttempts: { key: (r) => String(r.projectId), autoId: false },
};
const KIND_NAMES = Object.keys(KINDS) as SyncKind[];

export const recordId = (kind: string, key: string) => `${kind}\u0000${key}`;
export const DELETED = 'deleted';

/** JSON with sorted keys, so the same data always gives the same text. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Row;
    return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export async function hashOf(data: Row | null): Promise<string> {
  if (data === null) return DELETED;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(data)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---- the pure decision -----------------------------------------------------------------------------------

export interface LocalRec { kind: SyncKind; key: string; data: Row; hash: string }
export interface ServerRec { kind: SyncKind; key: string; data: Row | null; deleted: boolean; version: number; updated_at: string; hash: string }
export interface BaseRec { id: string; version: number; hash: string }
export interface Conflict { kind: SyncKind; key: string; local: Row | null; server: ServerRec }
export interface Plan {
  apply: ServerRec[]; // copy the server's record into this browser
  push: Array<{ kind: SyncKind; key: string; base_version: number; data: Row | null; hash: string }>;
  conflicts: Conflict[];
  synced: BaseRec[]; // already the same on both sides: just remember it
}

export function planSync(local: Map<string, LocalRec>, server: Map<string, ServerRec>, base: Map<string, BaseRec>): Plan {
  const plan: Plan = { apply: [], push: [], conflicts: [], synced: [] };
  const ids = new Set([...local.keys(), ...server.keys(), ...base.keys()]);
  for (const id of ids) {
    const l = local.get(id);
    const s = server.get(id);
    const b = base.get(id);
    const lHash = l?.hash ?? DELETED;
    const sHash = s ? (s.deleted ? DELETED : s.hash) : undefined;
    const localChanged = b ? lHash !== b.hash : lHash !== DELETED;
    const serverChanged = s !== undefined && (!b || s.version !== b.version);
    if (!localChanged && !serverChanged) continue;
    if (serverChanged && !localChanged) {
      if (sHash !== lHash) plan.apply.push(s!);
      plan.synced.push({ id, version: s!.version, hash: sHash! });
    } else if (localChanged && !serverChanged) {
      const [kind, key] = l ? [l.kind, l.key] : (id.split('\u0000') as [SyncKind, string]);
      if (!l && !s) continue; // created and deleted here between syncs: nothing to tell the server
      plan.push.push({ kind, key, base_version: s?.version ?? b?.version ?? 0, data: l?.data ?? null, hash: lHash });
    } else if (sHash === lHash) {
      plan.synced.push({ id, version: s!.version, hash: sHash });
    } else {
      plan.conflicts.push({ kind: s!.kind, key: s!.key, local: l?.data ?? null, server: s! });
    }
  }
  return plan;
}

// ---- reading and writing this browser's tables --------------------------------------------------------------

function tableOf(d: LabDB, kind: SyncKind): Table<Row, unknown> {
  return d.table(kind) as unknown as Table<Row, unknown>;
}

function strip(kind: SyncKind, row: Row): Row {
  if (!KINDS[kind].autoId) return row;
  const rest = { ...row };
  delete rest.id;
  return rest;
}

export async function readLocal(d: LabDB): Promise<Map<string, LocalRec>> {
  const out = new Map<string, LocalRec>();
  for (const kind of KIND_NAMES) {
    for (const row of await tableOf(d, kind).toArray()) {
      if (KINDS[kind].include && !KINDS[kind].include!(row)) continue;
      const data = strip(kind, row);
      const key = KINDS[kind].key(data);
      out.set(recordId(kind, key), { kind, key, data, hash: await hashOf(data) });
    }
  }
  return out;
}

async function findLocal(d: LabDB, kind: SyncKind, key: string): Promise<Row | undefined> {
  return tableOf(d, kind).filter((r) => KINDS[kind].key(strip(kind, r)) === key).first();
}

/** Write the server's copy of a record into this browser (or delete it). */
export async function applyServer(d: LabDB, rec: ServerRec): Promise<void> {
  const table = tableOf(d, rec.kind);
  const existing = await findLocal(d, rec.kind, rec.key);
  if (rec.deleted || rec.data === null) {
    if (existing) await table.delete((KINDS[rec.kind].autoId ? existing.id : KINDS[rec.kind].key(existing)) as never);
    return;
  }
  // Always a copy: Dexie writes a generated id back onto the object it is given.
  await table.put(KINDS[rec.kind].autoId && existing ? { ...rec.data, id: existing.id } : { ...rec.data });
}

// ---- one sync run ---------------------------------------------------------------------------------------

interface ServerRow { kind: SyncKind; key: string; data: Row | null; deleted: boolean; version: number; updated_at: string }
type PushResult = { kind: SyncKind; key: string; status: 'ok'; version: number }
  | { kind: SyncKind; key: string; status: 'conflict'; server: ServerRow };

async function withHash(r: ServerRow): Promise<ServerRec> {
  return { ...r, hash: r.deleted ? DELETED : await hashOf(r.data) };
}

export interface SyncReport { pulled: number; pushed: number; conflicts: Conflict[]; at: string }

export async function syncNow(d: LabDB): Promise<SyncReport> {
  const [local, pulled, baseRows] = await Promise.all([
    readLocal(d), api<{ records: ServerRow[] }>('sync'), d.syncState.toArray(),
  ]);
  const server = new Map<string, ServerRec>();
  for (const r of pulled.records) {
    if (r.kind in KINDS) server.set(recordId(r.kind, r.key), await withHash(r));
  }
  const plan = planSync(local, server, new Map(baseRows.map((b) => [b.id, b])));
  const tables = [...KIND_NAMES.map((k) => d.table(k)), d.syncState];
  await d.transaction('rw', tables, async () => {
    for (const rec of plan.apply) await applyServer(d, rec);
    await d.syncState.bulkPut(plan.synced);
  });
  const conflicts = [...plan.conflicts];
  let pushed = 0;
  for (let i = 0; i < plan.push.length; i += 400) {
    const batch = plan.push.slice(i, i + 400);
    const { results } = await api<{ results: PushResult[] }>('sync', {
      method: 'POST', body: { changes: batch.map(({ kind, key, base_version, data }) => ({ kind, key, base_version, data })) },
    });
    const states: BaseRec[] = [];
    for (const [j, r] of results.entries()) {
      if (r.status === 'ok') {
        states.push({ id: recordId(r.kind, r.key), version: r.version, hash: batch[j].hash });
        pushed++;
      } else {
        conflicts.push({ kind: r.kind, key: r.key, local: batch[j].data, server: await withHash(r.server) });
      }
    }
    await d.syncState.bulkPut(states);
  }
  const at = new Date().toISOString();
  await d.meta.put({ key: 'lastSync', value: at });
  return { pulled: plan.apply.length, pushed, conflicts, at };
}

/** Resolve one conflict. 'mine' pushes this browser's copy over the server's; 'server' takes the server's copy. */
export async function resolveConflict(d: LabDB, c: Conflict, keep: 'mine' | 'server'): Promise<void> {
  const id = recordId(c.kind, c.key);
  if (keep === 'server') {
    await applyServer(d, c.server);
    await d.syncState.put({ id, version: c.server.version, hash: c.server.hash });
    return;
  }
  const { results } = await api<{ results: PushResult[] }>('sync', {
    method: 'POST', body: { changes: [{ kind: c.kind, key: c.key, base_version: c.server.version, data: c.local }] },
  });
  const r = results[0];
  if (r.status !== 'ok') throw new Error('The server changed again. Sync once more and choose again.');
  await d.syncState.put({ id, version: r.version, hash: await hashOf(c.local) });
}

/** The newer side of a conflict by its own timestamp (updatedAt, createdAt or watchedAt), or null if unclear. */
export function newerSide(c: Conflict): 'mine' | 'server' | null {
  const stamp = (r: Row | null) => (r ? String(r.updatedAt ?? r.createdAt ?? r.watchedAt ?? '') : '');
  const mine = stamp(c.local);
  const theirs = stamp(c.server.data);
  if (!mine || !theirs || mine === theirs) return null;
  return mine > theirs ? 'mine' : 'server';
}
