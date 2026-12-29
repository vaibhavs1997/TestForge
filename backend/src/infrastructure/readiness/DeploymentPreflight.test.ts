import { describe, expect, it, vi } from 'vitest';
import { deploymentPreflight } from './DeploymentPreflight.js';
import { keyFingerprint } from '../security/SecretCipher.js';

const key = Buffer.alloc(32, 7);
const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'production', PORT: '3000', PERSISTENCE_DRIVER: 'postgres',
  TESTFORGE_PROJECT_DATABASE_URL: 'postgresql://private:password@db.example/app',
  TESTFORGE_SECRET_STORE_KEY: key.toString('base64'),
  TESTFORGE_JWT_SECRET: 'private-jwt-secret-at-least-thirty-two-bytes',
  CORS_ORIGIN: 'https://example.test', TESTFORGE_ALLOW_SINGLE_NODE_JSON: 'true',
  TESTFORGE_SHARED_TEST_HISTORY: 'true', TESTFORGE_SHARED_SECRETS: 'true',
  TESTFORGE_SHARED_EXECUTION_HISTORY: 'true', TESTFORGE_POSTGRES_AUDIT: 'true',
  TESTFORGE_SHARED_RATE_LIMIT: 'true',
};

function database(options: { version?: number; fingerprint?: string; missingPermission?: boolean; schemaError?: boolean } = {}) {
  const queries: string[] = [];
  const db = {
    verifyConnection: vi.fn(async () => undefined),
    query: vi.fn(async (sql: string) => {
      queries.push(sql);
      if (sql.includes('SELECT version,volume_id,source_hash FROM')) return { rows: [{
        version: options.version ?? 3, volume_id: 'test-volume', source_hash: 'test-source',
      }] };
      if (sql.includes('jsonb_to_recordset')) return { rows: options.missingPermission
        ? [{ table_name: 'testforge.shared_secrets', privilege: 'UPDATE' }] : [] };
      if (sql.includes('AS test_history')) return { rows: [{
        test_history: true, execution_history: true, fingerprint: options.fingerprint ?? keyFingerprint(key),
      }] };
      if (options.schemaError && sql.includes('FROM testforge.rate_limits')) throw new Error('private database error');
      return { rows: [] };
    }),
  };
  return { db, queries };
}
const volume = async () => undefined;

describe('deployment preflight', () => {
  it('reports a single-node shared profile ready with recovery caveat and read-only queries', async () => {
    const { db, queries } = database();
    const report = await deploymentPreflight(env, 'single', db as never, volume);
    expect(report.status).toBe('ready');
    expect(report.bindingFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(report.checks.find(c => c.id === 'recovery-evidence')?.status).toBe('warn');
    expect(queries.every(sql => /^\s*SELECT\b/i.test(sql))).toBe(true);
    const output = JSON.stringify(report);
    for (const secret of [env.TESTFORGE_PROJECT_DATABASE_URL, env.TESTFORGE_SECRET_STORE_KEY, env.TESTFORGE_JWT_SECRET]) {
      expect(output).not.toContain(secret!);
    }
  });
  it('blocks multi-replica deployment even when all storage checks pass', async () => {
    const { db } = database();
    const report = await deploymentPreflight(env, 'multi', db as never, volume);
    expect(report.status).toBe('blocked');
    expect(report.checks.find(c => c.id === 'replica-topology')?.status).toBe('fail');
  });
  it('reports missing permissions, wrong keys, old registry and incompatible schemas', async () => {
    const { db } = database({ version: 2, fingerprint: 'wrong', missingPermission: true, schemaError: true });
    const report = await deploymentPreflight(env, 'single', db as never, volume);
    expect(report.status).toBe('blocked');
    for (const id of ['registry-version', 'database-permissions', 'secret-key', 'schema-shape']) {
      expect(report.checks.find(c => c.id === id)?.status).toBe('fail');
    }
    expect(JSON.stringify(report)).not.toContain('private database error');
  });
  it('fails closed for missing configuration, disabled stores and unbound volumes', async () => {
    const { db } = database();
    const report = await deploymentPreflight({ ...env, TESTFORGE_SHARED_SECRETS: 'false', RATE_LIMIT_ENABLED: 'false' },
      'single', db as never, async () => { throw new Error('private path'); });
    for (const id of ['shared-stores', 'rate-limiting', 'volume-binding']) {
      expect(report.checks.find(c => c.id === id)?.status).toBe('fail');
    }
    expect(JSON.stringify(report)).not.toContain('private path');
    expect((await deploymentPreflight({}, 'single')).status).toBe('blocked');
  });
  it('rejects mixed wildcard, insecure and credential-bearing origins', async () => {
    for (const origin of ['https://example.test,*', 'http://example.test', 'https://user:pass@example.test']) {
      const { db } = database();
      const report = await deploymentPreflight({ ...env, CORS_ORIGIN: origin }, 'single', db as never, volume);
      expect(report.checks.find(c => c.id === 'cors-origins')?.status).toBe('fail');
      expect(JSON.stringify(report)).not.toContain('user:pass');
    }
  });
  it('handles database failures without exposing driver errors', async () => {
    const { db } = database();
    db.verifyConnection.mockRejectedValue(new Error('password=secret'));
    const report = await deploymentPreflight(env, 'single', db as never, volume);
    expect(report.status).toBe('blocked');
    expect(JSON.stringify(report)).not.toContain('password=secret');
  });
});
