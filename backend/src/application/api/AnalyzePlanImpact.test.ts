import { describe, expect, it } from 'vitest';
import { analyzePlanImpact } from './AnalyzePlanImpact.js';

describe('plan impact', () => {
  it('finds transitive prerequisite and response dependencies without looping on cycles', () => {
    const plans = [
      { id: 'a', testDesignId: 'da', operationId: 'oa' },
      { id: 'b', testDesignId: 'db', operationId: 'ob', prerequisiteDesignIds: ['da'] },
      { id: 'c', testDesignId: 'dc', operationId: 'oc', dependencies: [{ sourceOperationId: 'ob' }] },
      { id: 'd', testDesignId: 'dd', operationId: 'od', prerequisiteDesignIds: ['dc'] },
      { id: 'unrelated', operationId: 'other' },
    ];
    expect(analyzePlanImpact(plans, ['oa']).map(p => p.id)).toEqual(['a','b','c','d']);
    expect(analyzePlanImpact(plans, [])).toEqual([]);
  });
});
