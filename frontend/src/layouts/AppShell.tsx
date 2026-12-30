import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Sidebar, type Panel } from './Sidebar';
import { Header } from './Header';
import { RightDrawer } from './RightDrawer';
import { WorkspaceSearch } from './WorkspaceSearch';
import { workspace } from './navigation';
import { authStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';
import { SessionBadge } from '../components/shared/SessionBadge';
import { useWorkspaceProjects } from '../modules/project/hooks/useWorkspaceProjects';

const titles = {
  navigation: 'Navigation', projects: 'Switch project', search: 'Quick search',
  preferences: 'User preferences', settings: 'Project settings', help: 'Help',
};

export function AppShell() {
  const location = useLocation();
  const { projectId, links } = workspace(location.pathname);
  const [panel, open] = useState<Panel | null>(null);
  const close = () => open(null);
  const { preference, setPreference } = useThemeStore();
  const canOperate = authStore(s => s.loginRequired === false || ['owner', 'admin'].includes(s.user?.role ?? ''));
  const { projects, isLoading, isError, refetch, recordProjectOpenAsync } = useWorkspaceProjects(false);
  const projectName = projects.find(p => p.id === projectId)?.name ?? (projectId ? 'Project' : 'Switch project');
  const globalPages = [
    { label: 'Projects', to: '/projects', group: 'Workspace' },
    { label: 'Settings', to: '/settings', group: 'Workspace' },
    ...(canOperate ? [{ label: 'Operations', to: '/admin/observability', group: 'Administration' }] : []),
    { label: 'Home', to: '/', group: 'Qualyntra' },
  ];
  useEffect(() => { open(null); }, [location.key]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.defaultPrevented ||
          event.altKey || event.shiftKey || document.querySelector('dialog[open], [role="dialog"]')) return;
      event.preventDefault();
      open('search');
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  const list = (items: typeof globalPages) => items.map(({ label, to }) =>
    <Link key={to} to={to} onClick={close} className="block rounded-lg px-3 py-2.5 hover:bg-surface-secondary">{label}</Link>);
  return (
    <div className="light-app-shell flex h-dvh overflow-hidden bg-background">
      <Sidebar open={open} close={close} projectName={projectName} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Header open={open} projectName={projectName} />
        <main key={location.pathname} className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      {panel && <RightDrawer key={panel} title={titles[panel]} onClose={close}
        placement={panel === 'navigation' ? 'left' : panel === 'search' || panel === 'projects' ? 'center' : 'right'}>
        {panel === 'navigation' && <Sidebar mobile open={open} close={close} projectName={projectName} />}
        {(panel === 'projects' || panel === 'search') && <>
          {isLoading && <p role="status">Loading projects…</p>}
          {isError && <button className="text-error" onClick={() => void refetch()}>Could not load projects. Retry</button>}
          <WorkspaceSearch projects={projects} pages={[...links, ...globalPages]} projectsOnly={panel === 'projects'}
            close={close} onOpen={id => void recordProjectOpenAsync(id).catch(() => undefined)} />
          {panel === 'projects' && <Link className="mt-3 block border-t px-3 pt-4 text-primary" to="/projects" onClick={close}>All projects</Link>}
        </>}
        {panel === 'preferences' && <>
          <SessionBadge />
          <label className="my-5 flex items-center justify-between border-y py-4">Color theme
            <select value={preference} onChange={e => setPreference(e.target.value as typeof preference)}
              className="rounded-lg border bg-surface px-3">
              <option value="system">System theme</option><option value="light">Light theme</option><option value="dark">Dark theme</option>
            </select>
          </label>
          {list(globalPages)}
        </>}
        {panel === 'settings' && <>
          {list(links.filter(l => l.group === 'Project settings' && l.label !== 'Prompt builder'))}
          <details className="mt-3 border-t pt-3">
            <summary className="cursor-pointer px-3 py-2 font-medium">Advanced configuration</summary>
            {list(links.filter(l => l.label === 'Prompt builder'))}
          </details>
        </>}
        {panel === 'help' && <div className="space-y-4">
          <p>Use Ctrl + K or ⌘ + K to find projects and pages. Navigate with the arrow keys, press Enter to open, or Escape to close.</p>
          <p>Find requirements under Tests, execution under Runs, and test data and knowledge under Resources.</p>
          {list(globalPages)}
        </div>}
      </RightDrawer>}
    </div>
  );
}

export default AppShell;
