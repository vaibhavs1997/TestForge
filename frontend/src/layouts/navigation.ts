import { BarChart3, FolderOpen, LayoutDashboard, Library, ListChecks, Play } from 'lucide-react';
import { projectModulePath, type ProjectModule } from '../routes/paths';

export const destinations = [
  { label: 'Overview', module: 'overview', icon: LayoutDashboard },
  { label: 'APIs', module: 'apis', icon: FolderOpen },
  { label: 'Tests', module: 'requirements', icon: ListChecks },
  { label: 'Runs', module: 'execution', icon: Play },
  { label: 'Reports', module: 'reports', icon: BarChart3 },
  { label: 'Resources', module: 'testdata', icon: Library },
] as const;

export const settingsLinks = [
  ['AI providers', 'ai-providers'], ['Plugins', 'plugins'], ['Prompt builder', 'prompts'],
  ['Version history', 'versions'], ['Audit log', 'audit'],
] as const;

const related = [
  ['Recommendations', 'recommendations', 'Overview'],
  ['Pipeline', 'pipeline', 'Runs'],
  ['Test data', 'testdata', 'Resources'],
  ['Knowledge', 'knowledge', 'Resources'],
  ['Project context', 'context', 'Resources'],
  ['Notifications', 'notifications', 'Overview'],
] as const;

const sections = [
  ['Test cases', 'requirements', 'cases'],
  ['Approved', 'requirements', 'approved'], ['Archived', 'requirements', 'archived'],
  ['Analysis', 'requirements', 'analysis'], ['Assertions', 'requirements', 'assertions'],
  ['Suites', 'execution', 'suites'], ['Automation', 'execution', 'automation'],
  ['Quality intelligence', 'execution', 'quality'], ['Schedule', 'execution', 'scheduler'],
  ['Profiles', 'execution', 'profiles'],
] as const;

export interface Destination { label: string; to: string; group: string; keywords?: string; sidebar?: boolean }

export function projectLinks(id: string): Destination[] {
  const path = (module: ProjectModule, sub = '') => projectModulePath(id, module, sub);
  return [
    ...related.map(([label, module, group]) => ({ label, group, to: path(module), sidebar: module !== 'notifications' })),
    ...destinations.filter(d => d.module !== 'testdata').map(({ label, module }) =>
      ({ label, group: label, to: path(module), keywords: module })),
    ...sections.map(([label, module, sub]) => ({
      label, group: module === 'requirements' ? 'Tests' : 'Runs', to: path(module, sub), keywords: sub,
    })),
    ...settingsLinks.map(([label, module]) => ({ label, group: 'Project settings', to: path(module) })),
  ];
}

export function workspace(pathname: string) {
  const [, root, id, module, sub] = pathname.split('/');
  const projectId = root === 'projects' ? id : undefined;
  const links = projectId ? projectLinks(projectId) : [];
  const current = projectId ? projectModulePath(projectId,
    module === 'api-execution' ? 'apis' : (module || 'overview') as ProjectModule) : '';
  const page = links.find(link => link.to === pathname.replace(/\/$/, '')) ??
    links.find(link => link.to === current);
  return { projectId, links, page, detail: sub && module === 'reports' ? 'Report details' : undefined };
}
