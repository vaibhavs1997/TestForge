import { updateDatasetRow, deleteDatasetRow, reserveDatasetRow } from './DatasetRowMutations.js';
import { insertDatasetRows } from './DatasetRowWrites.js';
import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import { queryDatasetRowPage, queryDatasetRowDuplicate } from './DatasetRowPageQuery.js';
import type { RowPageOptions } from '../../application/test-data/RowPage.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import type { PostgresClient, PostgresConnection } from '../database/PostgresConnection.js';
import { AppError } from '../../shared/errors.js';
import * as files from './JsonFileStore.js';
import { collectionFor, readCollection, replaceCollection } from './WorkspaceCollections.js';

export interface StoredEntity {
  slot: string;
  entity: { id: string; projectId: string | null };
}

interface EntityRepository {
  restoreEntities(rows: StoredEntity[]): Promise<void>;
  storedEntities(): StoredEntity[];
}

const transaction = new AsyncLocalStorage<{ db: PostgresConnection; client: PostgresClient; active: boolean }>();
function current() {
  const context = transaction.getStore();
  if (context && !context.active) throw new AppError(503, 'Workspace transaction has ended.');
  return context?.client;
}

// A repository call may read, filter and rewrite a collection in separate steps.
// Keep those steps and nested repository calls on the same PostgreSQL transaction.
export class WorkspaceStore {
  private enabled = false;
  constructor(private readonly db?: PostgresConnection) {}

  isDatabaseBacked() { return this.enabled; }

  async initialize(): Promise<void> {
    if (!this.db) return;
    const result = await this.db.query('SELECT version FROM testforge.project_registry');
    const version = result.rows[0]?.version;
    if (version !== 1 && version !== 2 && version !== 3) throw new Error('Unsupported project registry version.');
    this.enabled = version >= 2;
  }

  async run<T>(work: () => Promise<T>, write = true, historyProjectId?: string): Promise<T> {
    const db = this.db;
    if (!db || !this.enabled) return work();
    const parent = transaction.getStore();
    if (historyProjectId && !/^[\w-]{1,128}$/.test(historyProjectId)) throw new Error('Invalid project identifier.');
    if (parent?.db === db && parent.active) {
      if (write && historyProjectId) await parent.client.query('SELECT pg_advisory_xact_lock(74632016,hashtext($1))', [historyProjectId]);
      return work();
    }
    try {
      return await db.withTransaction(async client => {
        // History replaces one project snapshot. Legacy repositories still need the global writer lock.
        if (write && historyProjectId) await client.query('SELECT pg_advisory_xact_lock(74632016,hashtext($1))', [historyProjectId]);
        else if (write) await client.query('SELECT pg_advisory_xact_lock(74632012)');
        const context = { db, client, active: true };
        try { return await transaction.run(context, work); }
        finally { context.active = false; }
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && !('code' in error) && !('severity' in error) &&
          /^(.* with id [\w-]+ not found|.* already exists)$/.test(error.message)) throw error;
      throw new AppError(503, 'Workspace storage is unavailable.');
    }
  }

  // Restore a fresh instance per transaction so failed writes cannot leak into later reads.
  entities<T extends EntityRepository>(name: string, factory: () => T): T {
    const fallback = factory();
    if (!this.db) return fallback;
    return new Proxy(fallback, {
      get: (target, key) => {
        const method = Reflect.get(target, key);
        if (typeof key !== 'string' || typeof method !== 'function' || method.constructor.name !== 'AsyncFunction') return method;
        return (...args: unknown[]) => {
          if (!this.enabled) return method.apply(target, args);
          const write = !/^(find|list|exists|check|get)/.test(key);
          return this.run(async () => {
            const client = current()!;
            const result = await client.query<StoredEntity>(
              'SELECT slot, payload AS entity FROM testforge.workspace_entities WHERE repository=$1 ORDER BY ordinal', [name]);
            const instance = factory();
            await instance.restoreEntities(result.rows);
            const output = await method.apply(instance, args);
            if (write) {
              const values = [name, JSON.stringify(instance.storedEntities())];
              await client.query(`DELETE FROM testforge.workspace_entities AS stored WHERE repository=$1
                AND NOT EXISTS (SELECT FROM jsonb_array_elements($2::jsonb) AS item
                  WHERE item->>'slot'=stored.slot AND item->'entity'->>'id'=stored.id)`, values);
              await client.query(`INSERT INTO testforge.workspace_entities AS stored(repository,slot,id,project_id,payload,ordinal)
                SELECT $1,item->>'slot',item->'entity'->>'id',item->'entity'->>'projectId',item->'entity',position-1
                FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS entries(item,position)
                ON CONFLICT (repository,slot,id) DO UPDATE SET payload=excluded.payload,ordinal=excluded.ordinal,
                  project_id=excluded.project_id WHERE stored.payload IS DISTINCT FROM excluded.payload OR stored.ordinal<>excluded.ordinal`, values);
            }
            return output;
          }, write);
        };
      },
    });
  }

  bind<T extends object>(repository: T): T {
    if (!this.db) return repository;
    return new Proxy(repository, {
      get: (target, key) => {
        const method = Reflect.get(target, key);
        if (typeof method !== 'function' || typeof key !== 'string' || method.constructor.name !== 'AsyncFunction') return method;
        return (...args: unknown[]) => this.run(() => method.apply(target, args), !/^(find|list|exists|check|get|load)/.test(key));
      },
    });
  }
}

export async function workspaceDirectories(root: string): Promise<string[]> {
  const client = current();
  if (!client) return fs.existsSync(root)
    ? fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name) : [];
  const { rows } = await client.query("SELECT DISTINCT scope FROM testforge.workspace_records WHERE split_part(collection,'/',1)=$1 ORDER BY scope",
    [path.basename(root)]);
  return rows.map(row => row.scope);
}

