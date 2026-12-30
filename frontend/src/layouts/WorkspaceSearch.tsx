import React, { useState } from 'react';
import { ArrowUpRight, FolderKanban } from 'lucide-react';
import { Link } from 'react-router-dom';
import { projectModulePath } from '../routes/paths';
import type { ProjectDto } from '../types/apiModels';
import type { Destination } from './navigation';

interface Props {
  projects: ProjectDto[];
  pages: Destination[];
  close: () => void;
  onOpen: (id: string) => void;
  projectsOnly: boolean;
}

export function WorkspaceSearch({ projects, pages, close, onOpen, projectsOnly }: Props) {
  const [query, setQuery] = useState('');
  const results: (Destination & { id?: string })[] = [
    ...(projectsOnly ? [] : pages),
    ...projects.filter(p => p.status !== 'archived').map(p => ({
      label: p.name, group: 'Project', id: p.id, to: projectModulePath(p.id, 'overview'), keywords: p.projectKey,
    })),
  ].filter(item => [item.group, item.label, item.keywords].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div onKeyDown={event => {
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input, a'));
      const index = controls.indexOf(event.target as HTMLElement);
      if (event.key === 'Enter' && index === 0 && !event.nativeEvent.isComposing) {
        event.preventDefault();
        controls[1]?.click();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        controls[(index + (event.key === 'ArrowDown' ? 1 : -1) + controls.length) % controls.length].focus();
      }
    }}>
      <input data-initial-focus type="search" aria-label="Filter results" placeholder={projectsOnly ? 'Find a project' : 'Search projects and pages'}
        className="mb-3 w-full rounded-lg border bg-background px-3" value={query} onChange={e => setQuery(e.target.value)} />
      {!results.length && <p role="status" className="py-3 text-text-secondary">No matches found.</p>}
      {results.map(({ id, to, label, group }) => (
        <Link key={group + to} to={to} onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          if (id) onOpen(id);
          close();
        }} className="flex min-h-10 items-center gap-3 rounded-lg px-3 hover:bg-surface-secondary focus:bg-selected">
          {id ? <FolderKanban size={16} /> : <ArrowUpRight size={16} />}
          <span className="flex-1 truncate">{label}</span>
          {group !== label && <span className="text-xs text-text-secondary">{group}</span>}
        </Link>
      ))}
    </div>
  );
}
