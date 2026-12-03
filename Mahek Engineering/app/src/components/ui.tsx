import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLearner } from '../lib/learner';
import type { Catalog, Resource } from '../lib/types';

export function PageHeader({ eyebrow, title, lede }: { eyebrow?: string; title: string; lede?: ReactNode }) {
  return (
    <header className="mb-6">
      {eyebrow && <p className="text-sm font-semibold uppercase tracking-wide text-muted">{eyebrow}</p>}
      <h1 className="text-3xl font-bold">{title}</h1>
      {lede && <p className="mt-2 max-w-3xl text-muted">{lede}</p>}
    </header>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-surface p-5 ${className}`}>{children}</section>;
}

export function Pill({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-full border border-line px-2 py-0.5 text-xs text-muted">{children}</span>;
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
