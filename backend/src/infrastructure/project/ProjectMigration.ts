import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProjectRecord } from '../../domain/project/ProjectRecord.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { checkProjectId, insertProject } from './PostgresProjectRepository.js';
import { discoverProjectIdsFromData } from './projectDataPaths.js';

const schema = `
  CREATE SCHEMA IF NOT EXISTS testforge;
  CREATE TABLE IF NOT EXISTS testforge.project_registry (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    version integer NOT NULL, volume_id uuid NOT NULL, source_hash text NOT NULL
  );
  CREATE TABLE IF NOT EXISTS testforge.projects (
    id text PRIMARY KEY, name text NOT NULL CHECK (btrim(name) <> ''),
    project_key text NOT NULL CHECK (btrim(project_key) <> ''), description text,
    status text NOT NULL CHECK (status IN ('active','archived')), owner_id text, tenant_id text,
    last_opened_at bigint, created_at bigint NOT NULL, updated_at bigint NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS project_key_unique ON testforge.projects (lower(project_key));
  CREATE UNIQUE INDEX IF NOT EXISTS project_id_unique ON testforge.projects (lower(id));
  CREATE INDEX IF NOT EXISTS project_owner ON testforge.projects (tenant_id,owner_id);
  CREATE TABLE IF NOT EXISTS testforge.retired_projects (id text PRIMARY KEY);
`;

export function validateProjectRegistry(value: unknown): asserts value is ProjectRecord[] {
  if (!Array.isArray(value)) throw new Error('Expected a JSON project array.');
  const ids = new Set<string>(), keys = new Set<string>();
  for (const row of value) {
    if (!row || typeof row !== 'object' ||
        [row.id, row.name, row.projectKey].some(field => typeof field !== 'string' || !field.trim()) ||
        [row.ownerId, row.tenantId, row.description].some(field => field != null && typeof field !== 'string') ||
        ![undefined, 'active', 'archived'].includes(row.status) ||
        !Number.isSafeInteger(row.createdAt) || !Number.isSafeInteger(row.updatedAt) ||
        (row.lastOpenedAt != null && !Number.isSafeInteger(row.lastOpenedAt))) {
      throw new Error('Invalid project metadata.');
    }
    if (Object.keys(row).some(key => !['id','name','projectKey','description','status','ownerId','tenantId',
      'lastOpenedAt','createdAt','updatedAt'].includes(key))) throw new Error('Unsupported project metadata.');
    checkProjectId(row.id);
    const id = row.id.toLowerCase(), key = row.projectKey.toLowerCase();
    if (ids.has(id) || keys.has(key)) throw new Error('Duplicate project ID or key.');
    ids.add(id);
    keys.add(key);
  }
}

const registry = join('data', 'projects', 'projects.json');
const marker = join('data', 'projects', 'postgres-volume-id');

function source() {
  const raw = existsSync(registry) ? readFileSync(registry, 'utf8') : '[]';
  const rows: unknown = JSON.parse(raw);
  validateProjectRegistry(rows);
  return { rows, hash: createHash('sha256').update(raw).digest('hex') };
}

export async function migrateProjects(db: PostgresConnection, apply = false) {
  const { rows, hash } = source();
  const ids = new Set(rows.map(row => row.id));
  const bound = existsSync(marker);
  if (!bound && discoverProjectIdsFromData().some(id => !ids.has(id))) {
    throw new Error('Unregistered project directories require review before import.');
  }
  const volume = bound ? readFileSync(marker, 'utf8').trim() : randomUUID();
  if (!apply) return { count: rows.length, status: 'validated' };
  return db.withTransaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(74632011)');
    await client.query(schema);
    const current = await client.query('SELECT version,volume_id,source_hash FROM testforge.project_registry');
    if (current.rows.length) {
      const saved = current.rows[0];
      if (!bound || ![1,2,3].includes(saved.version) || saved.volume_id !== volume || saved.source_hash !== hash) {
        throw new Error('Registry already bound to a different volume or source.');
      }
      return { count: rows.length, status: 'already applied' };
    }
    if (bound) throw new Error('Bound volume cannot initialize a different database.');
    const occupied = await client.query('SELECT id FROM testforge.projects UNION ALL SELECT id FROM testforge.retired_projects LIMIT 1');
    if (occupied.rows.length) throw new Error('Destination must be empty.');
    for (const row of rows) await insertProject(client, row);
    await client.query('INSERT INTO testforge.project_registry(version,volume_id,source_hash) VALUES (1,$1,$2)', [volume,hash]);
    // Fail closed if the final commit is interrupted. Never bind a second volume silently.
    mkdirSync(join('data','projects'), { recursive: true });
    writeFileSync(marker, volume, { flag: 'wx', mode: 0o600 });
    return { count: rows.length, status: 'applied' };
  });
}

export async function checkProjectDatabase(db: PostgresConnection, startup = false): Promise<void> {
  try {
    const volume = readFileSync(marker, 'utf8').trim();
    const result = await db.query(`SELECT source_hash FROM testforge.project_registry
      WHERE version IN (1,2,3) AND volume_id=$1
      AND (version=1 OR (to_regclass('testforge.workspace_records') IS NOT NULL
        AND has_table_privilege(to_regclass('testforge.workspace_records'),'SELECT')
        AND has_table_privilege(to_regclass('testforge.workspace_entities'),'SELECT')))
      AND (version<>3 OR (to_regclass('testforge.durable_jobs') IS NOT NULL
        AND has_table_privilege(to_regclass('testforge.durable_jobs'),'SELECT')
        AND has_table_privilege(to_regclass('testforge.scheduler_leases'),'SELECT')))
      AND has_table_privilege('testforge.projects','SELECT')
      AND has_table_privilege('testforge.retired_projects','SELECT')`, [volume]);
    if (!result.rows.length || (startup && source().hash !== result.rows[0].source_hash)) throw new Error();
  } catch {
    throw new Error('Project database unavailable or unmatched. Verify the offline project migration.');
  }
}
