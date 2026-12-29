import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { insertProject } from '../project/PostgresProjectRepository.js';
import { replaceCollection } from '../persistence/WorkspaceCollections.js';

export interface BenchmarkOptions { requests: number; concurrency: number; records: number; }
export function validateBenchmarkOptions(options: BenchmarkOptions) {
  if (!Number.isInteger(options.requests) || options.requests < 1 || options.requests > 1000 ||
      !Number.isInteger(options.concurrency) || options.concurrency < 1 || options.concurrency > 5 ||
      !Number.isInteger(options.records) || options.records < 1 || options.records > 1000) {
    throw new Error('Invalid benchmark options.');
  }
}

export function summarizeSamples(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (p: number) => Number(sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(2));
  return { samples: sorted.length, p50Ms: percentile(.5), p95Ms: percentile(.95) };
}

/** All synthetic project and workspace writes are rolled back. Use a disposable DB. */
export async function benchmarkWorkspaceWrites(db: PostgresConnection, options: BenchmarkOptions) {
  validateBenchmarkOptions(options);
  const version = (await db.query('SELECT version FROM testforge.project_registry')).rows[0]?.version;
  if (version !== 2 && version !== 3) throw new Error('A migrated workspace database is required.');
  const results = [];
  for (const mode of ['global', 'project'] as const) {
    const times: number[] = [];
    let next = 0;
    const start = performance.now();
    await Promise.all(Array.from({ length: options.concurrency }, async () => {
      while (next++ < options.requests) {
        const id = 'BENCH_' + randomUUID().replace(/-/g, '');
        const rollback = new Error('Benchmark rollback');
        const began = performance.now();
        try {
          await db.withTransaction(async client => {
            if (mode === 'global') await client.query('SELECT pg_advisory_xact_lock(74632012)');
            else await client.query('SELECT pg_advisory_xact_lock(74632016,hashtext($1))', [id]);
            const now = Date.now();
            await insertProject(client, { id, name: id, projectKey: id, status: 'active', createdAt: now, updatedAt: now });
            await replaceCollection(client, { name: 'requirements/requirements', scope: id },
              Array.from({ length: options.records }, (_, index) => ({ id: id + '_' + index, projectId: id, title: 'Synthetic ' + index })));
            throw rollback;
          });
          throw new Error('Benchmark transaction unexpectedly committed.');
        } catch (error) { if (error !== rollback) throw error; }
        times.push(performance.now() - began);
      }
    }));
    results.push({ mode, ...summarizeSamples(times), elapsedMs: Math.round(performance.now() - start) });
  }
  return { ...options, results, writesCommitted: false };
}
