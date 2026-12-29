import { describe, expect, it, vi } from 'vitest';
import { WorkspaceStore } from '../persistence/WorkspaceStore.js';
import { ExecutionHistoryRepository, historyDigest, type HistoryEntry } from './ExecutionHistoryRepository.js';
import { validateExecutionHistory } from './ExecutionHistoryMigration.js';

function entry(runId: string, recordedAt: number): HistoryEntry {
  const body = { runId, projectId: 'p', recordedAt, evidence: { status: 'Completed' } };
  return { ...body, sha256: historyDigest(body) };
}

describe('shared execution history', () => {
  it('validates ownership, uniqueness and integrity before migration', () => {
    const row = entry('a', 1);
    expect(validateExecutionHistory('p', [row])).toEqual([row]);
    expect(() => validateExecutionHistory('other', [row])).toThrow();
    expect(() => validateExecutionHistory('p', [row, row])).toThrow();
    expect(() => validateExecutionHistory('p', [{ ...row, evidence: { status: 'Failed' } }])).toThrow();
  });
  it('uses bounded project queries and project locks for scoped writes', async () => {
    vi.stubEnv('TESTFORGE_SHARED_EXECUTION_HISTORY', 'true');
    const queries: { sql: string; args?: unknown[] }[] = [];
    const client = { async query(sql: string, args?: unknown[]) {
      queries.push({ sql, args });
      return { rows: sql.includes('SELECT payload FROM testforge.execution_history') ? [entry('c', 3), entry('b', 2), entry('a', 1)].map(payload => ({ payload })) : [] };
    } };
    const db = { query: async () => ({ rows: [{ version: 3 }] }), withTransaction: async (fn: (c: typeof client) => Promise<unknown>) => fn(client) };
    const store = new WorkspaceStore(db as never);
    await store.initialize();
    const history = new ExecutionHistoryRepository();
    await store.run(async () => {
      const page = await history.page('p', 2);
      expect(page.items.map(r => r.runId)).toEqual(['c', 'b']);
      expect(page.items.every(r => r.integrityValid)).toBe(true);
      expect(page.nextCursor).toBeTruthy();
      await expect(history.page('p', 2, 'invalid')).rejects.toThrow('cursor');
      await expect(history.page('p', 101)).rejects.toThrow('limit');
    }, false);
    await store.run(async () => undefined, true, 'p');
    expect(queries.some(q => q.sql.includes('LIMIT $4') && q.args?.[0] === 'p' && q.args[3] === 3)).toBe(true);
    expect(queries.some(q => q.sql.includes('pg_advisory_xact_lock(74632016') && q.args?.[0] === 'p')).toBe(true);
    vi.unstubAllEnvs();
  });
});
