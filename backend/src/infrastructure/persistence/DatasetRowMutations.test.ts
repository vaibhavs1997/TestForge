import { describe, expect, it, vi } from 'vitest';
import { reserveDatasetRow, updateDatasetRow, deleteDatasetRow } from './DatasetRowMutations.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

describe('dataset row mutations', () => {
  it('reserves within the selected project and dataset', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ payload: { id: 'row' } }] });
    expect(await reserveDatasetRow({ query } as unknown as PostgresClient, 'p', 'd', 'consumer')).toEqual({ id: 'row' });
    expect(query.mock.calls[0][0]).toContain('FOR UPDATE');
    expect(query.mock.calls[0][1].slice(0, 2)).toEqual(['p', 'd']);
  });
  it('handles missing updates and scoped row deletion', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const client = { query } as unknown as PostgresClient;
    expect(await updateDatasetRow(client, 'id', { updatedAt: 1 })).toBeNull();
    await deleteDatasetRow(client, 'id');
    expect(query).toHaveBeenCalledTimes(2);
  });
});
