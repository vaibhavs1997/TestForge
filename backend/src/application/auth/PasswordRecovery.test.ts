import { describe, expect, it } from 'vitest';
import { recoveryOrigin, resetPassword } from './PasswordRecovery.js';

describe('password recovery validation', () => {
  it('rejects malformed tokens and short passwords before accessing storage', async () => {
    expect(await resetPassword('invalid', 'a long password')).toBe(false);
    expect(await resetPassword('a'.repeat(64), 'short')).toBe(false);
    expect(await resetPassword('a'.repeat(64), '界'.repeat(25))).toBe(false);
  });
  it('requires a credential-free HTTPS origin', () => {
    const previous = process.env.TESTFORGE_PUBLIC_URL;
    try {
      for (const url of ['http://example.com', 'https://user@example.com', 'https://example.com/path']) {
        process.env.TESTFORGE_PUBLIC_URL = url;
        expect(recoveryOrigin()).toBeNull();
      }
      process.env.TESTFORGE_PUBLIC_URL = 'https://example.com';
      expect(recoveryOrigin()).toBe('https://example.com');
    } finally {
      if (previous === undefined) delete process.env.TESTFORGE_PUBLIC_URL;
      else process.env.TESTFORGE_PUBLIC_URL = previous;
    }
  });
});
