import { randomUUID } from 'node:crypto';
import { ValidationError } from '../../shared/errors.js';
import { sensitiveDataRedactor } from '../../infrastructure/security/SensitiveDataRedactionService.js';
import type { ManageAIProviders } from '../ai-provider/ManageAIProviders.js';
import { assertQualityProvider } from './QualityProviderPolicy.js';

export interface QualityReview {
  id: string; projectId: string; key: string; kind: 'coverage' | 'failure'; evidenceId: string;
  status: 'pending' | 'approved' | 'rejected'; createdAt: number; reviewedAt?: number; reviewer?: string; comment?: string;
}
type Requirement = { id: string; approvalStatus: string };
type Plan = { requirementId: string; status: string };
type Run = { id: string; status: string; createdAt: number };
export function proposeReviews(projectId: string, requirements: Requirement[], plans: Plan[], runs: Run[]): QualityReview[] {
  const covered = new Set(plans.filter(p => p.status === 'Ready').map(p => p.requirementId));
  const make = (kind: QualityReview['kind'], evidenceId: string): QualityReview => ({
    id: randomUUID(), projectId, key: kind + ':' + evidenceId, kind, evidenceId, status: 'pending', createdAt: Date.now(),
  });
  return [
    ...requirements.filter(r => r.approvalStatus === 'Approved' && !covered.has(r.id)).map(r => make('coverage', r.id)),
    ...runs.filter(r => r.status === 'Failed').map(r => make('failure', r.id)),
  ];
}
export function decideReview(review: QualityReview, decision: unknown, reviewer: string, comment: unknown): QualityReview {
  if (review.status !== 'pending') throw new ValidationError('This review already has a decision.');
  if (decision !== 'approved' && decision !== 'rejected') throw new ValidationError('Choose approved or rejected.');
  if (comment !== undefined && (typeof comment !== 'string' || comment.length > 1000)) throw new ValidationError('Comment is too long.');
  return { ...review, status: decision, reviewer, reviewedAt: Date.now(),
    ...(typeof comment === 'string' ? { comment: sensitiveDataRedactor.redact(comment) } : {}) };
}
export class ReleaseNarrativeService {
  constructor(private readonly providers: Pick<ManageAIProviders, 'getProvider' | 'generate'>) {}
  async create(projectId: string, requirements: Requirement[], plans: Plan[], runs: Run[], providerId?: string) {
    const reviews = proposeReviews(projectId, requirements, plans, runs);
    const evidence = reviews.map(r => ({ id: r.key, kind: r.kind, referenceId: r.evidenceId }));
    const counts = { approvedRequirements: requirements.filter(r => r.approvalStatus === 'Approved').length,
      readyPlans: plans.filter(p => p.status === 'Ready').length,
      completedRuns: runs.filter(r => r.status === 'Completed').length, failedRuns: runs.filter(r => r.status === 'Failed').length,
      uncoveredRequirements: evidence.filter(e => e.kind === 'coverage').length };
    const summary = 'Release quality summary: ' + counts.readyPlans + ' ready plans, ' + counts.uncoveredRequirements +
      ' uncovered approved requirements, and ' + counts.failedRuns + ' failed runs.';
    if (!providerId) return { summary, counts, evidence, source: 'deterministic' };
    await assertQualityProvider(this.providers, projectId, providerId);
    const result = await this.providers.generate(providerId, [
      { role: 'system', content: 'Write a concise release quality narrative using only supplied facts. Return JSON with summary and evidenceIds citing supplied evidence. Do not make release approval decisions.' },
      { role: 'user', content: JSON.stringify({ counts, evidence: evidence.slice(0, 100) }) },
    ], { maxTokens: 1024, temperature: 0.1 });
    let value: any;
    try { value = JSON.parse(result.content); } catch { throw new ValidationError('AI returned invalid JSON.'); }
    const allowed = new Set(evidence.slice(0, 100).map(e => e.id));
    if (typeof value.summary !== 'string' || value.summary.length > 8000 || !Array.isArray(value.evidenceIds) ||
        value.evidenceIds.some((id: unknown) => typeof id !== 'string' || !allowed.has(id)) ||
        (allowed.size > 0 && !value.evidenceIds.length)) throw new ValidationError('Narrative must cite observed evidence.');
    return { summary: sensitiveDataRedactor.redact(value.summary), counts, evidence, evidenceIds: value.evidenceIds, source: 'ai' };
  }
}
