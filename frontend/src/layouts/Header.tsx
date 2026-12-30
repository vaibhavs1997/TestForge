import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Menu, Search, User } from 'lucide-react';
import { Breadcrumb } from '../components/layout/Breadcrumb';
import { projectModulePath } from '../routes/paths';
import { workspace } from './navigation';
import type { Panel } from './Sidebar';

const titles: Record<string, string> = {
  '/projects': 'Projects', '/settings': 'Settings', '/dashboard': 'Dashboard',
  '/import': 'Import', '/admin/observability': 'Operations', '/showcase': 'Showcase',
};

export function Header({ open, projectName }: { open: (panel: Panel) => void; projectName: string }) {
  const { pathname } = useLocation();
  const { projectId, page, detail, links } = workspace(pathname);
  const group = links.find(link => link.label === page?.group);
  const items = projectId ? [
    { label: 'Projects', to: '/projects' },
    { label: projectName, to: projectModulePath(projectId, 'overview') },
    ...(page && page.group !== page.label ? [{ label: page.group, to: group?.to }] : []),
    { label: page?.label ?? 'Overview', to: page?.to },
    ...(detail ? [{ label: detail }] : []),
  ] : [{ label: titles[pathname] ?? 'Workspace' }];
  const icon = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-surface-secondary';
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b bg-surface px-2 md:gap-2 md:px-6">
      <button aria-label="Open navigation" className={icon + ' md:hidden'} onClick={() => open('navigation')}><Menu size={19} /></button>
      <div className="min-w-0 flex-1">
        <Breadcrumb items={items} className="hidden md:flex" />
        <button aria-label="Switch project" onClick={() => open('projects')} className="block w-full truncate text-left font-medium md:hidden">
          {projectId ? projectName : items[0].label}
          {projectId && <span className="block truncate text-xs text-text-secondary">{items[items.length - 1].label}</span>}
        </button>
      </div>
      <button onClick={() => open('search')} aria-label="Search projects and pages" aria-keyshortcuts="Control+k Meta+k"
        className="flex h-10 items-center gap-2 rounded-lg px-3 text-text-secondary hover:bg-surface-secondary lg:h-9 lg:border">
        <Search size={17} /><span className="hidden lg:inline">Search</span>
        <kbd className="ml-5 hidden text-xs lg:inline">{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      {projectId && <Link className={icon} to={projectModulePath(projectId, 'notifications')} aria-label="Notifications" title="Notifications">
        <Bell size={18} />
      </Link>}
      <button className={icon} onClick={() => open('preferences')} aria-label="User preferences" title="User preferences">
        <span className="rounded-full bg-selected p-2 text-primary"><User size={17} /></span>
      </button>
    </header>
  );
}

export default Header;
