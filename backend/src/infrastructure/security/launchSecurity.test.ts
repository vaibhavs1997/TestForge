import { describe, expect, it, vi } from 'vitest';
import { parseTrustedProxies } from './trustedProxies.js';
import { createRateLimiter, LocalRateLimitStore } from './rateLimiter.js';
import type { Request, Response, NextFunction } from 'express';

describe('trusted proxy configuration', () => {
  it('does not trust forwarded headers by default', () => {
    expect(parseTrustedProxies()).toBe(false);
  });
  it('accepts explicit addresses and bounded networks', () => {
    expect(parseTrustedProxies('127.0.0.1, 10.0.0.0/8, ::1')).toEqual(['127.0.0.1', '10.0.0.0/8', '::1']);
  });
  it.each(['0.0.0.0/0', '::/0', 'true', '127.0.0.1,', '10.0.0.0/33'])('rejects %s', value => {
    expect(() => parseTrustedProxies(value)).toThrow();
  });
});

describe('rate limiting', () => {
  it('uses the resolved address and separates endpoint buckets', async () => {
    const store = new LocalRateLimitStore();
    const login = createRateLimiter({ max: 1, keyPrefix: 'login' }, store);
    const register = createRateLimiter({ max: 1, keyPrefix: 'register' }, store);
    const req = { ip: '192.0.2.1', socket: { remoteAddress: '192.0.2.1' }, headers: { 'x-forwarded-for': '198.51.100.1' } } as unknown as Request;
    const json = vi.fn();
    const res = { status: vi.fn().mockReturnValue({ json }) } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await login(req, res, next);
    req.headers['x-forwarded-for'] = '198.51.100.2';
    await login(req, res, next);
    await register(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledTimes(1);
  });
});
