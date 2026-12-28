import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import type { DurableJob } from '../../domain/jobs/DurableJob.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';

export async function migrateJobs(db: PostgresConnection, apply: boolean) {
  await checkProjectDatabase(db, true);
  const rollback = new Error('Validation rollback');
  let count = 0;
  try {
    return await db.withTransaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(74632011)');
      const version = (await client.query('SELECT version FROM testforge.project_registry FOR UPDATE')).rows[0]?.version;
      if (version === 3) return { count: 0, status: 'already applied' };
      if (version !== 2) throw new Error('Workspace migration required.');
      await client.query(`
        CREATE TABLE testforge.durable_jobs (
          job_id text PRIMARY KEY, project_id text NOT NULL REFERENCES testforge.projects(id) ON DELETE CASCADE,
          idempotency_key text NOT NULL UNIQUE, job_type text NOT NULL, status text NOT NULL
            CHECK (status IN ('QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED')),
          created_at bigint NOT NULL, lease_expires_at bigint, payload jsonb NOT NULL
        );
        CREATE INDEX durable_jobs_claim ON testforge.durable_jobs(status,created_at);
        CREATE TABLE testforge.scheduler_leases (
          key text PRIMARY KEY, owner_id text NOT NULL, expires_at timestamptz NOT NULL
        )`);
      const file = join('data','runtime','jobs.json');
      const jobs = existsSync(file) ? JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/, '')) as DurableJob[] : [];
      if (!Array.isArray(jobs)) throw new Error('Invalid jobs.');
      for (const job of jobs) {
        if (!job.jobId || !job.projectId || !job.idempotencyKey || !job.jobType || !Number.isSafeInteger(job.createdAt)) throw new Error('Invalid job.');
        // An offline migration has no live workers. Recover interrupted executions on next claim.
        if (job.status === 'RUNNING') job.leaseExpiresAt = 0;
        await client.query(`INSERT INTO testforge.durable_jobs
          (job_id,project_id,idempotency_key,job_type,status,created_at,lease_expires_at,payload)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [job.jobId,job.projectId,job.idempotencyKey,job.jobType,job.status,job.createdAt,job.leaseExpiresAt,JSON.stringify(job)]);
        count++;
      }
      await client.query('UPDATE testforge.project_registry SET version=3');
      if (!apply) throw rollback;
      return { count, status: 'applied' };
    });
  } catch (error) {
    if (error === rollback) return { count, status: 'validated and rolled back' };
    throw error;
  }
}
