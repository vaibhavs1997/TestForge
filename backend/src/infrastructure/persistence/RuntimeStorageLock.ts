import path from 'node:path';
import lockfile from 'proper-lockfile';

function target(suffix: string) {
  return process.env.TESTFORGE_VOLUME_LOCK === 'true'
    ? path.resolve('data', '.' + suffix)
    : path.resolve('data') + '.' + suffix;
}

export function acquireRuntimeStorageLock(): Promise<() => Promise<void>> {
  return lockfile.lock(target('runtime'), { realpath: false, retries: 0 });
}

// One dedicated worker per shared volume while file-backed services remain.
export function acquireWorkerStorageLock(): Promise<() => Promise<void>> {
  return lockfile.lock(target('execution-worker'), { realpath: false, retries: 0 });
}

export async function acquireMaintenanceStorageLock(): Promise<() => Promise<void>> {
  const releaseRuntime = await acquireRuntimeStorageLock();
  try {
    const releaseWorker = await acquireWorkerStorageLock();
    return async () => { try { await releaseWorker(); } finally { await releaseRuntime(); } };
  } catch (error) { await releaseRuntime(); throw error; }
}
