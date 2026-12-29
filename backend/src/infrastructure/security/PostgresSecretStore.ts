import type { SecretMetadata, SecretReference, SecretStore } from '../../domain/security/SecretStore.js';
import { workspaceTransactionFor } from '../persistence/WorkspaceStore.js';
import type { PostgresClient, PostgresConnection } from '../database/PostgresConnection.js';
import { configuredSecretKey, decryptSecret, encryptSecret, keyFingerprint, type EncryptedValue } from './SecretCipher.js';

export type EncryptedSecret = SecretMetadata & EncryptedValue;
export const secretId = (ref: SecretReference | string) => typeof ref === 'string' ? ref : ref.secretRef;
export function secretMetadata(row: SecretMetadata): SecretMetadata {
  const { id, projectId, createdAt, updatedAt, version, classification } = row;
  return { id, projectId, createdAt, updatedAt, version, classification };
}

// Every operation checks the key under a shared lock. Offline rotation takes
// the exclusive lock, so a process with an old key cannot write after rotation.
export async function checkSecretKey(client: PostgresClient, key: Buffer, exclusive = false) {
  await client.query(exclusive ? 'SELECT pg_advisory_xact_lock(74632017)' : 'SELECT pg_advisory_xact_lock_shared(74632017)');
  const result = await client.query('SELECT key_fingerprint FROM testforge.secret_store_state WHERE singleton');
  if (result.rows[0]?.key_fingerprint !== keyFingerprint(key)) throw new Error('Shared secret store key does not match.');
}

export class PostgresSecretStore implements SecretStore {
  constructor(private readonly db: PostgresConnection) {}
  private async run<T>(work: (client: PostgresClient, key: Buffer) => Promise<T>): Promise<T> {
    const key = configuredSecretKey();
    try {
      const existing = workspaceTransactionFor(this.db);
      if (existing) {
        await checkSecretKey(existing, key);
        return await work(existing, key);
      }
      return await this.db.withTransaction(async client => {
        await checkSecretKey(client, key);
        return work(client, key);
      });
    } catch { throw new Error('Shared secret storage operation failed.'); }
  }
  async get(ref: SecretReference | string) {
    return this.run(async (client, key) => {
      const row = (await client.query<{ payload: EncryptedSecret }>('SELECT payload FROM testforge.shared_secrets WHERE id=$1', [secretId(ref)])).rows[0];
      return row ? decryptSecret(row.payload, key) : null;
    });
  }
  async metadata(ref: SecretReference | string) {
    return this.run(async client => {
      const row = (await client.query<{ payload: EncryptedSecret }>('SELECT payload FROM testforge.shared_secrets WHERE id=$1', [secretId(ref)])).rows[0];
      return row ? secretMetadata(row.payload) : null;
    });
  }
  async set(input: { id: string; projectId: string; value: string; classification?: string }) {
    return this.run(async (client, key) => {
      const now = Date.now();
      const meta: SecretMetadata = { id: input.id, projectId: input.projectId, createdAt: now, updatedAt: now, version: 1, classification: input.classification };
      await client.query('INSERT INTO testforge.shared_secrets(id,project_id,payload) VALUES ($1,$2,$3)',
        [meta.id, meta.projectId, JSON.stringify({ ...meta, ...encryptSecret(input.value, key) })]);
      return meta;
    });
  }
  async update(ref: SecretReference | string, value: string) {
    return this.run(async (client, key) => {
      const row = (await client.query<{ payload: EncryptedSecret }>('SELECT payload FROM testforge.shared_secrets WHERE id=$1 FOR UPDATE', [secretId(ref)])).rows[0];
      if (!row) throw new Error('Secret not found');
      const meta = { ...secretMetadata(row.payload), updatedAt: Date.now(), version: row.payload.version + 1 };
      await client.query('UPDATE testforge.shared_secrets SET payload=$2 WHERE id=$1',
        [meta.id, JSON.stringify({ ...meta, ...encryptSecret(value, key) })]);
      return meta;
    });
  }
  async delete(ref: SecretReference | string) {
    await this.run(async client => { await client.query('DELETE FROM testforge.shared_secrets WHERE id=$1', [secretId(ref)]); });
  }
}

export async function checkSharedSecrets(db?: PostgresConnection) {
  if (process.env.TESTFORGE_SHARED_SECRETS !== 'true') return;
  if (!db) throw new Error('Shared secrets require PostgreSQL.');
  const key = configuredSecretKey();
  try {
    await db.withTransaction(async client => {
      await checkSecretKey(client, key);
      await client.query('SELECT id FROM testforge.shared_secrets LIMIT 0');
    });
  } catch { throw new Error('Shared secret storage is unavailable or its key does not match.'); }
}
