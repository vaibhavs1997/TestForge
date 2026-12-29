import { createHash } from 'node:crypto';
import { validateConfig } from '../../config.js';
import { executionRole, workerConcurrency } from '../../application/jobs/ExecutionRole.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';
import { configuredSecretKey, keyFingerprint } from '../security/SecretCipher.js';

export type DeploymentTarget = 'single' | 'multi';
export interface ReadinessCheck {
  id: string;
  status: 'pass' | 'fail' | 'warn';
  detail: string;
}
export interface DeploymentReport {
  target: DeploymentTarget;
  bindingFingerprint?: string;
  status: 'ready' | 'blocked';
  checks: ReadinessCheck[];
}

// Each permission is checked separately because PostgreSQL treats a comma
// separated privilege list as an OR. Names here are fixed application tables.
const permissions: Record<string, readonly string[]> = {
  project_registry: ['SELECT'],
  projects: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  retired_projects: ['SELECT', 'INSERT'],
  workspace_records: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  workspace_entities: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  durable_jobs: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  scheduler_leases: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  test_history_migration: ['SELECT'],
  secret_store_state: ['SELECT'],
  shared_secrets: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  execution_history_state: ['SELECT'],
  execution_history: ['SELECT', 'INSERT'],
  audit_events: ['SELECT', 'INSERT'],
  rate_limits: ['SELECT', 'INSERT', 'UPDATE'],
};

