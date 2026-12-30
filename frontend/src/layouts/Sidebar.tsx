import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, HelpCircle, FolderKanban, PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react';
import { BrandLogo } from '../components/brand/BrandLogo';
import { projectModulePath } from '../routes/paths';
import { destinations, workspace } from './navigation';

export type Panel = 'navigation' | 'projects' | 'search' | 'preferences' | 'settings' | 'help';
interface Props {
  open: (panel: Panel) => void;
  projectName: string;
  mobile?: boolean;
  close: () => void;
}

export function Sidebar({ open, projectName, mobile, close }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const { pathname } = useLocation();
  const { projectId, page, links } = workspace(pathname);
  const [expanded, setExpanded] = useState<string | null>(null);
  React.useEffect(() => setExpanded(null), [pathname]);
  const items = projectId ? destinations.map(({ label, module, icon }) => ({
    label, icon, to: projectModulePath(projectId, module), active: label === page?.group,
  })) : [
    { label: 'Projects', icon: FolderKanban, to: '/projects', active: pathname === '/projects' },
    { label: 'Settings', icon: Settings, to: '/settings', active: pathname === '/settings' },
  ];
  const row = (active = false) => 'flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ' +
    (collapsed ? 'justify-center ' : '') + (active ? 'bg-selected text-primary' : 'hover:bg-surface-secondary');
  return (
    <aside className={mobile ? 'flex flex-col gap-4' :
      'hidden shrink-0 flex-col border-r border-border bg-surface md:flex ' + (collapsed ? 'w-16' : 'w-[220px]')}>
      {!mobile && <div className="flex h-14 shrink-0 items-center justify-center border-b">
        <BrandLogo variant={collapsed ? 'compact' : 'sidebar'} showLabel={!collapsed} linkTo="/projects" />
      </div>}
      <nav aria-label="Main navigation" className={'flex-1 space-y-1 overflow-y-auto ' + (mobile ? '' : collapsed ? 'p-2' : 'p-3')}>
        <button className={row() + ' mb-4 border'} onClick={() => open('projects')} title={projectName} aria-label="Switch project">
          <FolderKanban size={17} className="shrink-0" />
          {!collapsed && <><span className="flex-1 truncate text-left">{projectName}</span><ChevronDown size={14} /></>}
        </button>
        {items.map(({ to, label, icon: Icon, active }) => {
          const children = links.filter(link => link.sidebar && link.group === label);
          const show = !collapsed && (expanded === null ? active : expanded === label);
          return (
            <React.Fragment key={to}>
              <div className="flex items-center gap-1">
                <Link to={to} onClick={() => { setExpanded(null); close(); }} title={label} aria-label={label} className={row(active)}
                  aria-current={pathname === to ? 'page' : active ? 'location' : undefined}>
                  <Icon size={17} />{!collapsed && label}
                </Link>
                {!collapsed && children.length > 0 &&
                  <button className="rounded-md p-2 text-text-secondary hover:bg-surface-secondary"
                    aria-expanded={show} aria-label={label + ' sections'} onClick={() => setExpanded(show ? '' : label)}>
                    <ChevronDown size={14} className={show ? 'rotate-180' : ''} />
                </button>}
              </div>
              {show && children.map(l =>
                <Link key={l.to} to={l.to} onClick={close} aria-current={pathname === l.to ? 'page' : undefined}
                  className={'block rounded-lg py-2 pl-10 text-support hover:bg-surface-secondary ' +
                    (pathname === l.to ? 'font-medium text-primary' : 'text-text-secondary')}>{l.label}</Link>)}
            </React.Fragment>
          );
        })}
      </nav>
      <div className={'border-t ' + (collapsed ? 'p-2' : 'p-3')}>
        {projectId && <button onClick={() => open('settings')} className={row(page?.group === 'Project settings')}
          aria-label="Project settings" title="Project settings"><Settings size={17} />{!collapsed && 'Project settings'}</button>}
        <button onClick={() => open('help')} className={row()} title="Help" aria-label="Help">
          <HelpCircle size={17} />{!collapsed && 'Help'}
        </button>
        {!mobile && <button className={row()} aria-label={collapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
          onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} />Collapse</>}
        </button>}
      </div>
    </aside>
  );
}

export default Sidebar;
