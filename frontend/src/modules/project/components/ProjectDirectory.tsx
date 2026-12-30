import React from 'react';
import { Folder, LayoutGrid, List, Star } from 'lucide-react';
import { getScopedStorageKey } from '../../../services/authSession';
import { SearchBar } from '../../../components/shared/SearchBar';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import type { ProjectWorkspaceModel as Project } from '../../../types/apiModels';
import { ProjectCardMenu } from './ProjectCardMenu';

interface Props {
  projects: Project[];
  onOpen: (p: Project) => void;
  onRename: (p: Project) => void;
  onArchive: (p: Project) => void;
  onDelete: (p: Project) => void;
}

function readFavorites(key: string): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}

export function ProjectDirectory({ projects, onOpen, onRename, onArchive, onDelete }: Props) {
  const [query, setQuery] = React.useState('');
  const [grid, setGrid] = React.useState(false);
  const [filter, setFilter] = React.useState<'All' | 'Archived' | 'Favorites'>('All');
  const [sort, setSort] = React.useState('Recent');
  const key = getScopedStorageKey('qualyntra:favorite-projects');
  const [favorites, setFavorites] = React.useState(() => readFavorites(key));
  const toggle = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id];
    setFavorites(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Session-only when storage is unavailable. */ }
  };

  const term = query.trim().toLowerCase();
  const matches = projects.filter(p => [p.name, p.description, p.projectKey].some(value => value?.toLowerCase().includes(term)));
  const groups = {
    All: matches,
    Favorites: matches.filter(p => favorites.includes(p.id)),
    Archived: matches.filter(p => p.uiStatus === 'archived'),
  };
  const visible = [...groups[filter]].sort((a, b) => {
    if (sort === 'Name') return a.name.localeCompare(b.name);
    if (sort === 'Updated') return b.updatedAt - a.updatedAt;
    return Number(a.uiStatus === 'archived') - Number(b.uiStatus === 'archived') ||
      b.lastOpenedAt - a.lastOpenedAt || b.updatedAt - a.updatedAt;
  });

  if (!projects.length) return (
    <div className="rounded-lg border bg-surface py-8">
      <EmptyState title="Start your first project" icon={<Folder size={36} />}
        description="Create a project to import an API, configure an environment and run your first tests." />
    </div>
  );

  return (
    <section aria-label="Project directory">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBar value={query} onChange={setQuery} placeholder="Search projects..." className="w-full sm:w-72" />
        <div className="flex rounded-lg border bg-surface p-1" role="group" aria-label="Filter projects">
          {(Object.keys(groups) as (keyof typeof groups)[]).map(name => (
            <button key={name} onClick={() => setFilter(name)} aria-pressed={name === filter}
              className="rounded-md px-2 py-1.5 text-support text-text-secondary aria-pressed:bg-selected aria-pressed:font-medium aria-pressed:text-primary">
              {name} <span className="tabular-nums">{groups[name].length}</span>
            </button>
          ))}
        </div>
        <select className="rounded-lg border bg-surface px-3 lg:ml-auto" aria-label="Sort projects"
          value={sort} onChange={event => setSort(event.target.value)}>
          <option value="Recent">Recently opened</option><option value="Updated">Last updated</option><option value="Name">Name A–Z</option>
        </select>
        <div className="flex rounded-lg border bg-surface p-1" role="group" aria-label="Project layout">
          {[List, LayoutGrid].map((Icon, index) => (
            <button key={index} className="rounded-md p-2 text-text-secondary aria-pressed:bg-selected aria-pressed:text-primary"
              aria-label={index ? 'Grid view' : 'List view'} aria-pressed={grid === !!index} onClick={() => setGrid(!!index)}>
              <Icon size={16} />
            </button>
          ))}
        </div>
      </div>
      {!visible.length && <EmptyState title="No matching projects"
        description={filter === 'Favorites' ? 'Use the star beside a project to save it here.' : 'Try another search or filter.'}
        action={{ label: 'Show all projects', onClick: () => { setFilter('All'); setQuery(''); } }} />}
      <ul className={grid ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3' : 'divide-y rounded-lg border bg-surface'}>
        {visible.map(p => {
          const archived = p.uiStatus === 'archived';
          const favorite = favorites.includes(p.id);
          const identity = <span className="min-w-0">
            <span className="block truncate font-semibold text-heading">{p.name}</span>
            <span className="block truncate text-support text-text-secondary">{p.description || p.projectKey}</span>
          </span>;
          return (
            <li key={p.id} className={grid ? 'flex min-w-0 flex-col gap-4 rounded-lg border bg-surface p-5' :
              'flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-surface-secondary'}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <button aria-pressed={favorite} aria-label={'Favorite ' + p.name} onClick={() => toggle(p.id)}
                  className="rounded-md p-1.5 text-text-secondary hover:bg-selected aria-pressed:text-primary">
                  <Star size={16} fill={favorite ? 'currentColor' : 'none'} />
                </button>
                {archived ? identity : <button onClick={() => onOpen(p)} aria-label={'Open project ' + p.name}
                  className="flex min-w-0 flex-1 text-left hover:underline">{identity}</button>}
              </div>
              <div className={grid ? 'flex flex-wrap gap-4' : 'order-last flex w-full gap-5 pl-11 lg:order-none lg:w-auto lg:pl-0'}>
                {(['Opened', 'Updated'] as const).map(label => {
                  const date = new Date(label === 'Opened' ? p.lastOpenedAt : p.updatedAt);
                  return <div key={label} className="min-w-24 text-support">
                    <span className="block text-xs text-text-secondary">{label}</span>
                    {label === 'Opened' && !p.lastOpenedAt ? 'Never' : <time title={date.toLocaleString()}>{date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>}
                  </div>;
                })}
              </div>
              <div className="flex items-center justify-between gap-2 lg:min-w-36">
                <span className={'text-support ' + (archived ? 'text-text-secondary' : 'text-success')}>{archived ? 'Archived' : 'Active'}</span>
                {archived ? <Button size="sm" variant="outline" onClick={() => onArchive(p)}>Restore</Button> :
                  <ProjectCardMenu onRename={() => onRename(p)} onToggleArchive={() => onArchive(p)} onDelete={() => onDelete(p)} />}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
