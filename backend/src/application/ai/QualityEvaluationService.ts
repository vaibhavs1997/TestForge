import { randomUUID } from 'node:crypto';
import type { ManageAIProviders } from '../ai-provider/ManageAIProviders.js';
import { ValidationError } from '../../shared/errors.js';
import { assertQualityProvider } from './QualityProviderPolicy.js';
import { validateAnalysis, type FailureEvidence } from './AnalyzeExecutionFailures.js';
import { evaluateEvidenceCoverage } from './QualityEvaluation.js';

export interface EvaluationCase { id: string; evidence: FailureEvidence[]; expectedEvidenceIds: string[] }
export interface EvaluationDataset { id: string; projectId: string; name: string; cases: EvaluationCase[]; createdAt: number }
export function validateEvaluation(input: any): { name: string; cases: EvaluationCase[] } {
  const validId = (s: unknown): s is string => typeof s === 'string' && /^[a-zA-Z0-9_:.-]{1,120}$/.test(s);
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 120 ||
      !Array.isArray(input.cases) || !input.cases.length || input.cases.length > 10) throw new ValidationError('Provide a name and 1–10 evaluation cases.');
  const ids = new Set<string>();
  const cases = input.cases.map((c: any) => {
    if (!c || !validId(c.id) || ids.has(c.id) || !Array.isArray(c.evidence) || !c.evidence.length || c.evidence.length > 30 ||
        !Array.isArray(c.expectedEvidenceIds) || !c.expectedEvidenceIds.length) throw new ValidationError('Invalid evaluation case.');
    ids.add(c.id);
    const evidence: FailureEvidence[] = c.evidence.map((e: any) => {
      if (!e || !validId(e.id) || !validId(e.stepId) || !['assertion','authentication','server','client','transport','unknown'].includes(e.category) ||
          !(e.statusCode === null || (Number.isInteger(e.statusCode) && e.statusCode >= 100 && e.statusCode <= 599)) ||
          !Number.isInteger(e.failedValidations) || e.failedValidations < 0) throw new ValidationError('Invalid evidence.');
      return { id: e.id, stepId: e.stepId, category: e.category, statusCode: e.statusCode, failedValidations: e.failedValidations };
    });
    const known = new Set(evidence.map(e => e.id));
    if (known.size !== evidence.length || c.expectedEvidenceIds.some((id: unknown) => !validId(id) || !known.has(id))) throw new ValidationError('Expected IDs must reference case evidence.');
    return { id: c.id, evidence, expectedEvidenceIds: [...new Set(c.expectedEvidenceIds)] as string[] };
  });
  return { name: input.name.trim(), cases };
}
export class QualityEvaluationService {
  constructor(private readonly providers: Pick<ManageAIProviders, 'getProvider' | 'generate'>) {}
  async compare(projectId: string, dataset: EvaluationDataset, providerIds: string[]) {
    if (dataset.projectId !== projectId || !Array.isArray(providerIds) || providerIds.length < 1 || providerIds.length > 3 ||
        new Set(providerIds).size !== providerIds.length || providerIds.some(id => typeof id !== 'string' || !id.trim())) throw new ValidationError('Provide 1–3 distinct provider IDs.');
    const configurations = await Promise.all(providerIds.map(id => assertQualityProvider(this.providers, projectId, id)));
    const results = [];
    for (const providerId of providerIds) {
      const cases = [];
      for (const c of dataset.cases) {
        const start = Date.now();
        try {
          const result = await this.providers.generate(providerId, [
            { role: 'system', content: 'Analyze failure evidence. Return JSON findings with summary, confidence and evidenceIds. Use only supplied evidence IDs.' },
            { role: 'user', content: JSON.stringify(c.evidence) },
          ], { maxTokens: 1024, temperature: 0.2 });
          const findings = validateAnalysis(JSON.parse(result.content), c.evidence);
          const score = evaluateEvidenceCoverage(findings.flatMap((f: { evidenceIds: string[] }) => f.evidenceIds), c.expectedEvidenceIds);
          cases.push({ caseId: c.id, ...score, latencyMs: Date.now() - start, usage: result.usage, cost: result.cost, error: false });
        } catch { cases.push({ caseId: c.id, precision: 0, recall: 0, matched: 0, latencyMs: Date.now() - start, error: true }); }
      }
      results.push({ providerId, model: configurations.find(p => p.id === providerId)?.model, cases, meanPrecision: cases.reduce((n,c) => n + c.precision, 0) / cases.length,
        meanRecall: cases.reduce((n,c) => n + c.recall, 0) / cases.length,
        meanLatencyMs: cases.reduce((n,c) => n + c.latencyMs, 0) / cases.length,
        totalTokens: cases.reduce((n,c) => n + ('usage' in c ? c.usage.totalTokens : 0), 0),
        estimatedUsd: cases.reduce((n,c) => n + ('cost' in c ? c.cost.totalCost : 0), 0), errors: cases.filter(c => c.error).length });
    }
    return { id: randomUUID(), projectId, datasetId: dataset.id, createdAt: Date.now(), results };
  }
}
