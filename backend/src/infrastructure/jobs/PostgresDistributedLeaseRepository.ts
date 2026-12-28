import type { DistributedLeaseRepository } from '../../domain/jobs/DistributedLease.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';

export class PostgresDistributedLeaseRepository implements DistributedLeaseRepository {
  constructor(private readonly db: PostgresConnection) {}
  async acquire(key: string, owner: string, ms: number) {
    const result = await this.db.query(
      `INSERT INTO testforge.scheduler_leases AS l(key,owner_id,expires_at)
       VALUES ($1,$2,clock_timestamp()+$3*interval '1 millisecond')
       ON CONFLICT (key) DO UPDATE SET owner_id=excluded.owner_id,expires_at=excluded.expires_at
       WHERE l.expires_at <= clock_timestamp() OR l.owner_id=excluded.owner_id RETURNING key`, [key,owner,ms]);
    return result.rows.length > 0;
  }
  async renew(key: string, owner: string, ms: number) {
    const result = await this.db.query(
      `UPDATE testforge.scheduler_leases SET expires_at=clock_timestamp()+$3*interval '1 millisecond'
       WHERE key=$1 AND owner_id=$2 AND expires_at>clock_timestamp() RETURNING key`, [key,owner,ms]);
    return result.rows.length > 0;
  }
  async release(key: string, owner: string) {
    await this.db.query('DELETE FROM testforge.scheduler_leases WHERE key=$1 AND owner_id=$2', [key,owner]);
  }
}
