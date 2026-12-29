import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
const storage = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));
vi.mock('../../infrastructure/auth/mongoClient.js', () => ({ getMongoDb: () => ({ collection: () => storage }) }));
import { verifyMfa } from './AccountMfa.js';

describe('recovery code verification', () => {
  it('consumes a code atomically and rejects reuse', async () => {
    const code = 'a'.repeat(24);
    const hash = createHash('sha256').update(code).digest('hex');
    let used = false;
    storage.findOne.mockResolvedValue({ secret: 'encrypted' });
    storage.updateOne.mockImplementation(async (filter, update) => {
      expect(filter.recoveryHashes).toBe(hash);
      expect(update.$pull.recoveryHashes.$eq).toBe(hash);
      const modifiedCount = used ? 0 : 1;
      used = true;
      return { modifiedCount };
    });
    expect(await verifyMfa('user', code)).toBe(true);
    expect(await verifyMfa('user', code)).toBe(false);
  });
});
