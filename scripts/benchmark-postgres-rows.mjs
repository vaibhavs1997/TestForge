import { performance } from 'node:perf_hooks';
import { PostgresConnection } from '../backend/dist/infrastructure/database/PostgresConnection.js';
import { projectDatabaseConfig } from '../backend/dist/config.js';
import { queryDatasetRowPage } from '../backend/dist/infrastructure/persistence/DatasetRowPageQuery.js';

const [project, dataset] = process.argv.slice(2);
const concurrency = Number(process.env.BENCHMARK_CONCURRENCY || 2);
const requests = Number(process.env.BENCHMARK_REQUESTS || 50);
if (!project || !dataset || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 5 ||
    !Number.isInteger(requests) || requests < 1 || requests > 1000) {
  console.error('Usage: node scripts/benchmark-postgres-rows.mjs PROJECT DATASET');
  console.error('Concurrency must be 1–5 and requests 1–1000.');
  process.exit(2);
}
const db = new PostgresConnection(projectDatabaseConfig(process.env));
const times = [];
const options = { limit: 25, offset: 0, search: '', sortBy: 'createdAt', direction: 'asc' };
try {
  const start = performance.now();
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next++ < requests) {
      const began = performance.now();
      await db.withTransaction(client => queryDatasetRowPage(client, project, dataset, options));
      times.push(performance.now() - began);
    }
  }));
  times.sort((a, b) => a - b);
  const percentile = p => times[Math.min(times.length - 1, Math.ceil(times.length * p) - 1)].toFixed(2);
  console.log(JSON.stringify({ requests: times.length, concurrency, p50Ms: percentile(.5),
    p95Ms: percentile(.95), elapsedMs: Math.round(performance.now() - start) }));
} catch {
  console.error('Benchmark failed. Check database configuration and availability.');
  process.exitCode = 1;
} finally { await db.close(); }
