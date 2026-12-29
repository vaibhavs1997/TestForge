import path from 'node:path';
import type { PostgresClient } from '../database/PostgresConnection.js';

// Stable logical collection names, independent of the absolute checkout path.
export const collections: Record<string, readonly string[]> = {
  access: ['teams'], quality: ['evaluation-datasets', 'evaluation-runs', 'reviews', 'test-proposals', 'ai-routing', 'ai-usage'], automation: ['workflows', 'mocks'], 'execution-history': ['entries'],
  apis: ['services', 'operations'], environments: ['environments'], requirements: ['requirements'],
  knowledge: ['business-rules', 'dependencies', 'documentation', 'flows', 'runtime-variables'],
  'test-data': ['datasets', 'columns', 'profiles', 'rows', 'mappings', 'field-data-rules', 'canonical-field-analysis'],
  analysis: ['analysis'], 'test-strategies': ['strategies'], 'test-designs': ['designs'],
  'execution-plans': ['plans'], executions: ['runs'], 'execution-profiles': ['profiles'],
  'test-case-history': ['history'], 'test-suites': ['suites'], assertions: ['assertions'], schedules: ['schedules'], reports: ['reports'],
  'ai-providers': ['providers'], providers: ['providers'],
};

export interface Collection {
  name: string;
  scope: string;
  single?: boolean;
}

export function collectionFor(file: string): Collection {
  const parts = path.relative(path.resolve('data'), path.resolve(file)).split(path.sep);
  const [group, scope, filename] = parts;
  if (parts.length === 2 && group === 'pipelines' && scope.endsWith('.json')) {
    return { name: 'pipelines/item', scope: scope.slice(0, -5), single: true };
  }
  if (parts.length === 2 && group === 'webhooks' && scope === 'webhooks.json') {
    return { name: 'webhooks/items', scope: 'all' };
  }
  if (parts.length === 3 && filename.endsWith('.json') &&
      Object.prototype.hasOwnProperty.call(collections, group) && collections[group].includes(filename.slice(0, -5))) {
    return { name: group + '/' + filename.slice(0, -5), scope, single: filename === 'canonical-field-analysis.json' };
  }
  throw new Error('Unrecognized workspace collection.');
}

export const workspaceSchema = `
  CREATE TABLE testforge.workspace_entities (
    repository text NOT NULL, slot text NOT NULL, id text NOT NULL,
    project_id text REFERENCES testforge.projects(id) ON DELETE CASCADE,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
    ordinal integer NOT NULL CHECK (ordinal >= 0),
    PRIMARY KEY(repository,slot,id),
    CHECK (project_id IS NOT NULL OR slot IN ('templates','plugins'))
  );
  CREATE INDEX workspace_entity_owner ON testforge.workspace_entities(project_id,repository);
  CREATE TABLE testforge.workspace_records (
    collection text NOT NULL, scope text NOT NULL, ordinal integer NOT NULL CHECK (ordinal >= 0),
    project_id text NOT NULL REFERENCES testforge.projects(id) ON DELETE CASCADE,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
    PRIMARY KEY (collection,scope,ordinal)
  );
  CREATE INDEX workspace_owner ON testforge.workspace_records(project_id,collection);
  CREATE INDEX workspace_record_id ON testforge.workspace_records(collection,(payload->>'id'));
  CREATE UNIQUE INDEX workspace_dataset_id ON testforge.workspace_records((payload->>'id'))
    WHERE collection='test-data/datasets';
`;

export async function readCollection<T>(client: PostgresClient, key: Collection, fallback: T): Promise<T> {
  const result = await client.query('SELECT payload FROM testforge.workspace_records WHERE collection=$1 AND scope=$2 ORDER BY ordinal',
    [key.name, key.scope]);
  if (!result.rows.length) return fallback;
  return (key.single ? result.rows[0].payload : result.rows.map(row => row.payload)) as T;
}

export async function replaceCollection(client: PostgresClient, key: Collection, data: unknown): Promise<number> {
  const { name, scope } = key;
  const rows = key.single ? [data] : data;
  if (!Array.isArray(rows)) throw new Error('Expected an array of workspace records.');
  const indirect = name === 'test-data/columns' || name === 'test-data/profiles';
  const global = name === 'pipelines/item' || name === 'webhooks/items';
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Invalid workspace record.');
    if (!indirect && !global && row.projectId !== undefined && row.projectId !== scope) throw new Error('Project ownership mismatch.');
    if (global && !row.projectId) throw new Error('Missing project ownership.');
    if (name === 'pipelines/item' && row.id !== scope) throw new Error('Pipeline identifier mismatch.');
    if (name === 'ai-providers/providers' && row.apiKey) throw new Error('Move provider credentials to the secret store before migration.');
    if (name === 'test-data/datasets' && !row.id) throw new Error('Missing dataset identifier.');
    if (indirect && (!row.datasetId || row.datasetId.split('-')[0] !== scope)) throw new Error('Invalid dataset reference.');
  }
  // Legacy column and profile paths use a dataset prefix. Resolve the actual owner by full ID.
  const owner = indirect
    ? "(SELECT project_id FROM testforge.workspace_records WHERE collection='test-data/datasets' AND payload->>'id'=entry->>'datasetId')"
    : global ? "entry->>'projectId'" : '$2';
  await client.query('DELETE FROM testforge.workspace_records WHERE collection=$1 AND scope=$2 AND ordinal >= $3',
    [name, scope, rows.length]);
  if (rows.length) {
    await client.query(`INSERT INTO testforge.workspace_records AS stored(collection,scope,ordinal,project_id,payload)
      SELECT $1,$2,(position-1)::integer,${owner},entry FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS items(entry,position)
      ON CONFLICT (collection,scope,ordinal) DO UPDATE SET payload=excluded.payload,project_id=excluded.project_id
      WHERE stored.payload IS DISTINCT FROM excluded.payload OR stored.project_id<>excluded.project_id`,
    [name, scope, JSON.stringify(rows)]);
  }
  return rows.length;
}
