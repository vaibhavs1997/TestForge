export type ExecutionRole = 'embedded' | 'api' | 'worker';

export function executionRole(env: NodeJS.ProcessEnv): ExecutionRole {
  const role = env.TESTFORGE_EXECUTION_ROLE?.trim() || 'embedded';
  if (role !== 'embedded' && role !== 'api' && role !== 'worker') throw new Error('Invalid execution role.');
  if (role !== 'embedded' && env.PERSISTENCE_DRIVER?.trim().toLowerCase() !== 'postgres') {
    throw new Error('Separate execution roles require PostgreSQL persistence.');
  }
  return role;
}

export function workerConcurrency(env: NodeJS.ProcessEnv): number {
  const raw = env.TESTFORGE_WORKER_CONCURRENCY?.trim() || '1';
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > 16) {
    throw new Error('Worker concurrency must be an integer between 1 and 16.');
  }
  return value;
}
