import { randomUUID } from 'node:crypto';
import type { ProjectRecord } from '../../domain/project/ProjectRecord.js';
import type { ProjectRepository } from '../../domain/project/ProjectRepository.js';
import { allocateProjectIdentifiers, slugifyProjectKey } from '../../domain/project/projectIdentifiers.js';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import type { PostgresClient, PostgresConnection } from '../database/PostgresConnection.js';
import { deleteProjectDataOnDisk } from './projectDataPaths.js';

const fields = `id, name, project_key AS "projectKey", description, status,
  owner_id AS "ownerId", tenant_id AS "tenantId", last_opened_at::float8 AS "lastOpenedAt",
  created_at::float8 AS "createdAt", updated_at::float8 AS "updatedAt"`;

function record(row: ProjectRecord): ProjectRecord {
  return { ...row, description: row.description ?? undefined, ownerId: row.ownerId ?? undefined,
    tenantId: row.tenantId ?? undefined, lastOpenedAt: row.lastOpenedAt ?? undefined };
}

export function checkProjectId(id: string): void {
  if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(id) || id.endsWith('.')) {
    throw new ValidationError('Invalid project identifier.');
  }
}

export async function insertProject(client: PostgresClient, project: ProjectRecord): Promise<void> {
  checkProjectId(project.id);
  await client.query(`INSERT INTO testforge.projects
    (id,name,project_key,description,status,owner_id,tenant_id,last_opened_at,created_at,updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [project.id, project.name, project.projectKey, project.description, project.status ?? 'active',
    project.ownerId, project.tenantId, project.lastOpenedAt, project.createdAt, project.updatedAt]);
}

async function safely<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof AppError) throw error;
    if ((error as { code?: string })?.code === '23505') throw new ConflictError('Project ID or key already in use.');
    throw new AppError(503, 'Project storage is unavailable.');
  }
}

export class PostgresProjectRepository implements ProjectRepository {
  constructor(private readonly db: PostgresConnection) {}

  list(): Promise<ProjectRecord[]> {
    return safely(async () => {
      const result = await this.db.query<ProjectRecord>(`SELECT ${fields} FROM testforge.projects ORDER BY updated_at DESC, id`);
      return result.rows.map(record);
    });
  }

  // Only the offline importer may register legacy projects with their ownership.
  syncDiscoveredProjects() { return this.list(); }

  findById(id: string) {
    return safely(async () => {
      const result = await this.db.query<ProjectRecord>(`SELECT ${fields} FROM testforge.projects WHERE id=$1`, [id]);
      return result.rows[0] ? record(result.rows[0]) : null;
    });
  }

  create(input: Parameters<ProjectRepository['create']>[0]) {
    return safely(() => this.db.withTransaction(async client => {
      // Serialize name-based allocation with key changes and retirement of old IDs.
      await client.query('LOCK TABLE testforge.projects IN SHARE ROW EXCLUSIVE MODE');
      const { rows } = await client.query<{ id: string; projectKey: string }>(
        `SELECT id, project_key AS "projectKey" FROM testforge.projects
         UNION ALL SELECT id, '' FROM testforge.retired_projects`);
      const allocated = !input.id?.trim() && !input.projectKey?.trim()
        ? allocateProjectIdentifiers(input.name, rows.map(row => ({ ...row, id: row.id.toUpperCase() }))) : undefined;
      const now = Date.now();
      const project: ProjectRecord = {
        id: input.id?.trim() || allocated?.id || randomUUID(), name: input.name.trim(),
        projectKey: (input.projectKey?.trim() || allocated?.projectKey || slugifyProjectKey(input.name)).toLowerCase(),
        status: input.status ?? 'active', description: input.description?.trim(),
        ownerId: input.ownerId?.trim() || undefined, tenantId: input.tenantId?.trim() || undefined,
        lastOpenedAt: input.lastOpenedAt, createdAt: now, updatedAt: now,
      };
      if (rows.some(row => row.id.toLowerCase() === project.id.toLowerCase())) {
        throw new ConflictError('Project ID already in use or retired.');
      }
      await insertProject(client, project);
      return project;
    }));
  }

  update(id: string, patch: Parameters<ProjectRepository['update']>[1]) {
    return safely(async () => {
      const result = await this.db.query<ProjectRecord>(`UPDATE testforge.projects SET
        name=coalesce($2,name), project_key=coalesce($3,project_key), description=coalesce($4,description),
        status=coalesce($5,status), last_opened_at=coalesce($6,last_opened_at), updated_at=$7
        WHERE id=$1 RETURNING ${fields}`, [id, patch.name?.trim(), patch.projectKey?.trim().toLowerCase(),
        patch.description?.trim(), patch.status, patch.lastOpenedAt, Date.now()]);
      if (!result.rows.length) throw new NotFoundError('Project not found.');
      return record(result.rows[0]);
    });
  }

  async delete(id: string) {
    checkProjectId(id);
    await safely(() => this.db.withTransaction(async client => {
      const result = await client.query('DELETE FROM testforge.projects WHERE id=$1 RETURNING id', [id]);
      if (!result.rows.length) throw new NotFoundError('Project not found.');
      await client.query('INSERT INTO testforge.retired_projects(id) VALUES ($1)', [id]);
    }));
    // Never recycle IDs even if cleanup fails or an older project scope remains valid.
    try { deleteProjectDataOnDisk(id); }
    catch { throw new AppError(500, 'Project retired. Workspace cleanup requires administrator review.'); }
  }
}
