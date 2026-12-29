import { sensitiveDataRedactor } from '../../infrastructure/security/SensitiveDataRedactionService.js';
import { randomUUID } from 'node:crypto';
import type { AIProviderMessage, AIProviderGenerateResult, AIProviderGenerateOptions } from '../../domain/ai-provider/index.js';
import type { ManageAIProviders } from '../ai-provider/ManageAIProviders.js';
import { assertQualityProvider } from './QualityProviderPolicy.js';
import { ConflictError, ValidationError } from '../../shared/errors.js';

export interface RoutingPolicy {
  id: string; projectId: string; providerIds: string[]; monthlyTokenLimit: number; monthlyUsdLimit: number; maxOutputTokens: number;
}
export interface UsageRecord {
  id: string; projectId: string; providerId: string; task: string; at: number; month: string;
  state: 'reserved' | 'completed' | 'failed'; tokens: number; usd: number; latencyMs?: number;
}
export interface UsageStore {
  reserve(record: UsageRecord, policy: RoutingPolicy): Promise<void>;
  settle(record: UsageRecord): Promise<void>;
}
export function validateRouting(projectId: string, input: any): RoutingPolicy {
  const ids = input?.providerIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 3 || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== 'string' || !id.trim()) ||
      !Number.isSafeInteger(input.monthlyTokenLimit) || input.monthlyTokenLimit < 1 ||
      !Number.isFinite(input.monthlyUsdLimit) || input.monthlyUsdLimit <= 0 ||
      !Number.isSafeInteger(input.maxOutputTokens) || input.maxOutputTokens < 1 || input.maxOutputTokens > 8192) {
    throw new ValidationError('Invalid routing policy or budget.');
  }
  return { id: 'routing', projectId, providerIds: ids, monthlyTokenLimit: input.monthlyTokenLimit,
    monthlyUsdLimit: input.monthlyUsdLimit, maxOutputTokens: input.maxOutputTokens };
}
export function checkBudget(rows: UsageRecord[], record: UsageRecord, policy: RoutingPolicy) {
  const month = rows.filter(r => r.projectId === record.projectId && r.month === record.month);
  if (month.reduce((n,r) => n + r.tokens, record.tokens) > policy.monthlyTokenLimit ||
      month.reduce((n,r) => n + r.usd, record.usd) > policy.monthlyUsdLimit) throw new ConflictError('Monthly AI budget exceeded.');
}
export class GovernedQualityGeneration {
  constructor(private readonly providers: Pick<ManageAIProviders, 'getProvider' | 'generate' | 'estimate'>,
    private readonly usage: UsageStore) {}
  async generate(projectId: string, policy: RoutingPolicy, task: string, messages: AIProviderMessage[], options?: AIProviderGenerateOptions): Promise<AIProviderGenerateResult> {
    if (policy.projectId !== projectId) throw new ValidationError('Invalid routing project.');
    // Verify the entire fallback chain before sending any data to a provider.
    for (const id of policy.providerIds) await assertQualityProvider(this.providers, projectId, id);
    const safeMessages = process.env.AI_EXTERNAL_GOVERNANCE_MODE === 'REDACT' ? sensitiveDataRedactor.redact(messages) : messages;
    for (const id of policy.providerIds) {
      const estimate = await this.providers.estimate(id, safeMessages, Math.min(options?.maxTokens ?? policy.maxOutputTokens, policy.maxOutputTokens));
      if (!Number.isFinite(estimate.totalCost) || estimate.totalCost < 0 || !Number.isFinite(estimate.totalTokens)) {
        throw new ValidationError('Provider estimate unavailable.');
      }
      const now = Date.now();
      const row: UsageRecord = { id: randomUUID(), projectId, providerId: id, task, at: now,
        month: new Date(now).toISOString().slice(0, 7), state: 'reserved', tokens: estimate.totalTokens, usd: estimate.totalCost };
      await this.usage.reserve(row, policy);
      let result: AIProviderGenerateResult;
      try {
        result = await this.providers.generate(id, safeMessages, { ...options, maxTokens: Math.min(options?.maxTokens ?? policy.maxOutputTokens, policy.maxOutputTokens), temperature: options?.temperature ?? 0.2 });
      } catch {
        // Failed requests can still incur charges. Retain the reservation conservatively.
        await this.usage.settle({ ...row, state: 'failed', latencyMs: Date.now() - now });
        continue;
      }
      const tokens = Number.isFinite(result.usage.totalTokens) && result.usage.totalTokens >= 0 ? result.usage.totalTokens : row.tokens;
      const usd = Number.isFinite(result.cost.totalCost) && result.cost.totalCost >= 0 ? result.cost.totalCost : row.usd;
      await this.usage.settle({ ...row, state: 'completed', tokens, usd, latencyMs: Date.now() - now });
      return result;
    }
    throw new ConflictError('All configured AI providers failed.');
  }
}
