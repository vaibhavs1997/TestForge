import { describe, expect, it, vi } from 'vitest';
import { createProjectRepository } from '../persistence/createProjectRepository.js';
import { PostgresConnection } from '../database/PostgresConnection.js';
import { validateProjectRegistry } from './ProjectMigration.js';
import { PostgresProjectRepository } from './PostgresProjectRepository.js';

const original = { id: 'A_01', name: 'Alpha', projectKey: 'alpha', createdAt: 123, updatedAt: 456,
  tenantId: 'org', ownerId: 'owner', status: 'archived', lastOpenedAt: 335 };
const db = () => new PostgresConnection({ enabled: false, ssl: false, maxPoolSize: 1, connectionTimeoutMs: 1000 });

describe('PostgreSQL project registry', () => {
  it('accepts complete and legacy records without modifying them', () => {
    const rows = [original, { id: 'B', name: 'Beta', projectKey: 'beta', createdAt: 0, updatedAt: 0 }];
    const before = structuredClone(rows);
    validateProjectRegistry(rows);
    expect(rows).toEqual(before);
  });

  it('rejects corrupt metadata, collisions, invalid identifiers and unknown fields', () => {
    for (const input of [null, {}, [null], [original, original],
      [original, { ...original, id: 'A_02', projectKey: 'ALPHA' }],
      [original, { ...original, id: 'a_01', projectKey: 'other' }],
      ...[{ id: '../bad' }, { ownerId: 1 }, { tenantId: false }, { projectKey: '' }, { updatedAt: 'x' },
        { status: 'invalid' }, { extra: true }].map(patch => [{ ...original, ...patch }])]) {
      expect(() => validateProjectRegistry(input)).toThrow();
    }
  });

  it('never falls back to file storage or exposes driver details', async () => {
    expect(() => createProjectRepository('postgres', '')).toThrow('connection required');
    const connection = db();
    vi.spyOn(connection, 'query').mockRejectedValue(new Error('sensitive driver diagnostics'));
    const repo = createProjectRepository('postgres', '', connection);
    expect(repo).toBeInstanceOf(PostgresProjectRepository);
    await expect(repo.list()).rejects.toMatchObject({ statusCode: 503, message: 'Project storage is unavailable.' });
    await expect(repo.findById('A')).rejects.toMatchObject({ statusCode: 503 });
    await expect(repo.delete('../bad')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('maps conflicts and missing updates to stable API errors', async () => {
    const connection = db();
    vi.spyOn(connection, 'query').mockRejectedValueOnce({ code: '23505' }).mockResolvedValue({ rows: [] });
    const repo = new PostgresProjectRepository(connection);
    await expect(repo.update('A', { projectKey: 'Duplicate' })).rejects.toMatchObject({ statusCode: 409 });
    await expect(repo.update('A', { name: 'missing' })).rejects.toMatchObject({ statusCode: 404 });
    expect(await repo.findById('missing')).toBeNull();
  });
});