export async function pipelineFiles(root: string, projectId: string): Promise<string[]> {
  const client = current();
  if (!client) return fs.existsSync(root) ? fs.readdirSync(root).filter(file => file.endsWith('.json')) : [];
  const { rows } = await client.query("SELECT scope FROM testforge.workspace_records WHERE collection='pipelines/item' AND project_id=$1", [projectId]);
  return rows.map(row => row.scope + '.json');
}

export async function removePipeline(file: string): Promise<boolean> {
  const client = current();
  if (!client) {
    if (!fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    return true;
  }
  const key = collectionFor(file);
  const result = await client.query('DELETE FROM testforge.workspace_records WHERE collection=$1 AND scope=$2 RETURNING ordinal', [key.name, key.scope]);
  return result.rows.length > 0;
}

export async function readJsonFile<T>(file: string, fallback: T): Promise<T> {
  const client = current();
  return client ? readCollection(client, collectionFor(file), fallback) : files.readJsonFile(file, fallback);
}

export async function writeJsonFile<T>(file: string, value: T): Promise<void> {
  const client = current();
  if (client) await replaceCollection(client, collectionFor(file), value);
  else await files.writeJsonFile(file, value);
}

export function readJsonArray<T>(file: string): Promise<T[]> {
  return current() ? readJsonFile<T[]>(file, []) : files.readJsonArray<T>(file);
}

export const writeJsonArray = writeJsonFile;

export async function updateJsonArray<T>(file: string, fallback: T[], update: (rows: T[]) => T[] | Promise<T[]>): Promise<T[]> {
  if (!current()) return files.updateJsonArray(file, fallback, update);
  const next = await update(await readJsonFile(file, fallback));
  await writeJsonFile(file, next);
  return next;
}

export async function readDatasetRowPage(projectId: string, datasetId: string, options: RowPageOptions) {
  const client = current();
  return client ? queryDatasetRowPage(client, projectId, datasetId, options) : null;
}

export async function readDatasetRowDuplicate(projectId: string, datasetId: string, rowId: string, field: string, value: string | number | boolean) {
  const client = current();
  return client ? queryDatasetRowDuplicate(client, projectId, datasetId, rowId, field, value) : null;
}

export async function writeDatasetRows(projectId: string, rows: DatasetRowEntity[]): Promise<boolean> {
  const client = current();
  if (!client) return false;
  await insertDatasetRows(client, projectId, rows);
  return true;
}

export async function changeDatasetRow(id: string, patch: Partial<DatasetRowEntity>) {
  const client = current();
  return client ? { row: await updateDatasetRow(client, id, patch) } : null;
}
export async function removeDatasetRow(id: string): Promise<boolean> {
  const client = current();
  if (!client) return false;
  await deleteDatasetRow(client, id);
  return true;
}
export async function claimDatasetRow(projectId: string, datasetId: string, consumerId: string) {
  const client = current();
  return client ? { row: await reserveDatasetRow(client, projectId, datasetId, consumerId) } : null;
}

export async function findDatasetRow(id: string): Promise<{ row: DatasetRowEntity | null } | null> {
  const client = current();
  if (!client) return null;
  const result = await client.query<{ payload: DatasetRowEntity }>(
    "SELECT payload FROM testforge.workspace_records WHERE collection='test-data/rows' AND payload->>'id'=$1 ORDER BY scope, ordinal LIMIT 1", [id]);
  return { row: result.rows[0]?.payload ?? null };
}

/** Access to the current workspace transaction for targeted repositories. */
export function workspaceTransactionClient(): PostgresClient {
  const client = current();
  if (!client) throw new AppError(503, 'Shared workspace transaction is required.');
  return client;
}

/** Reuse a transaction when a nested adapter targets the same database. */
export function workspaceTransactionFor(db: PostgresConnection): PostgresClient | undefined {
  const context = transaction.getStore();
  if (!context || context.db !== db) return undefined;
  return current();
}
