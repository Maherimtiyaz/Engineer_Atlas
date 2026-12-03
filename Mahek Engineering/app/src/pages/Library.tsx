import { Card, ErrorBox, Loading, PageHeader, Planned, ResourceRow } from '../components/ui';
import { useCatalog } from '../lib/useCatalog';

export function VideoCourses() {
  const cat = useCatalog();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const playlists = cat.value.resources.filter((r) => r.type === 'playlist');
  return (
    <>
      <PageHeader eyebrow="Video Courses" title="Free video courses" lede="Verified, free playlists. Videos open on YouTube; nothing is copied here. Per-video lists in their original order arrive in M3." />
      <Card><ul>{playlists.map((r) => <ResourceRow key={r.id} resource={r} catalog={cat.value} />)}</ul></Card>
    </>
  );
}

export function CsFundamentals() {
  const cat = useCatalog();
  if (cat.status === 'loading') return <Loading />;
  if (cat.status === 'error') return <ErrorBox error={cat.error} />;
  const c = cat.value;
  return (
    <>
      <PageHeader eyebrow="CS Fundamentals" title="Networks, operating systems and databases" lede="Each subject has curated free playlists now; original structured notes arrive in M3." />
      <div className="space-y-4">
        {c.cs_subjects.map((s) => (
          <Card key={s.id}>
            <h2 className="text-lg font-semibold">{s.title}</h2>
            <p className="text-sm text-muted">{s.topics.join(' · ')}</p>
            <ul className="mt-2">
              {s.resources.map((rid) => {
                const r = c.resources.find((x) => x.id === rid);
                return r ? <ResourceRow key={rid} resource={r} catalog={c} /> : null;
              })}
            </ul>
          </Card>
        ))}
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
