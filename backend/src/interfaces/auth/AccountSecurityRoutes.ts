import { Router } from 'express';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { AppError } from '../middleware/ErrorHandler.js';
import { ERROR_CODES, createSuccessResponse } from '../../shared/ApiResponse.js';
import { AuthRepository } from '../../infrastructure/auth/AuthRepository.js';
import { getMongoDb } from '../../infrastructure/auth/mongoClient.js';
import { listSessions, revokeSession, revokeAllSessions } from '../../application/auth/AccountSecurity.js';
import { newAuthenticatorSecret, sealSecret, openSecret, matchingCounter, verifyMfa, recoveryCodes } from '../../application/auth/AccountMfa.js';

export function accountSecurityRoutes() {
  const router = Router();
  const subject = (req: import('express').Request) => {
    if (!req.auth?.sessionId) throw new AppError(403, 'An account session is required', ERROR_CODES.FORBIDDEN);
    return req.auth.subject;
  };
  const reauthenticate = async (id: string, password: unknown) => {
    if (typeof password !== 'string' || !(await new AuthRepository().verifyLogin(id, password))) {
      throw new AppError(401, 'Invalid credentials', ERROR_CODES.UNAUTHORIZED);
    }
  };
  router.post('/account/logout', asyncHandler(async (req, res) => {
    await revokeSession(subject(req), req.auth!.sessionId!);
    res.json(createSuccessResponse({ revoked: true }));
  }));
  router.get('/account/sessions', asyncHandler(async (req, res) => {
    res.json(createSuccessResponse({ sessions: await listSessions(subject(req)), currentId: req.auth?.sessionId }));
  }));
  router.delete('/account/sessions/:id', asyncHandler(async (req, res) => {
    if (!(await revokeSession(subject(req), req.params.id))) throw new AppError(404, 'Session not found', ERROR_CODES.NOT_FOUND);
    res.json(createSuccessResponse({ revoked: true }));
  }));
  router.get('/account/mfa', asyncHandler(async (req, res) => {
    const record = await getMongoDb().collection('accountMfa').findOne({ _id: subject(req) as never });
    res.json(createSuccessResponse({ enabled: record?.enabled === true }));
  }));
  router.post('/account/mfa/setup', asyncHandler(async (req, res) => {
    const id = subject(req);
    await reauthenticate(id, req.body?.password);
    const collection = getMongoDb().collection('accountMfa');
    if (await collection.findOne({ _id: id as never, enabled: true })) throw new AppError(409, 'MFA already enabled', ERROR_CODES.CONFLICT);
    const secret = newAuthenticatorSecret();
    await collection.updateOne({ _id: id as never, enabled: { $ne: true } }, {
      $set: { secret: sealSecret(secret), enabled: false, expiresAt: new Date(Date.now() + 600_000) },
    }, { upsert: true });
    res.json(createSuccessResponse({ secret, uri: 'otpauth://totp/' + encodeURIComponent('TestForge:' + id) +
      '?secret=' + secret + '&issuer=TestForge' }));
  }));
  router.post('/account/mfa/confirm', asyncHandler(async (req, res) => {
    const id = subject(req);
    const collection = getMongoDb().collection('accountMfa');
    const record = await collection.findOne({ _id: id as never, enabled: false, expiresAt: { $gt: new Date() } });
    const counter = record && typeof record.secret === 'string'
      ? matchingCounter(openSecret(record.secret), String(req.body?.code || '')) : null;
    if (counter === null) throw new AppError(400, 'Invalid or expired setup code', ERROR_CODES.VALIDATION_ERROR);
    const recovery = recoveryCodes();
    const result = await collection.updateOne({ _id: id as never, enabled: false, secret: record!.secret }, {
      $set: { enabled: true, lastCounter: counter, recoveryHashes: recovery.hashes }, $unset: { expiresAt: '' },
    });
    if (!result.modifiedCount) throw new AppError(409, 'Setup changed', ERROR_CODES.CONFLICT);
    await revokeAllSessions(id);
    res.json(createSuccessResponse({ enabled: true, signInAgain: true, recoveryCodes: recovery.codes }));
  }));
  router.post('/account/mfa/disable', asyncHandler(async (req, res) => {
    const id = subject(req);
    await reauthenticate(id, req.body?.password);
    if (!(await verifyMfa(id, String(req.body?.code || '')))) throw new AppError(400, 'Invalid code', ERROR_CODES.VALIDATION_ERROR);
    await getMongoDb().collection('accountMfa').deleteOne({ _id: id as never });
    await revokeAllSessions(id);
    res.json(createSuccessResponse({ enabled: false, signInAgain: true }));
  }));
  return router;
}
