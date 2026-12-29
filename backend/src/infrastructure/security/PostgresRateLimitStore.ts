import { createHash } from 'node:crypto';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import type { RateLimitStore } from './rateLimiter.js';

export class PostgresRateLimitStore implements RateLimitStore {
  constructor(private readonly db: PostgresConnection) {}
  async initialize() {
    await this.db.query('SELECT key_hash, count, reset_at FROM testforge.rate_limits LIMIT 0');
  }
  async increment(key: string, windowMs: number) {
    const hash = createHash('sha256').update(key).digest('hex');
    const result = await this.db.query<{ count: number; reset_ms: string }>(`
      INSERT INTO testforge.rate_limits AS limits (key_hash, count, reset_at)
      VALUES ($1, 1, clock_timestamp() + $2 * interval '1 millisecond')
      ON CONFLICT (key_hash) DO UPDATE SET
        count = CASE WHEN limits.reset_at <= clock_timestamp() THEN 1 ELSE limits.count + 1 END,
        reset_at = CASE WHEN limits.reset_at <= clock_timestamp() THEN excluded.reset_at ELSE limits.reset_at END
      RETURNING count, (extract(epoch FROM reset_at) * 1000)::bigint::text AS reset_ms
    `, [hash, windowMs]);
    return { count: result.rows[0].count, resetTime: Number(result.rows[0].reset_ms) };
  }
}
