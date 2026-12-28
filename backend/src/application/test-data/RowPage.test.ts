import { describe, expect, it, vi } from 'vitest';
import { parseRowPage, pageRows } from './RowPage.js';
import { ListRows } from './ListRows.js';
import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';

const row = (id: string, value: string, createdAt: number): DatasetRowEntity =>
  ({ id, projectId: 'p', datasetId: 'd', values: { name: value }, createdAt, updatedAt: createdAt });

describe('row pages', () => {
  it('validates bounds and rejects malformed inputs', () => {
    expect(parseRowPage({ limit: '10', offset: '20', search: ' Ada ', sortBy: 'value:name', direction: 'desc' }))
      .toEqual({ limit: 10, offset: 20, search: 'ada', sortBy: 'value:name', direction: 'desc' });
    for (const query of [{ limit: '0' }, { limit: '101' }, { offset: '-1' }, { offset: '1.5' },
      { search: ['x'] }, { sortBy: '__proto__' }, { direction: 'sideways' }]) {
      expect(() => parseRowPage(query)).toThrow();
    }
  });
  it('filters, sorts deterministically and reports totals before slicing', () => {
    const rows = [row('b', 'Ada', 2), row('a', 'Ada', 1), row('c', 'Bob', 3)];
    const result = pageRows(rows, parseRowPage({ limit: '1', offset: '1', search: 'ada', sortBy: 'value:name' }));
    expect(result.total).toBe(2);
    expect(result.items.map(r => r.id)).toEqual(['b']);
    expect(pageRows(rows, parseRowPage({ direction: 'desc' })).items.map(r => r.id)).toEqual(['c', 'b', 'a']);
    expect(rows.map(r => r.id)).toEqual(['b', 'a', 'c']);
  });
  it('loads only rows from the authorized project and dataset', async () => {
    const listByProject = vi.fn(async () => [row('a', 'Ada', 1), { ...row('b', 'Bob', 2), datasetId: 'other' }]);
    const list = new ListRows({ listByProject } as any);
    expect((await list.execute('d', 'p')).map(r => r.id)).toEqual(['a']);
    expect(listByProject).toHaveBeenCalledWith('p');
  });
});