export async function deploymentPreflight(
  env: NodeJS.ProcessEnv,
  target: DeploymentTarget,
  db?: PostgresConnection,
  verifyVolume: (db: PostgresConnection, startup?: boolean) => Promise<void> = checkProjectDatabase,
): Promise<DeploymentReport> {
  const checks: ReadinessCheck[] = [];
  let bindingFingerprint: string | undefined;
  const add = (id: string, status: ReadinessCheck['status'], detail: string) => checks.push({ id, status, detail });
  try {
    validateConfig(env);
    executionRole(env);
    workerConcurrency(env);
    add('configuration', 'pass', 'Runtime configuration passed validation.');
  } catch {
    add('configuration', 'fail', 'Runtime configuration is invalid. Check deployment configuration and role settings.');
  }
  if (!['production', 'staging'].includes(env.NODE_ENV || '')) {
    add('deployment-environment', 'fail', 'Run with the intended staging or production environment configuration.');
  } else add('deployment-environment', 'pass', 'Deployment environment selected.');

  const origins = (env.CORS_ORIGIN || '').split(',').map(origin => origin.trim());
  const secureOrigins = origins.every(origin => {
    try {
      const url = new URL(origin);
      return url.protocol === 'https:' && !url.username && !url.password &&
        url.pathname === '/' && !url.search && !url.hash && !origin.includes('*');
    } catch { return false; }
  });
  add('cors-origins', secureOrigins ? 'pass' : 'fail', secureOrigins
    ? 'CORS origins are explicit HTTPS origins.' : 'Configure explicit HTTPS origins without wildcards or credentials.');

  const requiredFlags = ['TESTFORGE_SHARED_TEST_HISTORY', 'TESTFORGE_SHARED_SECRETS',
    'TESTFORGE_SHARED_EXECUTION_HISTORY', 'TESTFORGE_POSTGRES_AUDIT', 'TESTFORGE_SHARED_RATE_LIMIT'] as const;
  const missing = requiredFlags.filter(flag => env[flag] !== 'true');
  if (missing.length) add('shared-stores', 'fail', 'Enable the shared stores after migration: ' + missing.join(', '));
  else add('shared-stores', 'pass', 'All shared storage flags are enabled.');
  if (env.RATE_LIMIT_ENABLED === 'false') add('rate-limiting', 'fail', 'Rate limiting is disabled.');
  else add('rate-limiting', 'pass', 'Rate limiting is enabled for deployment environments.');
  if (env.PERSISTENCE_DRIVER?.trim().toLowerCase() !== 'postgres' || !db) {
    add('database', 'fail', 'PostgreSQL persistence and a valid database configuration are required.');
  } else {
    try {
      await db.verifyConnection();
      add('database', 'pass', 'Database connection succeeded.');
    } catch {
      add('database', 'fail', 'Database connection failed.');
      return finish();
    }
    try {
      await verifyVolume(db, true);
      add('volume-binding', 'pass', 'Local volume binding and source registry match the database.');
    } catch {
      add('volume-binding', 'fail', 'Volume binding or project registry validation failed.');
    }
    try {
      const registry = (await db.query('SELECT version,volume_id,source_hash FROM testforge.project_registry')).rows[0];
      const version = registry?.version;
      if (typeof registry?.volume_id === 'string' && typeof registry?.source_hash === 'string') {
        bindingFingerprint = createHash('sha256').update(JSON.stringify([registry.volume_id, registry.source_hash])).digest('hex');
      }
      add('registry-version', version === 3 ? 'pass' : 'fail',
        version === 3 ? 'Workspace and durable job migrations are at version 3.' : 'Upgrade the project registry to version 3.');
    } catch { add('registry-version', 'fail', 'Project registry version could not be verified.'); }
    try {
      const requiredPermissions = { ...permissions };
      if (env.TESTFORGE_WORKER_HEARTBEATS === 'true') {
        requiredPermissions.worker_heartbeats = ['SELECT', 'INSERT', 'UPDATE'];
      }
      const requirements = Object.entries(requiredPermissions).flatMap(([table, privileges]) =>
        privileges.map(privilege => ({ table_name: 'testforge.' + table, privilege })));
      const result = await db.query<{ table_name: string; privilege: string }>(`
        SELECT table_name, privilege FROM jsonb_to_recordset($1::jsonb)
          AS required(table_name text, privilege text)
        WHERE NOT coalesce(has_table_privilege(to_regclass(table_name), privilege), false)
      `, [JSON.stringify(requirements)]);
      add('database-permissions', result.rows.length ? 'fail' : 'pass', result.rows.length
        ? 'Runtime table privileges are missing for ' + [...new Set(result.rows.map(row => row.table_name + ' ' + row.privilege))].join(', ') + '.'
        : 'Runtime table privileges match the shared storage profile.');
    } catch { add('database-permissions', 'fail', 'Runtime table privileges could not be verified.'); }
    try {
      // Verify the columns used by the shared adapters without reading records.
      for (const sql of [
        'SELECT collection, scope, ordinal, project_id, payload FROM testforge.workspace_records LIMIT 0',
        'SELECT repository, slot, id, project_id, payload, ordinal FROM testforge.workspace_entities LIMIT 0',
        'SELECT job_id, project_id, status, lease_expires_at, payload FROM testforge.durable_jobs LIMIT 0',
        'SELECT key, owner_id, expires_at FROM testforge.scheduler_leases LIMIT 0',
        'SELECT id, project_id, payload FROM testforge.shared_secrets LIMIT 0',
        'SELECT project_id, run_id, recorded_at, payload FROM testforge.execution_history LIMIT 0',
        'SELECT id, project_id, occurred_at, payload FROM testforge.audit_events LIMIT 0',
        'SELECT key_hash, count, reset_at FROM testforge.rate_limits LIMIT 0',
      ]) await db.query(sql);
      if (env.TESTFORGE_WORKER_HEARTBEATS === 'true') {
        await db.query('SELECT worker_id, active, succeeded, failed, seen_at FROM testforge.worker_heartbeats LIMIT 0');
      }
      add('schema-shape', 'pass', 'Required shared storage columns are available.');
    } catch { add('schema-shape', 'fail', 'One or more shared storage schemas are missing or incompatible.'); }
    try {
      const result = await db.query(`SELECT
        EXISTS(SELECT 1 FROM testforge.test_history_migration WHERE singleton) AS test_history,
        EXISTS(SELECT 1 FROM testforge.execution_history_state WHERE singleton) AS execution_history,
        (SELECT key_fingerprint FROM testforge.secret_store_state WHERE singleton) AS fingerprint`);
      const state = result.rows[0];
      add('migration-markers', state?.test_history && state?.execution_history && state?.fingerprint ? 'pass' : 'fail',
        state?.test_history && state?.execution_history && state?.fingerprint
          ? 'Shared store migration markers are present.' : 'One or more shared store migrations are missing.');
      let matches = false;
      try { matches = state?.fingerprint === keyFingerprint(configuredSecretKey(env.TESTFORGE_SECRET_STORE_KEY || '')); }
      catch { /* Never include key material in the report. */ }
      add('secret-key', matches ? 'pass' : 'fail',
        matches ? 'Configured secret key matches the shared store.' : 'Configured secret key is missing, invalid or does not match.');
    } catch {
      add('migration-markers', 'fail', 'Shared store migration markers could not be verified.');
      add('secret-key', 'fail', 'Secret key compatibility could not be verified.');
    }
  }
  return finish();

  function finish(): DeploymentReport {
    if (target === 'multi') add('replica-topology', 'fail',
      'Multi-replica deployment is disabled by the runtime configuration and storage locks.');
    else add('replica-topology', 'pass', 'Single-backend deployment selected.');
    add('recovery-evidence', 'warn', 'This read-only check cannot verify backup restoration or cross-host failure recovery. Run an isolated recovery drill.');
    return { target, bindingFingerprint, status: checks.some(check => check.status === 'fail') ? 'blocked' : 'ready', checks };
  }
}
