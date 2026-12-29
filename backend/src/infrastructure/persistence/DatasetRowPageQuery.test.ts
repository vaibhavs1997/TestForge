import { describe, expect, it, vi } from 'vitest';
import { queryDatasetRowPage } from './DatasetRowPageQuery.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

const options = { limit: 25, offset: 0, search: '', sortBy: 'createdAt', direction: 'asc' as const };
describe('PostgreSQL row pages', () => {
  it('scopes queries to project and dataset and binds pagination parameters', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ total: '42', items: [{ id: 'row' }] }] });
    const page = await queryDatasetRowPage({ query } as unknown as PostgresClient, 'project', 'dataset', options);
    expect(page).toEqual({ total: 42, items: [{ id: 'row' }] });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('project_id = $1 AND scope = $1'),
      ['project', 'dataset', 25, 0]);
    expect(query.mock.calls[0][0]).toContain("payload->>'datasetId' = $2");
  });
  it('preserves legacy search and custom sort until SQL parity is implemented', async () => {
    const query = vi.fn();
    const client = { query } as unknown as PostgresClient;
    expect(await queryDatasetRowPage(client, 'p', 'd', { ...options, search: 'abc' })).toBeNull();
    expect(await queryDatasetRowPage(client, 'p', 'd', { ...options, sortBy: 'value:name' })).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });
});
