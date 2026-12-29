import { randomBytes, randomUUID, createHash } from 'node:crypto';
import nodemailer from 'nodemailer';
import { getMongoDb, getUsersCollectionName } from '../../infrastructure/auth/mongoClient.js';
import { recoveryOrigin } from './PasswordRecovery.js';

export const verificationRequired = () => {
  const configured = process.env.TESTFORGE_REQUIRE_VERIFIED_EMAIL;
  return configured === 'true' || (configured !== 'false' && ['production', 'staging'].includes(process.env.NODE_ENV || ''));
};
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export async function sendVerification(subject: string) {
  const origin = recoveryOrigin();
  if (!origin || !process.env.SMTP_HOST || !process.env.MAIL_FROM) throw new Error('Email verification is not configured');
  const token = randomBytes(32).toString('hex');
  await getMongoDb().collection('emailVerification').updateOne({ _id: subject as never }, {
    $set: { hash: tokenHash(token), expiresAt: new Date(Date.now() + 60 * 60_000) },
  }, { upsert: true });
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: process.env.SMTP_SECURE === 'true' || port === 465,
    requireTLS: port !== 465 && process.env.SMTP_SECURE !== 'true',
    auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  await transport.sendMail({ from: process.env.MAIL_FROM, to: subject, subject: 'Verify your TestForge email',
    text: 'Verify your email within one hour: ' + origin + '/verify-email#' + token });
}
export async function verifyEmail(token: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const record = await getMongoDb().collection('emailVerification').findOneAndDelete({
    hash: tokenHash(token), expiresAt: { $gt: new Date() },
  });
  if (!record) return false;
  const result = await getMongoDb().collection(getUsersCollectionName()).updateOne(
    { id: String(record._id), isActive: { $ne: false } }, { $set: { emailVerified: true } });
  return result.matchedCount === 1;
}
export async function emailAllowed(subject: string): Promise<boolean> {
  const user = await getMongoDb().collection(getUsersCollectionName()).findOne({ id: subject });
  return Boolean(user && user.isActive !== false && user.emailVerified !== false);
}
export async function createAccountSession(subject: string, agent?: string): Promise<string> {
  const id = randomUUID();
  await getMongoDb().collection('accountSessions').insertOne({
    _id: id as never, subject, agent: (agent || 'Unknown device').slice(0, 200),
    createdAt: new Date(), expiresAt: new Date(Date.now() + 12 * 60 * 60_000),
  });
  return id;
}
export async function sessionExists(subject: string, id: string): Promise<boolean> {
  return Boolean(await getMongoDb().collection('accountSessions').findOne({
    _id: id as never, subject, expiresAt: { $gt: new Date() },
  }));
}
export async function listSessions(subject: string) {
  const records = await getMongoDb().collection('accountSessions').find({ subject, expiresAt: { $gt: new Date() } })
    .project({ subject: 0 }).toArray();
  return records.map(r => ({ id: String(r._id), agent: r.agent, createdAt: r.createdAt, expiresAt: r.expiresAt }));
}
export async function revokeSession(subject: string, id: string): Promise<boolean> {
  const result = await getMongoDb().collection('accountSessions').deleteOne({ _id: id as never, subject });
  return result.deletedCount === 1;
}
export async function revokeAllSessions(subject: string) {
  const db = getMongoDb();
  await db.collection('accountSessionRevocations').updateOne({ _id: subject as never }, {
    $set: { revokedAt: Math.floor(Date.now() / 1000) },
  }, { upsert: true });
  await db.collection('accountSessions').deleteMany({ subject });
}
