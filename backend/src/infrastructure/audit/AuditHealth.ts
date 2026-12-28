import type { PostgresConnection } from '../database/PostgresConnection.js';

export async function checkAuditStorage(db?: PostgresConnection) {
  if (process.env.TESTFORGE_POSTGRES_AUDIT !== 'true') return;
  if (!db) throw new Error('PostgreSQL audit requires PostgreSQL persistence.');
  try {
    await db.query('SELECT id FROM testforge.audit_events LIMIT 0');
  } catch { throw new Error('PostgreSQL audit storage is unavailable. Run the offline audit migration.'); }
}
