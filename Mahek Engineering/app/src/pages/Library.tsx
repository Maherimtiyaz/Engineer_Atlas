import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, ErrorBox, Loading, PageHeader, Planned, ResourceRow } from '../components/ui';
import { lessonById, loadPlaylist } from '../lib/catalog';
import { db, toggleVideoWatched } from '../lib/db';
import { useLearner } from '../lib/learner';
import { useAsync } from '../lib/useAsync';
import { useCatalog } from '../lib/useCatalog';

export function VideoCourses() {
  const cat = useCatalog();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  const playlists = c.resources.filter((r) => r.type === 'playlist');
  const areas = [...c.tracks, ...c.cs_subjects].filter((a) => playlists.some((r) => r.subject === a.id));
  return (
    <>
      <PageHeader eyebrow="Video Courses" title="Free video courses" lede={`${playlists.length} verified free playlists, grouped by subject. Videos play on YouTube; nothing is copied here.`} />
      <div className="space-y-4">
        {areas.map((a) => (
          <Card key={a.id}>
            <h2 className="text-lg font-semibold">{a.title}</h2>
            <ul>{playlists.filter((r) => r.subject === a.id).map((r) => <ResourceRow key={r.id} resource={r} catalog={c} />)}</ul>
          </Card>
        ))}
      </div>
    </>
  );
}

export function PlaylistPage() {
  const { id = '' } = useParams();
  const cat = useCatalog();
  const playlist = useAsync(() => loadPlaylist(id), [id]);
  const [watched, setWatched] = useState<Set<number>>(new Set());
  useEffect(() => {
    void db.videoProgress.where('resourceId').equals(id).toArray().then((rows) => setWatched(new Set(rows.map((r) => r.position))));
  }, [id]);
  if (cat.status === 'loading' || playlist.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  if (playlist.status === 'error') return <ErrorBox error={playlist.error} />;
  const r = cat.value.resources.find((x) => x.id === id && x.type === 'playlist');
  if (!r) return <ErrorBox error={new Error('No such playlist.')} />;
  const provider = cat.value.providers.find((p) => p.id === r.provider)?.name ?? r.provider;
  const pl = playlist.value;

  async function toggle(position: number, videoId: string) {
    // Update the checkbox at once; the stored value follows.
    const flip = (prev: Set<number>) => { const n = new Set(prev); if (n.has(position)) n.delete(position); else n.add(position); return n; };
    setWatched(flip);
    await toggleVideoWatched(db, id, position, videoId);
  }

  return (
    <>
      <PageHeader eyebrow={`Video course · ${provider}`} title={r.title} lede={r.quality_note} />
      <p className="mb-4"><a href={r.url} target="_blank" rel="noopener noreferrer">Open the playlist on YouTube</a></p>
      {!pl ? (
        <Card>
          <p className="font-semibold">The video list has not been imported yet.</p>
          <p className="text-muted">Videos are listed here in the playlist's own order once they are fetched with the official YouTube Data API. Until then, use the playlist on YouTube.</p>
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-muted">{watched.size} of {pl.item_count} watched · order as on YouTube on {pl.fetched}</p>
          <ol className="mt-3 space-y-1">
            {pl.items.map((v) => (
              <li key={v.position} className="flex items-start gap-3">
                <input
                  type="checkbox"
                  aria-label={`Watched: ${v.title}`}
                  checked={watched.has(v.position)}
                  onChange={() => void toggle(v.position, v.video_id)}
                  className="mt-1.5"
                  disabled={!v.available}
                />
                <span className="w-10 shrink-0 text-right text-sm text-muted">{v.position}.</span>
                {v.available ? (
                  <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}&list=${encodeURIComponent(pl.playlist_id)}`} target="_blank" rel="noopener noreferrer">{v.title}</a>
                ) : <span className="text-muted">{v.title} (unavailable)</span>}
              </li>
            ))}
          </ol>
        </Card>
      )}
    </>
  );
}

export function CsFundamentals() {
  const cat = useCatalog();
  const { completed } = useLearner();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  return (
    <>
      <PageHeader eyebrow="CS Fundamentals" title="Networks, operating systems and databases" lede="Original notes for every topic, each with a quiz, paired with free video lectures." />
      <div className="space-y-4">
        {c.cs_subjects.map((s) => {
          const course = c.courses.find((co) => co.id === s.course);
          const ids = course?.chapters.flatMap((ch) => ch.lessons) ?? [];
          const n = ids.filter((x) => completed.has(x)).length;
          return (
            <Card key={s.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-semibold">{s.title}</h2>
                <span className="text-sm text-muted">{n} of {ids.length} notes complete</span>
              </div>
              {course?.chapters.map((ch) => (
                <div key={ch.id} className="mt-3">
                  <h3 className="font-semibold">{ch.title}</h3>
                  <ul className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                    {ch.lessons.map((lid) => (
                      <li key={lid}>
                        <span aria-hidden>{completed.has(lid) ? '✓ ' : '○ '}</span>
                        <Link to={`/lessons/${lid}`}>{lessonById(c, lid)?.title ?? lid}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <h3 className="mt-4 font-semibold">Video lectures and books</h3>
              <ul>
                {s.resources.map((rid) => {
                  const r = c.resources.find((x) => x.id === rid);
                  return r ? <ResourceRow key={rid} resource={r} catalog={c} /> : null;
                })}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
}

export function Practice() {
  return (
    <>
      <PageHeader eyebrow="Practice" title="Problems, quizzes and revision" />
      <Planned milestone="M4 and M5">Python problems grouped by the 13 DSA patterns, debugging challenges and revision lists (M4), solved in an in-browser editor that runs your code with Pyodide (M5). Lesson quizzes already work on lesson pages.</Planned>
    </>
  );
}

export function Projects() {
  return (
    <>
      <PageHeader eyebrow="Projects" title="Guided and capstone projects" />
      <Planned milestone="M8">Project briefs with milestones and rubrics, one per category: Python, backend, AI applications, ML, RAG, agents, production engineering and security-focused AI.</Planned>
    </>
  );
}

export function Tutor() {
  return (
    <>
      <PageHeader eyebrow="AI Tutor" title="AI tutor" />
      <Planned milestone="M6">The tutor needs a small server so the model API key never reaches your browser. It will explain, give progressive hints and cite the lessons it draws on.</Planned>
    </>
  );
}
