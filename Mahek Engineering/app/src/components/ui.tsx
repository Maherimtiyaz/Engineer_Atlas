import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLearner } from '../lib/learner';
import type { Catalog, Resource } from '../lib/types';

export function PageHeader({ eyebrow, title, lede }: { eyebrow?: string; title: string; lede?: ReactNode }) {
  return (
    <header className="mb-6">
      {eyebrow && <p className="eyebrow text-xs font-semibold uppercase text-muted">{eyebrow}</p>}
      <h1 className="text-3xl font-bold">{title}</h1>
      {lede && <p className="mt-2 max-w-3xl text-muted">{lede}</p>}
    </header>
  );
}

/** A section title with a short muted line under it; `lede` may hold a <span className="highlight">. */
export function SectionHeading({ id, title, lede }: { id?: string; title: string; lede?: ReactNode }) {
  return (
    <div className="mb-5">
      <h2 id={id} className="text-2xl font-bold md:text-3xl">{title}</h2>
      {lede && <p className="mt-1 text-muted md:text-lg">{lede}</p>}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card rounded-xl border border-line bg-surface p-5 ${className}`}>{children}</section>;
}

export function Pill({ children }: { children: ReactNode }) {
  return <span className="pill inline-block rounded-full border border-line px-2 py-0.5 text-xs text-muted">{children}</span>;
}

/**
 * A thin progress bar that fills when it appears. With `caption`, a short monospace label and the count sit
 * beside it (shown to sighted readers; the bar itself carries the same numbers for screen readers).
 */
export function ProgressBar({ value, total, label, caption }: { value: number; total: number; label: string; caption?: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  const bar = (
    <div className="bar flex-1" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={value}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
  if (!caption) return bar;
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden className="w-16 font-mono text-xs uppercase tracking-wide text-muted">{caption}</span>
      {bar}
      <span aria-hidden className="w-12 text-right font-mono text-xs text-muted">{value}/{total}</span>
    </div>
  );
}

export function Loading() {
  return <p role="status" className="text-muted">Loading…</p>;
}

export function ErrorBox({ error }: { error: Error }) {
  return (
    <div role="alert" className="rounded-xl border border-line bg-surface p-5">
      <p className="font-semibold">Something went wrong.</p>
      <p className="text-muted">{error.message}</p>
    </div>
  );
}

export function Planned({ milestone, children }: { milestone: string; children: ReactNode }) {
  return (
    <Card>
      <p className="font-semibold">Arrives in {milestone}</p>
      <p className="text-muted">{children}</p>
    </Card>
  );
}

const FREE_LABEL: Record<Resource['free_status'], string> = {
  free: 'Free', free_account: 'Free, account needed', free_audit: 'Free to audit', freemium: 'Partly free', paid: 'Paid',
};

export function ResourceRow({ resource, catalog, note }: { resource: Resource; catalog: Catalog; note?: string }) {
  const { saved, toggleSave } = useLearner();
  const provider = catalog.providers.find((p) => p.id === resource.provider);
  const isSaved = saved.has(resource.id);
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 border-b border-line py-3 last:border-0">
      <div>
        <a href={resource.url} target="_blank" rel="noopener noreferrer" className="font-medium">
          {resource.title}
        </a>
        {resource.type === 'playlist' && <> · <Link to={`/videos/${resource.id}`} className="text-sm">videos in order</Link></>}
        <span className="text-muted"> · {provider?.name ?? resource.provider}</span>
        {note && <p className="text-sm text-muted">{note}</p>}
        <p className="text-sm text-muted">{resource.quality_note}</p>
        {resource.access_caveats && <p className="text-sm text-muted">Note: {resource.access_caveats}</p>}
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Pill>{resource.type}{resource.item_count ? ` · ${resource.item_count} videos` : ''}</Pill>
          <Pill>{resource.language === 'hi' ? 'Hindi' : 'English'}</Pill>
          <Pill>{resource.difficulty}</Pill>
          <Pill>{FREE_LABEL[resource.free_status]}{resource.free_confirmed ? '' : ' (to confirm)'}</Pill>
          <Pill>link checked {resource.last_verified}</Pill>
          {resource.link_status && !['ok', 'unchecked'].includes(resource.link_status) && <Pill>link: {resource.link_status}</Pill>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => void toggleSave(resource.id)}
        aria-pressed={isSaved}
        className="rounded-lg border border-line px-3 py-1 text-sm"
      >
        {isSaved ? 'Saved' : 'Save'}
      </button>
    </li>
  );
}
