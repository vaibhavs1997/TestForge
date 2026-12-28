import { join } from 'node:path';
import type { DistributedLease, DistributedLeaseRepository } from '../../domain/jobs/DistributedLease.js';
import { updateJsonArray } from '../persistence/JsonFileStore.js';

// File locks serialize the complete read-modify-write operation.
export class JsonDistributedLeaseRepository implements DistributedLeaseRepository {
  private file = join(process.cwd(), 'data', 'runtime', 'leases.json');
  async acquire(key: string, ownerId: string, ms: number) {
    let acquired = false;
    await updateJsonArray<DistributedLease>(this.file, [], rows => {
      const now = Date.now();
      const lease = rows.find(x => x.key === key);
      if (lease && lease.expiresAt > now && lease.ownerId !== ownerId) return rows;
      if (lease) { lease.ownerId = ownerId; lease.expiresAt = now + ms; }
      else rows.push({ key, ownerId, expiresAt: now + ms });
      acquired = true;
      return rows;
    });
    return acquired;
  }
  async renew(key: string, ownerId: string, ms: number) {
    let renewed = false;
    await updateJsonArray<DistributedLease>(this.file, [], rows => {
      const now = Date.now();
      const lease = rows.find(x => x.key === key && x.ownerId === ownerId && x.expiresAt > now);
      if (lease) { lease.expiresAt = now + ms; renewed = true; }
      return rows;
    });
    return renewed;
  }
  async release(key: string, ownerId: string) {
    await updateJsonArray<DistributedLease>(this.file, [], rows => rows.filter(x => x.key !== key || x.ownerId !== ownerId));
  }
}
