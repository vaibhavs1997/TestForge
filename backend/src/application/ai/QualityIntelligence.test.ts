import { describe, expect, it, vi } from 'vitest';
import { AnalyzeExecutionFailures, collectFailureEvidence, validateAnalysis } from './AnalyzeExecutionFailures.js';
import { extractBusinessRules, selectRegressionPlans } from './QualityRecommendations.js';

describe('quality intelligence', () => {
  const run = { id:'run', stepResults:[{ stepId:'step', status:'Failed', response:{ status:503, body:'secret' }, validations:[] }] };
  it('uses structured evidence without copying response bodies', () => {
    const evidence = collectFailureEvidence(run);
    expect(evidence[0]).toMatchObject({ id:'run:0', category:'server', statusCode:503 });
    expect(JSON.stringify(evidence)).not.toContain('secret');
    expect(() => validateAnalysis({ findings:[{ summary:'invented', confidence:1, evidenceIds:['other'] }] }, evidence)).toThrow();
    expect(validateAnalysis({ findings:[{ summary:'retry', confidence:0.5, evidenceIds:['run:0'] }] }, evidence)).toHaveLength(1);
  });
  it('does not call a provider for deterministic analysis', async () => {
    const providers = { getProvider:vi.fn(), generate:vi.fn() };
    expect((await new AnalyzeExecutionFailures(providers as any).execute('p',run)).source).toBe('deterministic');
    expect(providers.generate).not.toHaveBeenCalled();
  });
  it('extracts reviewable rules and ranks only ready regression plans', () => {
    expect(extractBusinessRules([{ id:'r', acceptanceCriteria:[{ id:'c', text:'Amount must be positive' }] }])).toHaveLength(1);
    expect(selectRegressionPlans([{id:'p',operationId:'op',requirementId:'r',status:'Ready'}], ['op'], []))
      .toEqual([{id:'p',requirementId:'r',score:2}]);
  });
});
