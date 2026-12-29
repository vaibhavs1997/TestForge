import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface EncryptedValue { cipherText: string; iv: string; tag: string; }

export function configuredSecretKey(value = process.env.TESTFORGE_SECRET_STORE_KEY): Buffer {
  const raw = value?.trim() || '';
  const key = Buffer.from(raw, 'base64');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || key.length !== 32 || key.toString('base64') !== raw) {
    throw new Error('A canonical base64-encoded 32-byte secret store key is required.');
  }
  return key;
}

export function keyFingerprint(key: Buffer): string {
  return createHash('sha256').update(key).digest('hex');
}

export function encryptSecret(value: string, key: Buffer): EncryptedValue {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return { cipherText: encrypted.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

export function decryptSecret(value: EncryptedValue, key: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(value.cipherText, 'base64')), decipher.final()]).toString('utf8');
}
