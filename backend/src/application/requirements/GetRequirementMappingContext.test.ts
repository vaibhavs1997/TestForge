import { describe, expect, it, vi } from 'vitest';
import { GetRequirementMappingContext } from './GetRequirementMappingContext.js';

describe('project mapping summaries', () => {
  it('loads project operations once and matches individual summaries', async () => {
    const requirements = [{ id: 'r1', projectId: 'p', title: 'Create user', acceptanceCriteria: [], relatedOperations: [] },
      { id: 'r2', projectId: 'p', title: 'Delete user', acceptanceCriteria: [], relatedOperations: [] }];
    const reqRepo = { findByProject: vi.fn(async () => requirements), findById: vi.fn(async (id: string) => requirements.find(r => r.id === id)) };
    const opRepo = { findByProject: vi.fn(async () => []) };
    const service = new GetRequirementMappingContext(reqRepo as any, opRepo as any);
    const summaries = await service.executeForProject('p');
    expect(opRepo.findByProject).toHaveBeenCalledTimes(1);
    expect(opRepo.findByProject).toHaveBeenCalledWith('p');
    const single = await service.execute('r1');
    expect(summaries[0]).toEqual({ requirementId: single.requirementId, lowConfidence: single.lowConfidence,
      mappingConfidencePercent: single.mappingConfidencePercent });
    expect(summaries).toHaveLength(2);
  });
});
