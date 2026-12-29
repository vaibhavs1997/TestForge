import { existsSync, readFileSync } from 'node:fs';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';

export async function migrateAudit(db: PostgresConnection, apply: boolean) {
  await checkProjectDatabase(db, true);
  const rollback = new Error('Validation rollback');
  let count = 0;
  try {
    return await db.withTransaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(74632013)');
      const exists = await client.query("SELECT to_regclass('testforge.audit_events') AS name");
      if (exists.rows[0].name) return { count: 0, status: 'already applied' };
      await client.query(`CREATE TABLE testforge.audit_events (
        id text PRIMARY KEY, project_id text NOT NULL, occurred_at bigint NOT NULL, payload jsonb NOT NULL
      ); CREATE INDEX audit_project_time ON testforge.audit_events(project_id,occurred_at DESC)`);
      const file = 'data/audit/logs.json';
      const rows = existsSync(file) ? JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/, '')) : [];
      if (!Array.isArray(rows)) throw new Error('Invalid audit source.');
      for (const row of rows) {
        if (!row.id || !row.projectId || !Number.isSafeInteger(row.timestamp)) throw new Error('Invalid audit event.');
        await client.query('INSERT INTO testforge.audit_events(id,project_id,occurred_at,payload) VALUES ($1,$2,$3,$4)',
          [row.id,row.projectId,row.timestamp,JSON.stringify(row)]);
        count++;
      }
      if (!apply) throw rollback;
      return { count, status: 'applied' };
    });
  } catch (error) { if (error === rollback) return { count, status: 'validated and rolled back' }; throw error; }
}
