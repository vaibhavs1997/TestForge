import jwt from 'jsonwebtoken';
import { getAuthConfig } from '../../config.js';
import type { PublicUser } from '../../domain/auth/types.js';
import { normalizeEmail } from '../../domain/auth/normalizeEmail.js';
import { AuthRepository } from '../../infrastructure/auth/AuthRepository.js';
import { createAccountSession, emailAllowed, sendVerification, verificationRequired } from './AccountSecurity.js';
import { getMongoDb } from '../../infrastructure/auth/mongoClient.js';
import { signChallenge, verifyMfa, readChallenge } from './AccountMfa.js';
import { sendWelcomeEmail } from './sendWelcomeEmail.js';

export interface AuthTokenPair {
  accessToken: string;
  expiresIn: string;
  user: PublicUser;
  welcomeEmailSent?: boolean;
}

export class AuthService {
  constructor(private readonly repository = new AuthRepository()) {}

  async register(input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    organizationName: string;
    displayName?: string;
  }, agent?: string): Promise<AuthTokenPair | { verificationRequired: true }> {
    let firstName = input.firstName?.trim() ?? '';
    let lastName = input.lastName?.trim() ?? '';
    if (!firstName && !lastName && input.displayName?.trim()) {
      const parts = input.displayName.trim().split(/\s+/);
      firstName = parts[0] ?? '';
      lastName = (parts.slice(1).join(' ') || parts[0]) ?? '';
    }
    const user = await this.repository.registerUser({
      email: normalizeEmail(input.email),
      password: input.password,
      firstName,
      lastName,
      organizationName: input.organizationName ?? '',
    });

    if (verificationRequired()) {
      try { await sendVerification(user.id); } catch { /* The user can request another link. */ }
      return { verificationRequired: true };
    }
    let welcomeEmailSent = false;
    try {
      welcomeEmailSent = await sendWelcomeEmail({
        to: user.email,
        firstName,
        organizationName: input.organizationName ?? '',
      });
    } catch (err) {
      console.error('[welcome-email] Failed to send:', err);
    }

    return { ...await this.issueToken(user, agent), welcomeEmailSent };
  }

  async login(email: string, password: string, agent?: string): Promise<AuthTokenPair | { mfaRequired: true; challenge: string }> {
    const normalized = normalizeEmail(email);
    if (!normalized || !password) {
      throw new Error('Email and password are required');
    }
    const user = await this.repository.verifyLogin(normalized, password);
    if (!user) {
      throw new Error('Invalid email or password');
    }
    if (!(await emailAllowed(user.id))) throw new Error('Verify your email before signing in');
    const mfa = await getMongoDb().collection('accountMfa').findOne({ _id: user.id as never, enabled: true });
    if (mfa) return { mfaRequired: true, challenge: signChallenge(user.id) };
    return this.issueToken(user, agent);
  }

  async getPublicProfile(userId: string): Promise<PublicUser | null> {
    const doc = await this.repository.findUserById(userId);
    if (!doc) return null;
    return {
      id: doc.id,
      email: doc.id,
      displayName: `${doc.firstName} ${doc.lastName}`.trim(),
      tenantId: doc.tenantId ?? doc.id,
      role: 'owner',
    };
  }

  async completeMfa(challenge: string, code: string, agent?: string): Promise<AuthTokenPair> {
    const subject = await readChallenge(challenge);
    if (!subject || !(await emailAllowed(subject)) || !(await verifyMfa(subject, code))) throw new Error('Invalid or expired code');
    const user = await this.getPublicProfile(subject);
    if (!user) throw new Error('Account unavailable');
    return this.issueToken(user, agent);
  }

  async issueToken(user: PublicUser, agent?: string): Promise<AuthTokenPair> {
    const { jwtSecret } = getAuthConfig();
    if (!jwtSecret) {
      throw new Error('JWT signing is not configured');
    }
    const expiresIn = '12h';
    const sessionId = await createAccountSession(user.id, agent);
    const accessToken = jwt.sign(
      {
        sub: user.id,
        accountSession: true,
        sessionId,
        email: user.email,
        tenantId: user.tenantId,
        role: user.role,
      },
      jwtSecret,
      { expiresIn },
    );
    return { accessToken, expiresIn, user };
  }
}

export default AuthService;
