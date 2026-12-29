import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const magic = Buffer.from('TFB1');
export function backupKey(value: string | undefined): Buffer {
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new Error('A base64 32-byte backup key is required.');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) throw new Error('Invalid backup key.');
  return key;
}
export function encryptBackup(data: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(magic);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([magic, iv, cipher.getAuthTag(), encrypted]);
}
export function decryptBackup(data: Buffer, key: Buffer): Buffer {
  if (data.length < 32 || !data.subarray(0,4).equals(magic)) throw new Error('Invalid encrypted backup.');
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(4,16));
  cipher.setAAD(magic);
  cipher.setAuthTag(data.subarray(16,32));
  return Buffer.concat([cipher.update(data.subarray(32)), cipher.final()]);
}
