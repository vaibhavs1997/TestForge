import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readJsonArray, updateJsonArray, WorkspaceStore } from '../../infrastructure/persistence/WorkspaceStore.js';
import { ValidationError, NotFoundError } from '../../shared/errors.js';
import type { AuthContext } from '../../interfaces/middleware/auth.js';
import type { ProjectRecord } from '../../domain/project/ProjectRecord.js';

export type TeamRole = 'viewer' | 'editor' | 'admin';
export type TeamPermission = 'project:read' | 'project:write' | 'execution:run' | 'team:manage' | 'project:delete';
const permissions: Record<TeamRole, TeamPermission[]> = {
  viewer: ['project:read'], editor: ['project:read','project:write','execution:run'],
  admin: ['project:read','project:write','execution:run','team:manage','project:delete'],
};
export interface ProjectTeam {
  id: string;
  projectId: string;
  name: string;
  role: TeamRole;
  members: string[];
  permissions?: TeamPermission[];
}

export function validRole(role: unknown): role is TeamRole {
  return role === 'viewer' || role === 'editor' || role === 'admin';
}

export class ProjectTeamService {
  constructor(private readonly store: WorkspaceStore) {}
  private file(projectId: string) {
    if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(projectId) || projectId.endsWith('.')) throw new ValidationError('Invalid project ID.');
    return join(process.cwd(), 'data', 'access', projectId, 'teams.json');
  }
  list(projectId: string) {
    return this.store.run(() => readJsonArray<ProjectTeam>(this.file(projectId)), false);
  }
  async capabilities(project: ProjectRecord, auth: AuthContext): Promise<TeamPermission[]> {
    if (!project.tenantId || auth.tenantId !== project.tenantId) return [];
    const teams = await this.list(project.id);
    return [...new Set(teams.filter(t => t.members.includes(auth.subject)).flatMap(t =>
      permissions[t.role].filter(p => !t.permissions || t.permissions.includes(p))))];
  }
  private grants(value: unknown, role: TeamRole): TeamPermission[] | undefined {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value) || value.some(p => !permissions[role].includes(p)) || !value.includes('project:read')) {
      throw new ValidationError('Permissions must include project:read and be allowed by the team role.');
    }
    return [...new Set(value)] as TeamPermission[];
  }
  async role(project: ProjectRecord, auth: AuthContext): Promise<TeamRole | null> {
    if (!project.tenantId || auth.tenantId !== project.tenantId) return null;
    const teams = await this.list(project.id);
    const roles = teams.filter(t => t.members.includes(auth.subject)).map(t => t.role);
    return roles.includes('admin') ? 'admin' : roles.includes('editor') ? 'editor' : roles.includes('viewer') ? 'viewer' : null;
  }
  async create(projectId: string, name: unknown, role: unknown, members: unknown, grants?: unknown) {
    if (typeof name !== 'string' || !name.trim() || name.length > 100 || !validRole(role)) throw new ValidationError('Invalid team name or role.');
    const ids = this.members(members);
    const team: ProjectTeam = { id: randomUUID(), projectId, name: name.trim(), role, members: ids, permissions: this.grants(grants, role) };
    await this.store.run(() => updateJsonArray<ProjectTeam>(this.file(projectId), [], rows => [...rows, team]));
    return team;
  }
  private members(value: unknown): string[] {
    if (!Array.isArray(value) || value.length > 1000 || value.some(x => typeof x !== 'string' || !x.trim() || x.length > 256)) {
      throw new ValidationError('Members must be a list of subject identifiers.');
    }
    return [...new Set(value.map(x => x.trim()))];
  }
  async update(projectId: string, id: string, patch: { name?: unknown; role?: unknown; members?: unknown; permissions?: unknown }) {
    if (patch.name !== undefined && (typeof patch.name !== 'string' || !patch.name.trim() || patch.name.length > 100)) throw new ValidationError('Invalid team name.');
    if (patch.role !== undefined && !validRole(patch.role)) throw new ValidationError('Invalid team role.');
    const members = patch.members === undefined ? undefined : this.members(patch.members);
    let updated: ProjectTeam | undefined;
    await this.store.run(() => updateJsonArray<ProjectTeam>(this.file(projectId), [], rows => {
      const team = rows.find(t => t.id === id);
      if (!team) throw new NotFoundError('Team not found.');
      updated = { ...team, name: typeof patch.name === 'string' ? patch.name.trim() : team.name,
        role: validRole(patch.role) ? patch.role : team.role, members: members ?? team.members,
        permissions: this.grants(patch.permissions === undefined ? team.permissions : patch.permissions,
          validRole(patch.role) ? patch.role : team.role) };
      return rows.map(t => t.id === id ? updated! : t);
    }));
    return updated!;
  }
  async remove(projectId: string, id: string) {
    await this.store.run(() => updateJsonArray<ProjectTeam>(this.file(projectId), [], rows => {
      if (!rows.some(t => t.id === id)) throw new NotFoundError('Team not found.');
      return rows.filter(t => t.id !== id);
    }));
  }
}
