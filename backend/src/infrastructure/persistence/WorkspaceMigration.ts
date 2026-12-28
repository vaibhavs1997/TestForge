import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';
import { collections, collectionFor, replaceCollection, workspaceSchema } from './WorkspaceCollections.js';

function children(dir: string): string[] {
  if (!existsSync(dir)) return [];
  if (lstatSync(dir).isSymbolicLink()) throw new Error('Unexpected workspace link.');
  return readdirSync(dir, { withFileTypes: true }).map(entry => {
    if (entry.isSymbolicLink() || entry.name.endsWith('.lock')) throw new Error('Unsafe or busy workspace.');
    return entry.name;
  }).sort();
}

function* sources() {
  // Datasets must be imported before resolving legacy column/profile ownership.
  for (const [group, types] of Object.entries(collections)) {
    const root = join('data', group);
    const scopes = children(root);
    for (const scope of scopes) {
      const dir = join(root, scope);
      if (!lstatSync(dir).isDirectory()) throw new Error('Invalid workspace layout.');
      for (const file of children(dir)) {
        if (file.endsWith('.json') && !types.includes(file.slice(0, -5))) throw new Error('Unknown workspace JSON.');
      }
    }
    for (const type of types) {
      for (const scope of scopes) {
        const file = join(root, scope, type + '.json');
        if (existsSync(file)) yield file;
      }
    }
  }
  for (const group of ['pipelines', 'webhooks']) {
    const root = join('data', group);
    for (const file of children(root)) if (file.endsWith('.json')) yield join(root, file);
  }
}

export async function migrateWorkspaces(db: PostgresConnection, apply: boolean) {
  await checkProjectDatabase(db, true);
  let count = 0;
  const dryRun = new Error('Validation rollback');
  try {
    return await db.withTransaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(74632011)');
      const { rows } = await client.query('SELECT version FROM testforge.project_registry FOR UPDATE');
      if ([2,3].includes(rows[0]?.version)) return { count: 0, status: 'already applied' };
      if (rows[0]?.version !== 1) throw new Error('Expected registry version 1.');
      await client.query(workspaceSchema);
      for (const file of sources()) {
        const value = JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/, ''));
        const key = collectionFor(file);
        if (key.name === 'test-data/canonical-field-analysis' && !Array.isArray(value?.inputs)) {
          throw new Error('Invalid analysis snapshot.');
        }
        count += await replaceCollection(client, key, value);
      }
      const verified = await client.query('SELECT count(*)::int AS count FROM testforge.workspace_records');
      if (verified.rows[0].count !== count) throw new Error('Workspace record count mismatch.');
      await client.query('UPDATE testforge.project_registry SET version=2');
      if (!apply) throw dryRun;
      return { count, status: 'applied' };
    });
  } catch (error) {
    if (error === dryRun) return { count, status: 'validated and rolled back' };
    throw error;
  }
}
