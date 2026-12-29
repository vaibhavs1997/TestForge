import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { backupKey, encryptBackup, decryptBackup } from './EncryptedBackup.js';

describe('encrypted backups', () => {
  it('authenticates contents and rejects wrong keys and tampering', () => {
    const key = randomBytes(32);
    const original = Buffer.from('private data');
    const encrypted = encryptBackup(original, key);
    expect(decryptBackup(encrypted, key)).toEqual(original);
    expect(() => decryptBackup(encrypted, randomBytes(32))).toThrow();
    encrypted[encrypted.length - 1] ^= 1;
    expect(() => decryptBackup(encrypted, key)).toThrow();
    expect(() => backupKey('weak')).toThrow();
    expect(backupKey(key.toString('base64'))).toEqual(key);
  });
});
