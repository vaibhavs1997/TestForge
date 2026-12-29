import { describe, expect, it } from 'vitest';
import { benchmarkWorkspaceWrites, summarizeSamples, validateBenchmarkOptions } from './WorkspaceWriteBenchmark.js';

describe('workspace write benchmark', () => {
  it('bounds workloads and summarizes percentiles', () => {
    expect(() => validateBenchmarkOptions({ requests: 1001, concurrency: 1, records: 1 })).toThrow();
    expect(() => validateBenchmarkOptions({ requests: 1, concurrency: 6, records: 1 })).toThrow();
    expect(summarizeSamples([4, 1, 3, 2])).toEqual({ samples: 4, p50Ms: 2, p95Ms: 4 });
  });
  it('rolls back each synthetic write for both locking modes', async () => {
    const sql: string[] = [];
    let rollbacks = 0;
    const client = { query: async (statement: string) => { sql.push(statement); return { rows: [] }; } };
    const db = { query: async () => ({ rows: [{ version: 3 }] }),
      withTransaction: async (fn: (c: typeof client) => Promise<unknown>) => {
        try { return await fn(client); } catch (error) { rollbacks++; throw error; }
      } };
    const result = await benchmarkWorkspaceWrites(db as never, { requests: 3, concurrency: 2, records: 2 });
    expect(rollbacks).toBe(6);
    expect(result.writesCommitted).toBe(false);
    expect(result.results.map(r => r.samples)).toEqual([3, 3]);
    expect(sql.some(s => s.includes('pg_advisory_xact_lock(74632012)'))).toBe(true);
    expect(sql.some(s => s.includes('pg_advisory_xact_lock(74632016'))).toBe(true);
  });
});
