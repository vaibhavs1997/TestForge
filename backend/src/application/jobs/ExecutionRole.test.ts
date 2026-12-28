import { describe, expect, it } from 'vitest';
import { executionRole, workerConcurrency } from './ExecutionRole.js';

describe('execution roles', () => {
  it('defaults to embedded and requires PostgreSQL for separate roles', () => {
    expect(executionRole({})).toBe('embedded');
    expect(() => executionRole({ TESTFORGE_EXECUTION_ROLE: 'worker' })).toThrow();
    expect(executionRole({ TESTFORGE_EXECUTION_ROLE: 'worker', PERSISTENCE_DRIVER: 'postgres' })).toBe('worker');
    expect(() => executionRole({ TESTFORGE_EXECUTION_ROLE: 'unknown' })).toThrow();
  });
  it('bounds concurrency', () => {
    expect(workerConcurrency({})).toBe(1);
    expect(workerConcurrency({ TESTFORGE_WORKER_CONCURRENCY: '4' })).toBe(4);
    for (const value of ['0', '-1', '17', '1.5', 'abc']) {
      expect(() => workerConcurrency({ TESTFORGE_WORKER_CONCURRENCY: value })).toThrow();
    }
  });
});
