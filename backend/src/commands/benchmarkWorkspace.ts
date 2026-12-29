import '../config/bootstrapEnv.js';
import { projectDatabaseConfig } from '../config.js';
import { PostgresConnection } from '../infrastructure/database/PostgresConnection.js';
import { benchmarkWorkspaceWrites, validateBenchmarkOptions } from '../infrastructure/benchmark/WorkspaceWriteBenchmark.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] !== '--confirm-disposable' ||
      !['development', 'test'].includes(process.env.NODE_ENV || '')) {
    console.error('Use --confirm-disposable with a separate disposable database in development or test.');
    process.exitCode = 2;
    return;
  }
  const url = process.env.TESTFORGE_BENCHMARK_DATABASE_URL;
  if (!url || url === process.env.TESTFORGE_PROJECT_DATABASE_URL) throw new Error();
  const options = { requests: Number(process.env.BENCHMARK_REQUESTS || 20),
    concurrency: Number(process.env.BENCHMARK_CONCURRENCY || 2), records: Number(process.env.BENCHMARK_RECORDS || 100) };
  validateBenchmarkOptions(options);
  const db = new PostgresConnection(projectDatabaseConfig({ ...process.env, TESTFORGE_PROJECT_DATABASE_URL: url }));
  try { console.log(JSON.stringify(await benchmarkWorkspaceWrites(db, options), null, 2)); }
  finally { await db.close(); }
}
main().catch(() => {
  console.error('Benchmark stopped. Check the disposable database configuration and workspace migration.');
  process.exitCode = 1;
});
