import { requestPasswordReset, resetPassword, recoveryOrigin } from '../../application/auth/PasswordRecovery.js';
import { verifyEmail, sendVerification, verificationRequired } from '../../application/auth/AccountSecurity.js';
import { getMongoDb, getUsersCollectionName } from '../../infrastructure/auth/mongoClient.js';
import { Router } from 'express';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';
import { getAuthConfig, getEnterpriseAuthConfig } from '../../config.js';
import type { AuthService } from '../../application/auth/AuthService.js';
import { AppError } from '../middleware/ErrorHandler.js';
import { ERROR_CODES } from '../../shared/ApiResponse.js';
import { normalizeEmail } from '../../domain/auth/normalizeEmail.js';

export function createAuthRoutes(authService: AuthService): Router {
  const router = Router();

  router.get('/auth/config', (_req, res) => {
    const enterprise = getEnterpriseAuthConfig();
    const auth = getAuthConfig();
    res.status(200).json(
      createSuccessResponse({
        loginRequired: enterprise.requireLogin,
        registerAllowed: enterprise.requireLogin,
        authEnabled: auth.enabled,
      }),
    );
  });

  router.post(
    '/auth/register',
    asyncHandler(async (req, res) => {
      if (!getEnterpriseAuthConfig().requireLogin) {
        throw new AppError(403, 'Registration is disabled', ERROR_CODES.FORBIDDEN);
      }
      if (verificationRequired() && (!recoveryOrigin() || !process.env.SMTP_HOST || !process.env.MAIL_FROM)) {
        throw new AppError(503, 'Email verification is not configured', ERROR_CODES.FORBIDDEN);
      }
      const { email, password, displayName, organizationName, firstName, lastName } = req.body ?? {};
      try {
        const result = await authService.register({
          email: normalizeEmail(String(email ?? '')),
          password: String(password ?? ''),
          displayName: displayName ? String(displayName) : undefined,
          organizationName: organizationName ? String(organizationName) : '',
          firstName: firstName ? String(firstName) : '',
          lastName: lastName ? String(lastName) : '',
        }, req.get('user-agent'));
        res.status(201).json(createSuccessResponse(result));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Registration failed';
        if (message.includes('already exists')) {
          throw new AppError(409, message, ERROR_CODES.CONFLICT);
        }
        throw new AppError(400, message, ERROR_CODES.VALIDATION_ERROR);
      }
    }),
  );

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      if (!getEnterpriseAuthConfig().requireLogin) {
        throw new AppError(403, 'Login is disabled', ERROR_CODES.FORBIDDEN);
      }
      const { email, password } = req.body ?? {};
      try {
        const result = await authService.login(
          normalizeEmail(String(email ?? '')),
          String(password ?? ''), req.get('user-agent'),
        );
        res.status(200).json(createSuccessResponse(result));
      } catch (err) {
        throw new AppError(
          401,
          err instanceof Error ? err.message : 'Invalid credentials',
          ERROR_CODES.UNAUTHORIZED,
        );
      }
    }),
  );

  router.post('/auth/forgot-password', asyncHandler(async (req, res) => {
    if (!getEnterpriseAuthConfig().requireLogin || !recoveryOrigin() || !process.env.SMTP_HOST || !process.env.MAIL_FROM) {
      throw new AppError(503, 'Account recovery is unavailable', ERROR_CODES.FORBIDDEN);
    }
    try {
      await requestPasswordReset(typeof req.body?.email === 'string' ? req.body.email : '');
    } catch {
      // Keep responses identical for existing and unknown accounts.
    }
    res.json(createSuccessResponse({ message: 'If the account exists, a reset link will be sent.' }));
  }));
  router.post('/auth/reset-password', asyncHandler(async (req, res) => {
    if (!getEnterpriseAuthConfig().requireLogin) throw new AppError(403, 'Account recovery unavailable', ERROR_CODES.FORBIDDEN);
    const ok = await resetPassword(typeof req.body?.token === 'string' ? req.body.token : '',
      typeof req.body?.password === 'string' ? req.body.password : '');
    if (!ok) throw new AppError(400, 'Invalid or expired link, or password must be 12 characters and at most 72 bytes', ERROR_CODES.VALIDATION_ERROR);
    res.json(createSuccessResponse({ message: 'Password updated' }));
  }));
  router.post('/auth/mfa', asyncHandler(async (req, res) => {
    try {
      const result = await authService.completeMfa(String(req.body?.challenge || ''), String(req.body?.code || ''), req.get('user-agent'));
      res.json(createSuccessResponse(result));
    } catch { throw new AppError(401, 'Invalid or expired code', ERROR_CODES.UNAUTHORIZED); }
  }));
  router.post('/auth/verify-email', asyncHandler(async (req, res) => {
    if (!(await verifyEmail(String(req.body?.token || '')))) throw new AppError(400, 'Invalid or expired link', ERROR_CODES.VALIDATION_ERROR);
    res.json(createSuccessResponse({ verified: true }));
  }));
  router.post('/auth/resend-verification', asyncHandler(async (req, res) => {
    if (verificationRequired()) {
      const id = normalizeEmail(String(req.body?.email || ''));
      try {
        const user = await getMongoDb().collection(getUsersCollectionName()).findOne({ id, emailVerified: false, isActive: { $ne: false } });
        if (user) await sendVerification(id);
      } catch { /* Keep account existence private. */ }
    }
    res.json(createSuccessResponse({ message: 'If verification is pending, an email will be sent.' }));
  }));
  return router;
}

export default createAuthRoutes;
