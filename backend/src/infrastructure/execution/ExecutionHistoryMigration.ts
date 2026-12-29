import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';
import { historyDigest, type HistoryEntry } from './ExecutionHistoryRepository.js';

export function validateExecutionHistory(projectId: string, rows: unknown): HistoryEntry[] {
  if (!/^[\w-]{1,128}$/.test(projectId) || !Array.isArray(rows)) throw new Error('Invalid execution history.');
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || row.projectId !== projectId || typeof row.runId !== 'string' || !row.runId ||
        ids.has(row.runId) || !Number.isSafeInteger(row.recordedAt) || !row.evidence ||
        typeof row.evidence !== 'object' || Array.isArray(row.evidence)) throw new Error('Invalid execution history.');
    const { sha256, ...entry } = row;
    if (typeof sha256 !== 'string' || historyDigest(entry) !== sha256) throw new Error('Execution history integrity check failed.');
    ids.add(row.runId);
  }
  return rows;
}

function legacySources(): Map<string, HistoryEntry[]> {
  const root = join(process.cwd(), 'data', 'execution-history');
  const result = new Map<string, HistoryEntry[]>();
  if (!existsSync(root)) return result;
  if (lstatSync(root).isSymbolicLink()) throw new Error('Invalid history source.');
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('Invalid history source.');
    const file = join(root, entry.name, 'entries.json');
    if (!existsSync(file)) continue;
    if (!lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()) throw new Error('Invalid history source.');
    result.set(entry.name, validateExecutionHistory(entry.name, JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))));
  }
  return result;
}

export async function migrateExecutionHistory(db: PostgresConnection, apply: boolean, allowEmpty = false) {
  await checkProjectDatabase(db, true);
  const legacy = legacySources();
  const rollback = new Error('Validation rollback');
  let count = 0;
  try {
    return await db.withTransaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(74632015)');
      const registry = await client.query('SELECT version FROM testforge.project_registry');
      if (![2, 3].includes(registry.rows[0]?.version)) throw new Error('Workspace upgrade required.');
      await client.query(`CREATE TABLE IF NOT EXISTS testforge.execution_history_state (
        singleton boolean PRIMARY KEY CHECK(singleton), source_hash text NOT NULL
      ); CREATE TABLE IF NOT EXISTS testforge.execution_history (
        project_id text NOT NULL REFERENCES testforge.projects(id) ON DELETE CASCADE,
        run_id text NOT NULL, recorded_at bigint NOT NULL, payload jsonb NOT NULL,
        PRIMARY KEY(project_id,run_id)
      ); CREATE INDEX IF NOT EXISTS execution_history_page ON testforge.execution_history(project_id,recorded_at DESC,run_id DESC)`);
      if ((await client.query('SELECT 1 FROM testforge.execution_history_state WHERE singleton')).rows.length) {
        return { count: 0, status: 'already applied' };
      }
      if ((await client.query('SELECT 1 FROM testforge.execution_history LIMIT 1')).rows.length) throw new Error('History destination is not empty.');
      const shared = (await client.query<{ scope: string; payload: HistoryEntry }>(
        "SELECT scope,payload FROM testforge.workspace_records WHERE collection='execution-history/entries' ORDER BY scope,ordinal")).rows;
      const grouped = new Map<string, HistoryEntry[]>();
      for (const row of shared) grouped.set(row.scope, [...(grouped.get(row.scope) ?? []), row.payload]);
      if (allowEmpty && (legacy.size || grouped.size)) throw new Error('--empty requires an empty source.');
      if (!allowEmpty && !legacy.size && !grouped.size) throw new Error('History source missing. Use --empty only for a fresh installation.');
      // Workspace records are authoritative after the workspace migration.
      for (const [id, rows] of legacy) if (!grouped.has(id)) grouped.set(id, rows);
      for (const [id, rows] of grouped) {
        for (const row of validateExecutionHistory(id, rows)) {
          await client.query('INSERT INTO testforge.execution_history(project_id,run_id,recorded_at,payload) VALUES ($1,$2,$3,$4)',
            [id, row.runId, row.recordedAt, JSON.stringify(row)]);
          count++;
        }
      }
      const hash = createHash('sha256').update(JSON.stringify([...grouped])).digest('hex');
      await client.query('INSERT INTO testforge.execution_history_state(singleton,source_hash) VALUES (true,$1)', [hash]);
      if (!apply) throw rollback;
      return { count, status: 'applied' };
    });
  } catch (error) {
    if (error === rollback) return { count, status: 'validated and rolled back' };
    throw error;
  }
}

export async function checkSharedExecutionHistory(db?: PostgresConnection) {
  if (process.env.TESTFORGE_SHARED_EXECUTION_HISTORY !== 'true') return;
  if (!db) throw new Error('Shared execution history requires PostgreSQL.');
  try {
    if (!(await db.query('SELECT 1 FROM testforge.execution_history_state WHERE singleton')).rows.length) throw new Error();
    await db.query('SELECT run_id FROM testforge.execution_history LIMIT 0');
  } catch { throw new Error('Shared execution history is unavailable. Run its offline migration first.'); }
}
