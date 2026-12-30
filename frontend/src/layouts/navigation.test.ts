import { describe, expect, it } from 'vitest';
import { projectModules } from '../routes/paths';
import { destinations, workspace } from './navigation';

describe('workspace navigation', () => {
  it('keeps all project modules reachable with six destinations', () => {
    expect(destinations).toHaveLength(6);
    for (const module of Object.values(projectModules)) {
      if (module === 'environment') continue; // Redirect handled by ProjectRoutes
      const { page, links } = workspace('/projects/demo/' + module);
      expect(page, module).toBeDefined();
      expect(links.every(link => link.to.startsWith('/projects/demo/'))).toBe(true);
    }
  });

  it('resolves nested routes, aliases and the project index', () => {
    expect(workspace('/projects/demo').page?.label).toBe('Overview');
    expect(workspace('/projects/demo/api-execution').page?.label).toBe('APIs');
    expect(workspace('/projects/demo/requirements/approved/').page?.group).toBe('Tests');
    expect(workspace('/projects/demo/execution/profiles').page?.label).toBe('Profiles');
    expect(workspace('/projects/demo/reports/123').detail).toBe('Report details');
    expect(workspace('/projects').links).toEqual([]);
  });
});
