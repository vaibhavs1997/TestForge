import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configuredSecretKey, decryptSecret, encryptSecret, keyFingerprint } from './SecretCipher.js';
import { PostgresSecretStore, type EncryptedSecret } from './PostgresSecretStore.js';
import { readSecretSource, rotateSecrets } from './SecretStoreMigration.js';

const key = Buffer.alloc(32, 1);
const next = Buffer.alloc(32, 2);
let dir = '';
afterEach(() => {
  vi.restoreAllMocks(); vi.unstubAllEnvs();
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function database() {
  let fingerprint = keyFingerprint(key);
  const rows = new Map<string, EncryptedSecret>();
  const statements: string[] = [];
  const client = { async query(sql: string, args: unknown[] = []) {
    statements.push(sql);
    if (sql.includes('SELECT key_fingerprint')) return { rows: [{ key_fingerprint: fingerprint }] };
    if (sql.startsWith('INSERT INTO testforge.shared_secrets')) {
      const id = String(args[0]);
      if (rows.has(id)) throw new Error('duplicate');
      rows.set(id, JSON.parse(String(args[2])));
    } else if (sql.startsWith('SELECT payload FROM testforge.shared_secrets WHERE')) {
      const row = rows.get(String(args[0])); return { rows: row ? [{ payload: structuredClone(row) }] : [] };
    } else if (sql.startsWith('SELECT payload FROM testforge.shared_secrets FOR UPDATE')) {
      return { rows: [...rows.values()].map(payload => ({ payload: structuredClone(payload) })) };
    } else if (sql.startsWith('UPDATE testforge.shared_secrets')) {
      rows.set(String(args[0]), JSON.parse(String(args[1])));
    } else if (sql.startsWith('UPDATE testforge.secret_store_state')) {
      fingerprint = String(args[0]);
    } else if (sql.startsWith('DELETE FROM testforge.shared_secrets')) rows.delete(String(args[0]));
    return { rows: [] };
  } };
  const db = { async withTransaction<T>(fn: (c: typeof client) => Promise<T>) {
    const saved = structuredClone([...rows]); const savedKey = fingerprint;
    try { return await fn(client); }
    catch (error) { rows.clear(); for (const [id, row] of saved) rows.set(id, row); fingerprint = savedKey; throw error; }
  } };
  return { db, rows, statements };
}

describe('shared secret storage', () => {
  it('encrypts, versions and rotates without exposing plaintext', async () => {
    vi.stubEnv('TESTFORGE_SECRET_STORE_KEY', key.toString('base64'));
    const { db, rows, statements } = database();
    const store = new PostgresSecretStore(db as never);
    await store.set({ id: 's', projectId: 'p', value: 'sensitive-value' });
    expect(JSON.stringify([...rows.values()])).not.toContain('sensitive-value');
    expect(await store.get('s')).toBe('sensitive-value');
    expect((await store.update('s', 'new-value')).version).toBe(2);
    expect(await rotateSecrets(db as never, next, false)).toMatchObject({ count: 1, status: 'validated and rolled back' });
    expect(await store.get('s')).toBe('new-value');
    await rotateSecrets(db as never, next, true);
    await expect(store.get('s')).rejects.toThrow('storage operation failed');
    vi.stubEnv('TESTFORGE_SECRET_STORE_KEY', next.toString('base64'));
    expect(await store.get('s')).toBe('new-value');
    expect(statements.some(sql => sql.includes('pg_advisory_xact_lock(74632017)'))).toBe(true);
    expect(statements.some(sql => sql.includes('pg_advisory_xact_lock_shared(74632017)'))).toBe(true);
    await store.delete('s');
    expect(await store.get('s')).toBeNull();
  });
  it('rejects invalid keys and authenticated ciphertext tampering', () => {
    expect(() => configuredSecretKey('bad')).toThrow();
    const value = encryptSecret('secret', key);
    expect(decryptSecret(value, key)).toBe('secret');
    expect(() => decryptSecret(value, next)).toThrow();
    expect(() => decryptSecret({ ...value, tag: Buffer.alloc(16).toString('base64') }, key)).toThrow();
  });
  it('requires explicit empty migration and rejects duplicate source records', () => {
    dir = mkdtempSync(join(tmpdir(), 'tf-secret-'));
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    expect(() => readSecretSource(false)).toThrow();
    expect(readSecretSource(true)).toEqual([]);
    mkdirSync(join(dir, 'data', 'runtime'), { recursive: true });
    const row = { id: 's', projectId: 'p', version: 1, createdAt: 1, updatedAt: 1, ...encryptSecret('value', key) };
    writeFileSync(join(dir, 'data', 'runtime', 'secrets.enc.json'), JSON.stringify([row, row]));
    expect(() => readSecretSource(false)).toThrow();
    expect(() => readSecretSource(true)).toThrow();
  });
});
