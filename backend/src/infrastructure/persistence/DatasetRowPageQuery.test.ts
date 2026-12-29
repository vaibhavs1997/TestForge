import { describe, expect, it, vi } from 'vitest';
import { queryDatasetRowPage, queryDatasetRowDuplicate } from './DatasetRowPageQuery.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

const options = { limit: 25, offset: 0, search: '', sortBy: 'createdAt', direction: 'asc' as const };
describe('PostgreSQL row pages', () => {
  it('scopes queries and binds pagination parameters', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ total: '42', items: [{ id: 'row' }] }] });
    const page = await queryDatasetRowPage({ query } as unknown as PostgresClient, 'project', 'dataset', options);
    expect(page).toEqual({ total: 42, items: [{ id: 'row' }] });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('project_id=$1 AND scope=$1'),
      ['project', 'dataset', 25, 0, '']);
  });
  it('binds custom field and search and falls back for complex values', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ complex: false }] })
      .mockResolvedValueOnce({ rows: [{ total: '0', items: [] }] });
    const client = { query } as unknown as PostgresClient;
    await queryDatasetRowPage(client, 'p', 'd', { ...options, search: 'ada', sortBy: 'value:name' });
    expect(query.mock.calls[1][1]).toEqual(['p', 'd', 25, 0, 'ada', 'name']);
    query.mockResolvedValueOnce({ rows: [{ complex: true }] });
    expect(await queryDatasetRowPage(client, 'p', 'd', { ...options, search: 'ada' })).toBeNull();
  });
  it('checks duplicates within the project and dataset, excluding the edited row', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ duplicate: true }] });
    expect(await queryDatasetRowDuplicate({ query } as unknown as PostgresClient, 'p', 'd', 'r', 'name', 'Ada')).toBe(true);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("payload->>'id'<>$3"), ['p', 'd', 'r', 'name', '"Ada"']);
  });
});
