import React, { lazy, Suspense } from 'react';
import { Routes, Route, NavLink, useLocation, useParams } from 'react-router-dom';
import { Archive, BarChart3, CheckCircle2, ClipboardList, ShieldCheck } from 'lucide-react';

import { projectModulePath } from '../../../routes/paths';
import { ProjectContextMissing } from '../../../components/shared/ProjectContextMissing';

const TestCasesPage = lazy(() => import('../../suite/pages/TestCasesPage'));
const RequirementsPage = lazy(() => import('../../requirements/pages/RequirementsPage'));
const AnalysisPage = lazy(() => import('../../analysis/pages/AnalysisPage').then(m => ({ default: m.AnalysisPage })));
const AssertionLibraryPage = lazy(() => import('../../assertion/pages/AssertionLibraryPage').then(m => ({ default: m.AssertionLibraryPage })));

interface RequirementsWorkspaceProps {
  projectId: string;
}

/** Sub-nav: only screens with distinct routes. Review flow (strategy / test cases / execution) lives in the requirement review dialog. */
const SUB_NAV_ITEMS = [
  { key: '', label: 'Requirements', path: '', icon: ClipboardList },
  { key: 'cases', label: 'Test cases', path: '/cases', icon: ClipboardList },
  { key: 'approved', label: 'Approved', path: '/approved', icon: CheckCircle2 },
  { key: 'archived', label: 'Archived', path: '/archived', icon: Archive },
  { key: 'analysis', label: 'Analysis', path: '/analysis', icon: BarChart3 },
  { key: 'assertions', label: 'Assertions', path: '/assertions', icon: ShieldCheck },
];

export const RequirementsWorkspace: React.FC<RequirementsWorkspaceProps> = ({ projectId }) => {
  const location = useLocation();
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const activeProjectId = projectId || routeProjectId;

  if (!activeProjectId) return <ProjectContextMissing />;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-background">
      <nav aria-label="Requirements navigation" className="flex shrink-0 flex-wrap gap-1 border-b border-border bg-surface px-4 py-2 sm:px-6">
        {SUB_NAV_ITEMS.map(({ key, label, path, icon: Icon }) => (
          <NavLink key={key} end to={projectModulePath(activeProjectId, 'requirements', path)}
            className={({ isActive }) => 'inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ' +
              (isActive ? 'bg-primary/10 text-primary' : 'text-text-secondary hover:bg-background hover:text-text')}>
            <Icon className="hidden h-4 w-4 sm:block" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Suspense fallback={<p role="status">Loading requirements workspace...</p>}>
          <Routes key={location.pathname}>
            <Route path='/' element={<RequirementsPage section='requirements' />} />
            <Route path='cases' element={<TestCasesPage key={activeProjectId} projectId={activeProjectId} />} />
            <Route path='approved' element={<RequirementsPage section='approved' />} />
            <Route path='archived' element={<RequirementsPage section='archived' />} />
            <Route path='analysis' element={<AnalysisPage />} />
            <Route path='assertions' element={<AssertionLibraryPage />} />
            <Route path='*' element={<RequirementsPage section='requirements' />} />
          </Routes>
        </Suspense>
      </div>
    </div>
  );
};

export default RequirementsWorkspace;
