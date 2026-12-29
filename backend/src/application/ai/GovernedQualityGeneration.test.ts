import { describe, expect, it, vi } from 'vitest';
import { GovernedQualityGeneration, validateRouting, checkBudget, type UsageRecord } from './GovernedQualityGeneration.js';

const policy = validateRouting('p', { providerIds: ['a','b'], monthlyTokenLimit: 1000, monthlyUsdLimit: 2, maxOutputTokens: 100 });
describe('governed generation', () => {
  it('rejects invalid policies and counts reservations in the monthly budget', () => {
    expect(() => validateRouting('p', { ...policy, providerIds: ['a','a'] })).toThrow();
    const row: UsageRecord = { id: 'x', projectId: 'p', providerId: 'a', task: 'test', at: 1, month: '2026-01',
      state: 'reserved', tokens: 900, usd: 1.5 };
    expect(() => checkBudget([row], { ...row, tokens: 101 }, policy)).toThrow();
    expect(() => checkBudget([{ ...row, projectId: 'other' }], row, policy)).not.toThrow();
  });
  it('reserves before each attempt, falls back and settles usage', async () => {
    vi.stubEnv('AI_ENABLED', 'true');
    const result = { content: '{}', model: 'm', providerType: 'OpenAI' as const, finished: true,
      usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 }, cost: { inputCost: 0, outputCost: 0, totalCost: 0.1 } };
    const providers = { getProvider: vi.fn(async (id: string) => ({ id, projectId: 'p', enabled: true, provider: 'OpenAI' as const })),
      estimate: vi.fn(async () => ({ totalTokens: 100, totalCost: 0.2 })),
      generate: vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce(result) };
    const usage = { reserve: vi.fn(async () => {}), settle: vi.fn(async () => {}) };
    const service = new GovernedQualityGeneration(providers as any, usage);
    expect(await service.generate('p', policy, 'draft', [{ role: 'user', content: 'test' }])).toEqual(result);
    expect(usage.reserve).toHaveBeenCalledTimes(2);
    expect(usage.settle.mock.calls.map(call => (call as any)[0].state)).toEqual(['failed','completed']);
    vi.unstubAllEnvs();
  });
  it('blocks foreign providers before sending data', async () => {
    vi.stubEnv('AI_ENABLED', 'true');
    const providers = { getProvider: vi.fn(async () => ({ projectId: 'other', enabled: true })), estimate: vi.fn(), generate: vi.fn() };
    const service = new GovernedQualityGeneration(providers as any, { reserve: vi.fn(), settle: vi.fn() });
    await expect(service.generate('p', policy, 'draft', [])).rejects.toThrow();
    expect(providers.generate).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
