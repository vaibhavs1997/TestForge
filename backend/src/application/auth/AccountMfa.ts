import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { accountSessionValid } from './PasswordRecovery.js';
import { getAuthConfig } from '../../config.js';
import { getMongoDb } from '../../infrastructure/auth/mongoClient.js';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function encode(bytes: Buffer): string {
  let bits = 0, value = 0, result = '';
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { result += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) result += alphabet[(value << (5 - bits)) & 31];
  return result;
}
function decode(input: string): Buffer {
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const char of input) {
    const n = alphabet.indexOf(char);
    if (n < 0) throw new Error('Invalid authenticator secret');
    value = (value << 5) | n; bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}
export const newAuthenticatorSecret = () => encode(randomBytes(20));
export function totp(secret: string, counter: number): string {
  const data = Buffer.alloc(8); data.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac('sha1', decode(secret)).update(data).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export function matchingCounter(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30_000);
  for (const counter of [current, current - 1, current + 1]) {
    if (timingSafeEqual(Buffer.from(totp(secret, counter)), Buffer.from(code))) return counter;
  }
  return null;
}
function encryptionKey(): Buffer {
  const key = Buffer.from(process.env.TESTFORGE_SECRET_STORE_KEY || '', 'base64');
  if (key.length !== 32) throw new Error('MFA requires TESTFORGE_SECRET_STORE_KEY');
  return key;
}
export function sealSecret(secret: string): string {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(x => x.toString('base64')).join('.');
}
export function openSecret(sealed: string): string {
  const [iv, tag, data] = sealed.split('.').map(x => Buffer.from(x, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
export function signChallenge(subject: string): string {
  const secret = getAuthConfig().jwtSecret;
  if (!secret) throw new Error('JWT signing is unavailable');
  return jwt.sign({ purpose: 'mfa-challenge' }, secret, { subject, expiresIn: '5m', jwtid: randomUUID() });
}
export async function readChallenge(token: string): Promise<string | null> {
  try {
    const secret = getAuthConfig().jwtSecret;
    if (!secret) return null;
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    return payload.purpose === 'mfa-challenge' && typeof payload.sub === 'string' && await accountSessionValid(payload.sub, payload.iat) ? payload.sub : null;
  } catch { return null; }
}
export function recoveryCodes() {
  const codes = Array.from({ length: 10 }, () => randomBytes(12).toString('hex'));
  return { codes, hashes: codes.map(code => createHash('sha256').update(code).digest('hex')) };
}
export async function verifyMfa(subject: string, code: string): Promise<boolean> {
  const collection = getMongoDb().collection<{ _id: string; enabled: boolean; secret: string; recoveryHashes: string[]; lastCounter?: number }>('accountMfa');
  const record = await collection.findOne({ _id: subject as never, enabled: true });
  if (!record || typeof record.secret !== 'string') return false;
  if (/^[a-f0-9]{24}$/.test(code)) {
    const hash = createHash('sha256').update(code).digest('hex');
    const result = await collection.updateOne({ _id: subject as never, enabled: true, recoveryHashes: hash }, {
      $pull: { recoveryHashes: { $eq: hash } },
    });
    return result.modifiedCount === 1;
  }
  const counter = matchingCounter(openSecret(record.secret), code);
  if (counter === null) return false;
  const updated = await collection.updateOne({
    _id: subject as never, enabled: true,
    $or: [{ lastCounter: { $exists: false } }, { lastCounter: { $lt: counter } }],
  }, { $set: { lastCounter: counter } });
  return updated.modifiedCount === 1;
}
