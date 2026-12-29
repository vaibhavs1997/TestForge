import { describe, expect, it, vi } from 'vitest';
import { PostgresRateLimitStore } from './PostgresRateLimitStore.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';

describe('shared rate limits', () => {
  it('hashes client keys and uses an atomic database increment', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ count: 2, reset_ms: '12345' }] });
    const store = new PostgresRateLimitStore({ query } as unknown as PostgresConnection);
    expect(await store.increment('login:192.0.2.1', 1000)).toEqual({ count: 2, resetTime: 12345 });
    expect(query.mock.calls[0][0]).toContain('ON CONFLICT');
    expect(query.mock.calls[0][1][0]).toMatch(/^[a-f0-9]{64}$/);
    expect(query.mock.calls[0][1][1]).toBe(1000);
  });
});
