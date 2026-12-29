import type { PostgresConnection } from '../database/PostgresConnection.js';

export async function publishWorkerHeartbeat(db: PostgresConnection, id: string,
  snapshot: { active: number; succeeded: number; failed: number }) {
  await db.query(`
    INSERT INTO testforge.worker_heartbeats(worker_id, active, succeeded, failed, seen_at)
    VALUES ($1,$2,$3,$4,clock_timestamp())
    ON CONFLICT (worker_id) DO UPDATE SET active=excluded.active, succeeded=excluded.succeeded,
      failed=excluded.failed, seen_at=excluded.seen_at
  `, [id, snapshot.active, snapshot.succeeded, snapshot.failed]);
}
export async function workerHeartbeatSummary(db: PostgresConnection) {
  const result = await db.query<{ workers: number; active: number; succeeded: string; failed: string }>(`
    SELECT count(*)::int AS workers, COALESCE(sum(active),0)::int AS active,
      COALESCE(sum(succeeded),0)::text AS succeeded, COALESCE(sum(failed),0)::text AS failed
    FROM testforge.worker_heartbeats WHERE seen_at > clock_timestamp() - interval '45 seconds'
  `);
  return result.rows[0];
}
