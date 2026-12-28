import path from 'node:path';
import lockfile from 'proper-lockfile';

/** One server or offline maintenance process may own this single-node store. */
export async function acquireRuntimeStorageLock(): Promise<() => Promise<void>> {
  // Containers only have write permission on the persistent data volume.
  const target = process.env.TESTFORGE_VOLUME_LOCK === 'true'
    ? path.resolve('data', '.runtime')
    : path.resolve('data') + '.runtime';
  return lockfile.lock(target, { realpath: false, retries: 0 });
}
