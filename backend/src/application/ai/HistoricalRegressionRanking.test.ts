import { describe, expect, it } from 'vitest';
import { rankRegression } from './HistoricalRegressionRanking.js';
import type { ExecutionPlanEntity } from '../../domain/requirements/ExecutionPlanEntity.js';
import type { ExecutionRunEntity } from '../../domain/execution/ExecutionRunEntity.js';
describe('historical regression ranking', () => {
  it('ranks changed and failing plans using only the current project', () => {
    const plans = [
      { id: 'a', projectId: 'p', operationId: 'o', status: 'Ready' },
      { id: 'b', projectId: 'p', operationId: 'other', status: 'Ready' },
      { id: 'x', projectId: 'foreign', operationId: 'o', status: 'Ready' },
    ] as ExecutionPlanEntity[];
    const runs = [
      { id: 'r', projectId: 'p', status: 'Failed', createdAt: 2, stepResults: [{ stepId: 'a', status: 'Failed' }] },
      { id: 'foreign', projectId: 'foreign', status: 'Failed', createdAt: 3, stepResults: [{ stepId: 'b', status: 'Failed' }] },
    ] as ExecutionRunEntity[];
    const ranked = rankRegression('p', plans, runs, ['o']);
    expect(ranked.map(r => r.planId)).toEqual(['a','b']);
    expect(ranked[0]).toMatchObject({ failures: 1, samples: 1, runIds: ['r'] });
    expect(ranked[1].samples).toBe(0);
  });
});
