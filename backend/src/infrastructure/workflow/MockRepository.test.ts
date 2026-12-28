import { describe, expect, it } from 'vitest';
import { mockMatches, validateMock } from './MockRepository.js';

describe('mock routes', () => {
  it('matches methods and path segments without executing patterns', () => {
    const data = validateMock({ method: 'GET', path: '/users/:id', status: 200, body: { ok: true } });
    const mock = { ...data, id: 'm', projectId: 'p' };
    expect(mockMatches(mock, 'GET', '/users/123')).toBe(true);
    expect(mockMatches(mock, 'POST', '/users/123')).toBe(false);
    expect(mockMatches(mock, 'GET', '/users/123/extra')).toBe(false);
    expect(() => validateMock({ ...data, path: '/users/../admin' })).toThrow();
    expect(() => validateMock({ ...data, status: 100 })).toThrow();
  });
});
