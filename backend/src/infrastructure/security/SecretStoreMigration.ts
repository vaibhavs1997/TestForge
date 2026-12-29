import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';
import { configuredSecretKey, decryptSecret, encryptSecret, keyFingerprint } from './SecretCipher.js';
import { checkSecretKey, type EncryptedSecret } from './PostgresSecretStore.js';

export function readSecretSource(allowEmpty: boolean): EncryptedSecret[] {
  const file = join(process.cwd(), 'data', 'runtime', 'secrets.enc.json');
  if (!existsSync(file)) {
    if (allowEmpty) return [];
    throw new Error('Secret source missing. Use --empty only for a fresh installation.');
  }
  if (allowEmpty || !lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()) throw new Error('Invalid secret source.');
  const rows: unknown = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(rows)) throw new Error('Invalid secret source.');
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id) ||
        typeof row.projectId !== 'string' || !row.projectId ||
        !Number.isSafeInteger(row.version) || row.version < 1 ||
        !Number.isSafeInteger(row.createdAt) || !Number.isSafeInteger(row.updatedAt) ||
        (row.classification !== undefined && typeof row.classification !== 'string') ||
        typeof row.cipherText !== 'string' || typeof row.iv !== 'string' || typeof row.tag !== 'string') {
      throw new Error('Invalid secret record.');
    }
    ids.add(row.id);
  }
  return rows;
}

export async function migrateSecrets(db: PostgresConnection, apply: boolean, allowEmpty: boolean) {
  await checkProjectDatabase(db, true);
  const key = configuredSecretKey();
  let count = 0;
  const rollback = new Error('Validation rollback');
  try {
    return await db.withTransaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(74632014)');
      const registry = await client.query('SELECT version FROM testforge.project_registry');
      if (![2, 3].includes(registry.rows[0]?.version)) throw new Error('Workspace upgrade required.');
      await client.query(`CREATE TABLE IF NOT EXISTS testforge.secret_store_state (
        singleton boolean PRIMARY KEY CHECK(singleton), key_fingerprint text NOT NULL, source_hash text NOT NULL
      ); CREATE TABLE IF NOT EXISTS testforge.shared_secrets (
        id text PRIMARY KEY, project_id text NOT NULL REFERENCES testforge.projects(id) ON DELETE CASCADE,
        payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object')
      ); CREATE INDEX IF NOT EXISTS shared_secret_project ON testforge.shared_secrets(project_id)`);
      const state = await client.query('SELECT key_fingerprint FROM testforge.secret_store_state WHERE singleton');
      if (state.rows.length) {
        await checkSecretKey(client, key);
        return { count: 0, status: 'already applied' };
      }
      if ((await client.query('SELECT id FROM testforge.shared_secrets LIMIT 1')).rows.length) throw new Error('Destination is not empty.');
      const rows = readSecretSource(allowEmpty);
      for (const row of rows) decryptSecret(row, key);
      count = rows.length;
      for (const row of rows) {
        // The foreign key rejects unknown owners. Persist only the encrypted fields.
        const { id, projectId, createdAt, updatedAt, version, classification, cipherText, iv, tag } = row;
        await client.query('INSERT INTO testforge.shared_secrets(id,project_id,payload) VALUES ($1,$2,$3)',
          [id, projectId, JSON.stringify({ id, projectId, createdAt, updatedAt, version, classification, cipherText, iv, tag })]);
      }
      const hash = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
      await client.query('INSERT INTO testforge.secret_store_state(singleton,key_fingerprint,source_hash) VALUES (true,$1,$2)',
        [keyFingerprint(key), hash]);
      if (!apply) throw rollback;
      return { count: rows.length, status: 'applied' };
    });
  } catch (error) {
    if (error === rollback) return { count, status: 'validated and rolled back' };
    throw error;
  }
}

export async function rotateSecrets(db: PostgresConnection, nextKey: Buffer, apply: boolean) {
  const key = configuredSecretKey();
  if (keyFingerprint(key) === keyFingerprint(nextKey)) throw new Error('The new key must differ.');
  const rollback = new Error('Validation rollback');
  let count = 0;
  try {
    return await db.withTransaction(async client => {
      await checkSecretKey(client, key, true);
      const rows = (await client.query<{ payload: EncryptedSecret }>('SELECT payload FROM testforge.shared_secrets FOR UPDATE')).rows;
      for (const { payload } of rows) {
        const value = decryptSecret(payload, key);
        await client.query('UPDATE testforge.shared_secrets SET payload=$2 WHERE id=$1',
          [payload.id, JSON.stringify({ ...payload, ...encryptSecret(value, nextKey) })]);
        count++;
      }
      await client.query('UPDATE testforge.secret_store_state SET key_fingerprint=$1 WHERE singleton', [keyFingerprint(nextKey)]);
      if (!apply) throw rollback;
      return { count, status: 'applied' };
    });
  } catch (error) {
    if (error === rollback) return { count, status: 'validated and rolled back' };
    throw error;
  }
}
