import { describe, expect, it, vi } from 'vitest';
import { TestDataResolutionService } from './TestDataResolutionService.js';

interface RepositoryOverrides {
  datasetRows?: Record<string, unknown>;
  datasets?: Record<string, unknown>;
  columns?: Record<string, unknown>;
  runtimeVariables?: Record<string, unknown>;
}

function createService(overrides: RepositoryOverrides = {}) {
  return new TestDataResolutionService(
    { findByProjectAndOperation: vi.fn() } as any,
    ({ list: vi.fn(), ...overrides.datasetRows } as any),
    ({ findById: vi.fn(), ...overrides.datasets } as any),
    ({ findByDataset: vi.fn(), ...overrides.columns } as any),
    ({ findByProject: vi.fn(), ...overrides.runtimeVariables } as any),
    {} as any,
  );
}

const context = {
  runtimeVariables: {},
  environmentVariables: {},
  sequentialPositions: new Map<string, number>(),
};

describe('TestDataResolutionService failure messages', () => {
  it.each([
    ['Generated Value', { datasetId: 'dataset-1', datasetColumn: 'email' }, { columns: { findByDataset: vi.fn().mockRejectedValue(new Error('column store unavailable')) } }, 'column store unavailable'],
    ['Dataset Row', { datasetId: 'dataset-1', datasetColumn: 'email' }, { datasets: { findById: vi.fn().mockRejectedValue(new Error('dataset store unavailable')) } }, 'dataset store unavailable'],
    ['Runtime Variable', { runtimeField: 'accountId' }, { runtimeVariables: { findByProject: vi.fn().mockRejectedValue(new Error('runtime variable store unavailable')) } }, 'runtime variable store unavailable'],
  ])('labels %s repository failures with mapping context', async (sourceType, fields, repositories, detail) => {
    const service = createService(repositories as RepositoryOverrides);
    const mapping = { fieldPath: 'targetField', sourceType, ...fields } as any;

    await expect(service.resolveMapping(mapping, context, 'project-1')).rejects.toThrow(
      `Unable to resolve ${sourceType} for field "targetField": ${detail}`,
    );
  });
});

it('resolves selected generators and project-owned dataset values for API requests', async () => {
  const rule = (path: string, valueStrategy: string, sourceReference: object) => ({
    input: { path, location: 'BODY', operationId: 'op' }, status: 'ACCEPTED', required: true,
    valueStrategy, sourceReference, changeScope: 'EACH_REQUEST',
  });
  const rules = [
    rule('contact', 'GENERATE', { generator: 'email' }),
    rule('enabled', 'GENERATE', { generator: 'boolean' }),
    rule('buyer', 'DATASET', { datasetId: 'customers', field: 'name' }),
  ];
  const service = new TestDataResolutionService(
    { findByProjectAndOperation: async () => [] } as any,
    { list: async () => [{ projectId: 'p', id: 'row', values: { name: 'Ada' } }] } as any,
    { findById: async () => ({ projectId: 'p' }) } as any,
    {} as any, {} as any, {} as any, { findByProject: async () => rules } as any,
  );
  const values = await service.resolveRequestFields('p', 's', 'op', context);
  expect(values.contact.value).toMatch(/@example[.]com$/);
  expect(typeof values.enabled.value).toBe('boolean');
  expect(values.buyer.value).toBe('Ada');
  const other = await service.resolveRequestFields('other', 's', 'op', context);
  expect(other.buyer.value).toBeUndefined();
});
