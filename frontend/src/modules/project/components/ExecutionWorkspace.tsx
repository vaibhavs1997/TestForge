

import React, { lazy, Suspense } from 'react';
import { Routes, Route, NavLink, useLocation, useParams } from 'react-router-dom';
import { CalendarClock, ListChecks, Play, Settings } from 'lucide-react';




import { projectModulePath } from '../../../routes/paths';
import { ErrorAlert } from '../../../components/shared/ErrorAlert';
import { ProjectContextMissing } from '../../../components/shared/ProjectContextMissing';

const QualityPage = lazy(() => import('../../quality/QualityPage').then(m => ({ default: m.QualityPage })));
const AutomationPage = lazy(() => import('../../automation/AutomationPage').then(m => ({ default: m.AutomationPage })));
const ExecutionPage = lazy(() => import('../../execution/pages/ExecutionPage').then(m => ({ default: m.ExecutionPage })));
const ExecutionProfilePage = lazy(() => import('../../execution/pages/ExecutionProfilePage').then(m => ({ default: m.ExecutionProfilePage })));
const SuitePage = lazy(() => import('../../suite/pages/SuitePage').then(m => ({ default: m.SuitePage })));
const SchedulerPage = lazy(() => import('../../scheduler/pages/SchedulerPage').then(m => ({ default: m.SchedulerPage })));

interface ExecutionRenderBoundaryState {
  error: Error | null;
}

class ExecutionRenderBoundary extends React.Component<React.PropsWithChildren, ExecutionRenderBoundaryState> {
  state: ExecutionRenderBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ExecutionRenderBoundaryState {
    return { error };
  }

  handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <div className='mx-auto max-w-3xl p-6'>
          <ErrorAlert
            title='Execution workspace could not be displayed'
            message={this.state.error.message || 'An unexpected rendering error occurred.'}
            onRetry={this.handleRetry}
          />
        </div>
      );
    }

    return this.props.children;
  }
}

interface ExecutionWorkspaceProps {
  projectId: string;
}

const SUB_NAV_ITEMS = [
  { key: '', label: 'Runs', path: '', icon: Play },
  { key: 'quality', label: 'Quality intelligence', path: '/quality', icon: Settings },
  { key: 'automation', label: 'Automation', path: '/automation', icon: ListChecks },
  { key: 'suites', label: 'Suites', path: '/suites', icon: ListChecks },
  { key: 'profiles', label: 'Profiles', path: '/profiles', icon: Settings },
  { key: 'scheduler', label: 'Schedule', path: '/scheduler', icon: CalendarClock },
];

export const ExecutionWorkspace: React.FC<ExecutionWorkspaceProps> = ({ projectId }) => {
  const location = useLocation();
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const activeProjectId = projectId || routeProjectId;

  if (!activeProjectId) return <ProjectContextMissing />;

  // Determine active sub-tab from URL
  const subPath = location.pathname.replace(projectModulePath(activeProjectId, 'execution'), '');
  const activeSub = subPath === '' || subPath === '/' ? '' : subPath;

  return (
    <div className='flex h-full min-h-0 flex-col gap-4 px-4 py-6 lg:h-[calc(100vh-3.5rem)] lg:flex-row lg:overflow-hidden lg:px-8'>
      <aside className='flex w-full shrink-0 flex-col rounded-2xl border border-border bg-surface p-4 lg:h-full lg:w-64 lg:overflow-y-auto'>
        <div className='border-b border-border px-2 pb-4'>
          <div className='flex items-center gap-2 text-lg font-semibold text-text'>
            <Play className='h-5 w-5 text-primary' />
            Execution Explorer
          </div>
          <p className='mt-1 px-7 text-xs text-text-secondary'>Run and manage project execution.</p>
        </div>
        <nav className='mt-3 space-y-1' aria-label='Execution sections'>
          {SUB_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const fullPath = projectModulePath(activeProjectId, 'execution', item.path);
            const isActive = activeSub === item.path;
            return (
              <NavLink
                key={item.key}
                to={fullPath}
                className={() =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary text-white'
                      : 'text-text-secondary hover:bg-background hover:text-text'
                  }`
                }
              >
                <Icon className='h-4 w-4' />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <p className='mt-auto border-t border-border px-2 pt-4 text-xs text-text-secondary'>
          Select a section to manage execution.
        </p>
      </aside>
      {/* On desktop, only this content pane scrolls; the explorer stays static. */}
      <div className='min-w-0 flex-1 scrollbar-none lg:h-full lg:overflow-y-auto'>
        <ExecutionRenderBoundary>
          <Suspense fallback={<p role="status">Loading execution workspace...</p>}>
          <Routes key={location.pathname}>
          {/* Execute - main execution page (also contains validation history in details) */}
          <Route path='/' element={<ExecutionPage />} />
          {/* Validation History - reuse execution page (history is shown in the runs list + details) */}
          <Route path='history' element={<ExecutionPage />} />
          {/* Suites - standalone suite page */}
          <Route path='suites' element={<SuitePage />} />
          <Route path='quality' element={<QualityPage key={activeProjectId} projectId={activeProjectId} />} />
          <Route path='automation' element={<AutomationPage key={activeProjectId} projectId={activeProjectId} />} />
          {/* Profiles - standalone execution profile page */}
          <Route path='profiles' element={<ExecutionProfilePage />} />
          {/* Scheduler - standalone scheduler page */}
          <Route path='scheduler' element={<SchedulerPage />} />
          {/* Default to execute */}
          <Route path='*' element={<ExecutionPage />} />
          </Routes>
          </Suspense>
        </ExecutionRenderBoundary>
      </div>
    </div>
  );
};

export default ExecutionWorkspace;
