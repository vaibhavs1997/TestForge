import type { DurableJob, DurableJobRepository } from '../../domain/jobs/DurableJob.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { sensitiveDataRedactor } from '../security/SensitiveDataRedactionService.js';

export class PostgresDurableJobRepository implements DurableJobRepository {
  constructor(private readonly db: PostgresConnection) {}

  async enqueue(job: DurableJob): Promise<DurableJob> {
    const result = await this.db.query<{ payload: DurableJob }>(
      `INSERT INTO testforge.durable_jobs(job_id,project_id,idempotency_key,job_type,status,created_at,lease_expires_at,payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (idempotency_key) DO UPDATE SET idempotency_key=excluded.idempotency_key RETURNING payload`,
      [job.jobId, job.projectId, job.idempotencyKey, job.jobType, job.status, job.createdAt, job.leaseExpiresAt, JSON.stringify(job)]);
    return result.rows[0].payload;
  }

  async claim(owner: string, ms: number, types?: string[]): Promise<DurableJob | null> {
    return this.db.withTransaction(async client => {
      // Expired final attempts become terminal before another worker can claim them.
      await client.query(`UPDATE testforge.durable_jobs
        SET status='FAILED', lease_expires_at=NULL,
          payload=payload || jsonb_build_object('status','FAILED','leaseOwner',NULL,'leaseExpiresAt',NULL,
            'completedAt',(extract(epoch from clock_timestamp())*1000)::bigint)
        WHERE status='RUNNING' AND lease_expires_at <= (extract(epoch from clock_timestamp())*1000)::bigint
          AND (payload->>'attempt')::integer >= (payload->>'maxAttempts')::integer`);
      const result = await client.query<{ payload: DurableJob }>(
        `SELECT payload FROM testforge.durable_jobs
         WHERE (status='QUEUED' OR (status='RUNNING' AND lease_expires_at <= (extract(epoch from clock_timestamp())*1000)::bigint))
           AND ($1::text[] IS NULL OR job_type=ANY($1))
         ORDER BY created_at,job_id FOR UPDATE SKIP LOCKED LIMIT 1`, [types ?? null]);
      if (!result.rows.length) return null;
      const job = result.rows[0].payload;
      const now = await this.now(client);
      job.status = 'RUNNING'; job.startedAt ??= now; job.attempt++;
      job.leaseOwner = owner; job.leaseExpiresAt = now + ms;
      await this.save(client, job);
      return job;
    });
  }

  private async now(client: import('../database/PostgresConnection.js').PostgresClient): Promise<number> {
    const r = await client.query<{ ms: string }>("SELECT (extract(epoch from clock_timestamp())*1000)::bigint AS ms");
    return Number(r.rows[0].ms);
  }

  private async save(client: import('../database/PostgresConnection.js').PostgresClient, job: DurableJob) {
    await client.query('UPDATE testforge.durable_jobs SET status=$2,lease_expires_at=$3,payload=$4 WHERE job_id=$1',
      [job.jobId, job.status, job.leaseExpiresAt, JSON.stringify(job)]);
  }

  private async mutate(id: string, owner: string | null, change: (job: DurableJob, now: number) => void) {
    return this.db.withTransaction(async client => {
      const r = await client.query<{ payload: DurableJob }>('SELECT payload FROM testforge.durable_jobs WHERE job_id=$1 FOR UPDATE', [id]);
      if (!r.rows.length) throw new Error('Job not found');
      const job = r.rows[0].payload;
      const now = await this.now(client);
      if (owner !== null && (job.status !== 'RUNNING' || job.leaseOwner !== owner || (job.leaseExpiresAt ?? 0) <= now)) {
        throw new Error('Job lease is not owned by this worker');
      }
      change(job, now);
      await this.save(client, job);
      return job;
    });
  }

  acknowledge(id: string, owner: string) {
    return this.mutate(id, owner, (j, now) => { j.status='SUCCEEDED'; j.completedAt=now; j.leaseOwner=null; j.leaseExpiresAt=null; });
  }
  fail(id: string, owner: string, error: Record<string, unknown>) {
    return this.mutate(id, owner, (j, now) => {
      j.error=sensitiveDataRedactor.redact(error) as Record<string, unknown>;
      j.leaseOwner=null; j.leaseExpiresAt=null;
      j.status=j.attempt < j.maxAttempts ? 'QUEUED' : 'FAILED';
      if (j.status==='FAILED') j.completedAt=now;
    });
  }
  renewLease(id: string, owner: string, ms: number) {
    return this.mutate(id, owner, (j, now) => { j.leaseExpiresAt=now+ms; });
  }
  updatePayload(id: string, owner: string, payload: Record<string, unknown>) {
    return this.mutate(id, owner, j => { j.payload=sensitiveDataRedactor.redact(payload) as Record<string, unknown>; });
  }
  cancel(id: string) {
    return this.mutate(id, null, (j, now) => {
      if (j.status==='SUCCEEDED' || j.status==='FAILED') throw new Error('Completed jobs cannot be cancelled');
      j.status='CANCELLED'; j.completedAt=now; j.leaseOwner=null; j.leaseExpiresAt=null;
    });
  }
  async findById(id: string) {
    return (await this.db.query<{ payload: DurableJob }>('SELECT payload FROM testforge.durable_jobs WHERE job_id=$1', [id])).rows[0]?.payload ?? null;
  }
  async list(filter: Partial<Pick<DurableJob, 'projectId' | 'jobType' | 'status'>> = {}) {
    return (await this.db.query<{ payload: DurableJob }>(
      `SELECT payload FROM testforge.durable_jobs WHERE ($1::text IS NULL OR project_id=$1)
       AND ($2::text IS NULL OR job_type=$2) AND ($3::text IS NULL OR status=$3) ORDER BY created_at,job_id`,
      [filter.projectId ?? null, filter.jobType ?? null, filter.status ?? null])).rows.map(r => r.payload);
  }
}
