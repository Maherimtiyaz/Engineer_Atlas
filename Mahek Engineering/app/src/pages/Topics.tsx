import { Link, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, ResourceRow } from '../components/ui';
import { useCatalog } from '../lib/useCatalog';

export function Topics() {
  const cat = useCatalog();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  return (
    <>
      <PageHeader eyebrow="Popular Topics" title="Topics by subject" lede="The ten subject areas of the Lab. Open one to see its topics, lessons and resources." />
      <ul className="grid gap-3 md:grid-cols-2">
        {cat.value.tracks.map((t) => (
          <li key={t.id}>
            <Card>
              <h2 className="text-lg font-semibold"><Link to={`/topics/${t.id}`}>{t.title}</Link></h2>
              <p className="text-sm text-muted">{t.topics.join(' · ')}</p>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}

export function TrackDetail() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  const track = c.tracks.find((t) => t.id === id);
  if (!track) return <ErrorBox error={new Error('No such topic area.')} />;
  const lessons = c.lessons.filter((l) => l.track === id);
  const resources = c.resources.filter((r) => r.subject === id);
  return (
    <>
      <PageHeader eyebrow="Popular Topics" title={track.title} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Topics</h2>
          <ul className="mt-2 space-y-1">
            {track.topics.map((topic) => {
              const n = lessons.filter((l) => l.topics.includes(topic)).length;
              return <li key={topic}>{topic} <span className="text-sm text-muted">· {n ? `${n} lesson${n > 1 ? 's' : ''}` : 'planned'}</span></li>;
            })}
          </ul>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Lessons</h2>
          {lessons.length ? (
            <ul className="mt-2 space-y-1">{lessons.map((l) => <li key={l.id}><Link to={`/lessons/${l.id}`}>{l.title}</Link></li>)}</ul>
          ) : <p className="text-muted">No lessons yet.</p>}
          {resources.length > 0 && (
            <>
              <h2 className="mt-4 text-lg font-semibold">Resources</h2>
              <ul>{resources.map((r) => <ResourceRow key={r.id} resource={r} catalog={c} />)}</ul>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
