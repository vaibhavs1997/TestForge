import { describe, expect, it, vi } from 'vitest';
import { SyntheticDataService, syntheticValue } from './SyntheticDataService.js';

describe('synthetic data', () => {
  it('is reproducible and respects bounds and choices', () => {
    expect(syntheticValue('email','seed','email',0)).toBe(syntheticValue('email','seed','email',0));
    expect(syntheticValue('email','seed','email',0)).toMatch(/@example\.com$/);
    expect(syntheticValue('integer','seed','age',0,{ min: 4, max: 4 })).toBe(4);
    expect(syntheticValue('text','seed','role',0,{ choices: ['reader'] })).toBe('reader');
    expect(() => syntheticValue('integer','seed','age',0,{ min: 9, max: 2 })).toThrow();
    expect(() => syntheticValue('unknown','seed','field',0)).toThrow();
  });
  it('checks dataset ownership, uniqueness and parent references', async () => {
    const datasets = { findById: vi.fn(async (id: string) => ({ id, projectId: id === 'foreign' ? 'other' : 'p' })) };
    const columns = { findByDataset: vi.fn(async () => [{ name: 'id', dataType: 'uuid', unique: true }]) };
    const rows = { list: vi.fn(async (id: string) => id === 'parent' ? [{ projectId: 'p', values: { id: 'parent-1' } }] : []) };
    const service = new SyntheticDataService(datasets as any, columns as any, rows as any);
    await expect(service.generate('p','foreign',1,'seed')).rejects.toThrow();
    await expect(service.generate('p','child',2,'seed',{ id: { reference: { datasetId: 'foreign', column: 'id' } } })).rejects.toThrow();
    await expect(service.generate('p','child',2,'seed',{ id: { reference: { datasetId: 'parent', column: 'id' } } })).rejects.toThrow(/Unique/);
    await expect(service.generate('p','child',1,'seed',{ id: { reference: { datasetId: 'parent', column: 'id' } } })).resolves.toMatchObject({ rows: [{ id: 'parent-1' }] });
  });
});
