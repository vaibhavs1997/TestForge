import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroundedQualityAnswers } from './GroundedQualityAnswers.js';
import { QualityEvaluationService, validateEvaluation } from './QualityEvaluationService.js';
import { decideReview, proposeReviews, ReleaseNarrativeService } from './QualityReviewService.js';

const evidence = [{ id: 'run:0', stepId: 'step', category: 'server' as const, statusCode: 503, failedValidations: 0 }];
const dataset = { id: 'd', projectId: 'p', name: 'fixture', createdAt: 1,
  cases: [{ id: 'case', evidence, expectedEvidenceIds: ['run:0'] }] };
const providers = () => ({
  getProvider: vi.fn(async (id: string) => ({ id, projectId: id === 'foreign' ? 'other' : 'p', enabled: true, provider: 'OpenAI' })),
  generate: vi.fn(async () => ({ content: JSON.stringify({ findings: [{ summary: 'Server error', confidence: 0.9, evidenceIds: ['run:0'] }] }),
    usage: { totalTokens: 2 }, cost: { totalCost: 0 } })),
});
afterEach(() => vi.unstubAllEnvs());
describe('quality intelligence completion', () => {
  it('grounds knowledge answers and rejects invented citations', async () => {
    vi.stubEnv('AI_ENABLED', 'true');
    vi.stubEnv('AI_EXTERNAL_GOVERNANCE_MODE', 'ALLOW');
    const provider = providers();
    const retrieval = { execute: vi.fn(async () => [{ chunkId: 'chunk1', content: 'Project rule', score: 1,
      citation: { sourceId: 'src', sourceType: 'document', chunkIndex: 0 }, metadata: {} }]) };
    const service = new GroundedQualityAnswers(retrieval as any, provider as any);
    expect((await service.answer('p', 'What rule?')).citations).toMatchObject([{ id: 'chunk1', sourceId: 'src' }]);
    provider.generate.mockResolvedValueOnce({ content: JSON.stringify({ answer: 'invented', citationIds: ['other'] }) } as any);
    await expect(service.answer('p', 'What rule?', 'provider')).rejects.toThrow(/cite/);
    await expect(service.answer('p', 'What rule?', 'foreign')).rejects.toThrow(/unavailable/);
  });
  it('validates fixtures and compares providers against the same evidence', async () => {
    vi.stubEnv('AI_ENABLED', 'true'); vi.stubEnv('AI_EXTERNAL_GOVERNANCE_MODE', 'ALLOW');
    expect(validateEvaluation(dataset).cases).toHaveLength(1);
    expect(() => validateEvaluation({ ...dataset, cases: [{ ...dataset.cases[0], expectedEvidenceIds: ['unknown'] }] })).toThrow();
    const provider = providers();
    const service = new QualityEvaluationService(provider as any);
    const result = await service.compare('p', dataset, ['one', 'two']);
    expect(result.results).toHaveLength(2);
    expect(result.results[0]).toMatchObject({ meanPrecision: 1, meanRecall: 1, errors: 0 });
    await expect(service.compare('p', dataset, ['foreign'])).rejects.toThrow(/unavailable/);
    expect(provider.generate).toHaveBeenCalledTimes(2);
  });
  it('creates reviewable evidence and prevents repeat decisions', async () => {
    const requirements = [{ id: 'r', approvalStatus: 'Approved' }];
    const runs = [{ id: 'run', status: 'Failed', createdAt: 1 }];
    const reviews = proposeReviews('p', requirements, [], runs);
    expect(reviews.map(r => r.kind)).toEqual(['coverage', 'failure']);
    const approved = decideReview(reviews[0], 'approved', 'reviewer', 'Reviewed');
    expect(approved).toMatchObject({ status: 'approved', reviewer: 'reviewer' });
    expect(() => decideReview(approved, 'rejected', 'reviewer', '')).toThrow();
    const narrative = await new ReleaseNarrativeService(providers() as any).create('p', requirements, [], runs);
    expect(narrative.counts).toMatchObject({ uncoveredRequirements: 1, failedRuns: 1 });
  });
});
