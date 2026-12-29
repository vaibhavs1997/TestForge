import { describe, expect, it } from 'vitest';
import { totp, matchingCounter, recoveryCodes, sealSecret, openSecret } from './AccountMfa.js';

describe('authenticator security', () => {
  // RFC 6238 SHA-1 test secret, base32 encoded.
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  it('matches the RFC test vector with six digits', () => {
    expect(totp(secret, 1)).toBe('287082');
    expect(matchingCounter(secret, '287082', 59_000)).toBe(1);
    expect(matchingCounter(secret, 'invalid', 59_000)).toBeNull();
  });
  it('generates independent recovery codes and hashes', () => {
    const { codes, hashes } = recoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(hashes).toHaveLength(10);
    expect(hashes[0]).not.toBe(codes[0]);
  });
  it('encrypts and authenticates authenticator secrets', () => {
    const previous = process.env.TESTFORGE_SECRET_STORE_KEY;
    try {
      process.env.TESTFORGE_SECRET_STORE_KEY = Buffer.alloc(32, 7).toString('base64');
      const encrypted = sealSecret(secret);
      expect(encrypted).not.toContain(secret);
      expect(openSecret(encrypted)).toBe(secret);
      const parts = encrypted.split('.');
      parts[1] = Buffer.alloc(16).toString('base64');
      expect(() => openSecret(parts.join('.'))).toThrow();
    } finally {
      if (previous === undefined) delete process.env.TESTFORGE_SECRET_STORE_KEY;
      else process.env.TESTFORGE_SECRET_STORE_KEY = previous;
    }
  });
});
