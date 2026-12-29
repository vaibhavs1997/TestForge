import { checkSharedSecrets } from './infrastructure/security/PostgresSecretStore.js';
import { checkSharedExecutionHistory } from './infrastructure/execution/ExecutionHistoryMigration.js';
import { checkSharedTestHistory } from './infrastructure/test-case-history/TestCaseHistoryMigration.js';
import { publishWorkerHeartbeat } from './infrastructure/metrics/WorkerHeartbeats.js';
import { checkAuditStorage } from './infrastructure/audit/AuditHealth.js';
import { acquireWorkerStorageLock } from './infrastructure/persistence/RuntimeStorageLock.js';
import './config/bootstrapEnv.js';
import { container } from './application/ApplicationContainer.js';
import { executionRole, workerConcurrency } from './application/jobs/ExecutionRole.js';
import { validateConfig } from './config.js';
import { checkProjectDatabase } from './infrastructure/project/ProjectMigration.js';
import { logger } from './infrastructure/logging/Logger.js';
import { disconnectMongo } from './infrastructure/auth/mongoClient.js';

async function main() {
  validateConfig();
  await checkSharedTestHistory(container.projectDatabase);
  await checkSharedSecrets(container.projectDatabase);
  await checkSharedExecutionHistory(container.projectDatabase);
  await checkAuditStorage(container.projectDatabase);
  if (executionRole(process.env) !== 'worker' || !container.projectDatabase) {
    throw new Error('Worker requires the worker execution role and PostgreSQL.');
  }
  const concurrency = workerConcurrency(process.env);
  const releaseStorage = await acquireWorkerStorageLock();
  const db = container.projectDatabase;
  await checkProjectDatabase(db, true);
  const version = (await db.query('SELECT version FROM testforge.project_registry')).rows[0]?.version;
  if (version !== 3) throw new Error('Worker requires registry version 3.');
  await container.workspaceStore.initialize();
  await container.jobStorage.initialize();
  const { DurableJobWorker } = await import('./application/jobs/DurableJobWorker.js');
  const worker = new DurableJobWorker(container.durableJobRepository, container.executeSuite, concurrency, 30000, id => container.executePlan.cancel(id));
  let heartbeat: NodeJS.Timeout | undefined;
  let publishing = false;
  if (process.env.TESTFORGE_WORKER_HEARTBEATS === 'true') {
    await publishWorkerHeartbeat(db, worker.workerId, worker.snapshot());
    heartbeat = setInterval(() => {
      if (publishing) return;
      publishing = true;
      void publishWorkerHeartbeat(db, worker.workerId, worker.snapshot())
        .catch(() => logger.error('Worker heartbeat publication failed.'))
        .finally(() => { publishing = false; });
    }, 10000);
  }
  worker.start();
  logger.info('Execution worker started.');
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    if (heartbeat) clearInterval(heartbeat);
    await worker.stop();
    await disconnectMongo();
    await db.close();
    await releaseStorage();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop().catch(() => process.exit(1)));
  process.on('SIGINT', () => void stop().catch(() => process.exit(1)));
}
main().catch(() => { logger.error('Execution worker startup failed. Check role, storage and configuration.'); process.exit(1); });
