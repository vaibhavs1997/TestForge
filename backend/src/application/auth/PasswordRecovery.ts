import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import nodemailer from 'nodemailer';
import { getMongoDb, getUsersCollectionName } from '../../infrastructure/auth/mongoClient.js';
import { normalizeEmail } from '../../domain/auth/normalizeEmail.js';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export function recoveryOrigin(): string | null {
  try {
    const url = new URL(process.env.TESTFORGE_PUBLIC_URL || '');
    return url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash
      ? url.origin : null;
  } catch { return null; }
}
export async function requestPasswordReset(email: string): Promise<void> {
  const origin = recoveryOrigin();
  if (!origin || !process.env.SMTP_HOST || !process.env.MAIL_FROM) throw new Error('Account recovery is not configured');
  const id = normalizeEmail(email);
  if (id.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) return;
  const db = getMongoDb();
  const user = await db.collection(getUsersCollectionName()).findOne({ id, isActive: { $ne: false } });
  if (!user) return;
  const token = randomBytes(32).toString('hex');
  await db.collection('passwordRecovery').updateOne({ _id: id as never }, {
    $set: { tokenHash: digest(token), expiresAt: new Date(Date.now() + 15 * 60_000) },
  }, { upsert: true });
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    requireTLS: port !== 465 && process.env.SMTP_SECURE !== 'true',
  });
  await transport.sendMail({ from: process.env.MAIL_FROM, to: id, subject: 'Reset your TestForge password',
    text: 'Use this link within 15 minutes to reset your password: ' + origin + '/reset-password#' + token });
}

export async function resetPassword(token: string, password: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token) || password.length < 12 || Buffer.byteLength(password) > 72) return false;
  const db = getMongoDb();
  const tokenHash = digest(token);
  const valid = await db.collection('passwordRecovery').findOne({ tokenHash, expiresAt: { $gt: new Date() } });
  if (!valid) return false;
  const hash = await bcrypt.hash(password, 12);
  const record = await db.collection('passwordRecovery').findOneAndDelete({
    tokenHash, expiresAt: { $gt: new Date() },
  });
  if (!record) return false;
  const id = String(record._id);
  // Revoke existing account sessions before changing the password.
  await db.collection('accountSessionRevocations').updateOne({ _id: id as never }, { $set: { revokedAt: Math.floor(Date.now() / 1000) } }, { upsert: true });
  await db.collection('accountSessions').deleteMany({ subject: id });
  const result = await db.collection(getUsersCollectionName()).updateOne({ id, isActive: { $ne: false } }, { $set: { password: hash } });
  return result.matchedCount === 1;
}
export async function accountSessionValid(subject: string, issuedAt?: number): Promise<boolean> {
  if (!issuedAt) return false;
  const record = await getMongoDb().collection('accountSessionRevocations').findOne({ _id: subject as never });
  return !record || (typeof record.revokedAt === 'number' && issuedAt > record.revokedAt);
}
