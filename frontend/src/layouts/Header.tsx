// External libraries
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { authStore } from '../store/authStore';
import { Home, FolderKanban } from 'lucide-react';

// Components
import { SessionBadge } from '../components/shared/SessionBadge';
import { BrandLogo } from '../components/brand/BrandLogo';
import { useThemeStore } from '../store/themeStore';
import { appPaths } from '../routes/paths';

export const Header: React.FC = () => {
  const { preference, setPreference } = useThemeStore();
  const location = useLocation();
  const user = authStore(s => s.user);
  const loginRequired = authStore(s => s.loginRequired);
  const isInsideProject = /^\/projects\/[^/]+/.test(location.pathname);
  const isProjectsPage = location.pathname === appPaths.projects;
  const projectHeader = (() => {
    const tab = location.pathname.split('/')[3] || 'overview';
    const headers: Record<string, { title: string; description: string }> = {
      overview: { title: 'Project', description: 'Follow the steps below to go from API contract to test report.' },
      apis: { title: 'APIs', description: 'Import, edit, and execute API requests in your project workspace.' },
      testdata: { title: 'Test data', description: 'Control how Qualyntra supplies request data automatically when your APIs run.' },
      knowledge: { title: 'Knowledge', description: 'Upload documentation, tag it, and connect it to the API and Test Data workspace.' },
      requirements: { title: 'Requirements', description: 'Capture acceptance criteria, generate test cases, and prepare them for review.' },
      execution: { title: 'Execution', description: 'Run and manage approved project test suites.' },
      reports: { title: 'Test reports', description: 'Review outcomes from test runs and export results.' },
      'ai-providers': { title: 'AI providers', description: 'Manage LLM connections, defaults, and health for this project.' },
    };
    return headers[tab] || headers.overview;
  })();

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-6">
      <div className="flex min-w-0 flex-1 items-center">
        <div className="mr-5 md:hidden">
          <BrandLogo variant="header" linkTo="/" />
        </div>
        {(isInsideProject || isProjectsPage) && (
          <div className="hidden md:block">
            <p className="text-lg font-bold leading-tight text-text">
              {isProjectsPage ? 'Your projects' : projectHeader.title}
            </p>
            <p className="mt-0.5 text-xs text-text-secondary">
              {isProjectsPage
                ? 'Open a workspace or create one — each project follows import → requirements → run → report.'
                : projectHeader.description}
            </p>
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        <SessionBadge />
        {((user && ['admin', 'owner'].includes(user.role)) || loginRequired === false) &&
          <Link to="/admin/observability" className="rounded-lg border border-border px-3 py-2 text-sm text-text hover:bg-surface-secondary">
            Operations
          </Link>}
        {isInsideProject ? (
          <>
            <Link
              to={appPaths.root}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
              aria-label="Go to Home"
              title="Go to Home"
            >
              <Home className="h-4 w-4" aria-hidden />
              Home
            </Link>
            <Link
              to={appPaths.projects}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
              aria-label="Go to Projects"
              title="Go to Projects"
            >
              <FolderKanban className="h-4 w-4" aria-hidden />
              Projects
            </Link>
          </>
        ) : location.pathname.startsWith(appPaths.projects) ? (
          <Link
            to={appPaths.root}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
            aria-label="Go to Home"
            title="Go to Home"
          >
            <Home className="h-4 w-4" aria-hidden />
            Home
          </Link>
        ) : (
          <Link
            to={appPaths.projects}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
            aria-label="Go to Projects"
            title="Go to Projects"
          >
            <FolderKanban className="h-4 w-4" aria-hidden />
            Projects
          </Link>
        )}
        <select
          aria-label="Color theme"
          value={preference}
          onChange={event => setPreference(event.target.value as 'light' | 'dark' | 'system')}
          className="rounded-lg border border-border bg-surface px-2 py-2 text-sm text-text focus-visible:outline-primary"
        >
          <option value="system">System theme</option>
          <option value="light">Light theme</option>
          <option value="dark">Dark theme</option>
        </select>
      </div>
    </header>
  );
};

export default Header;
