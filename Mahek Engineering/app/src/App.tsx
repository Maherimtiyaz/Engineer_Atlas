import { HashRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { LearnerProvider } from './lib/learner';
import { Dashboard } from './pages/Dashboard';
import { DiagnosticPage } from './pages/Diagnostic';
import { LessonPage } from './pages/Lesson';
import { CsFundamentals, PlaylistPage, VideoCourses } from './pages/Library';
import { ProjectPage, ProjectsPage } from './pages/Projects';
import { PracticeHub, ProblemPage, SheetPage } from './pages/Practice';
import { NotFound, NotesPage, ProgressPage, SavedPage, SearchPage } from './pages/Mine';
import { PathDetail, Paths } from './pages/Paths';
import { Topics, TrackDetail } from './pages/Topics';
import { StageCheck } from './pages/StageCheck';
import { Tutor } from './pages/Tutor';

// HashRouter: the app is static files, so deep links must work without server rewrites (GitHub Pages).
export function App() {
  return (
    <LearnerProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="paths" element={<Paths />} />
            <Route path="paths/:id" element={<PathDetail />} />
            <Route path="paths/:id/diagnostic" element={<DiagnosticPage />} />
            <Route path="paths/:id/stages/:stageId/check" element={<StageCheck />} />
            <Route path="topics" element={<Topics />} />
            <Route path="topics/:id" element={<TrackDetail />} />
            <Route path="videos" element={<VideoCourses />} />
            <Route path="videos/:id" element={<PlaylistPage />} />
            <Route path="cs" element={<CsFundamentals />} />
            <Route path="practice" element={<PracticeHub />} />
            <Route path="practice/sheets/:id" element={<SheetPage />} />
            <Route path="practice/:id" element={<ProblemPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="projects/:id" element={<ProjectPage />} />
            <Route path="progress" element={<ProgressPage />} />
            <Route path="notes" element={<NotesPage />} />
            <Route path="saved" element={<SavedPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="tutor" element={<Tutor />} />
            <Route path="lessons/:id" element={<LessonPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </HashRouter>
    </LearnerProvider>
  );
}
