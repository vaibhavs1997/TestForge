import type { AIProviderEntity, AIProviderMessage, AIProviderGenerateOptions } from '../../domain/ai-provider/index.js';
import type { ManageAIProviders } from '../ai-provider/ManageAIProviders.js';
import type { WorkspaceStore } from '../../infrastructure/persistence/WorkspaceStore.js';
import { QualityRecordRepository } from '../../infrastructure/quality/QualityRecordRepository.js';
import { GovernedQualityGeneration, checkBudget, type RoutingPolicy, type UsageRecord } from './GovernedQualityGeneration.js';
import { ForbiddenError } from '../../shared/errors.js';

/** Shared accounting boundary for configured projects, including legacy generation calls. */
export class ProjectAiGovernance {
  private readonly records = new QualityRecordRepository();
  readonly generation: GovernedQualityGeneration;
  constructor(private readonly providers: ManageAIProviders, private readonly workspace: WorkspaceStore) {
    this.generation = new GovernedQualityGeneration({
      getProvider: id => providers.getProvider(id),
      estimate: (id, messages, max) => providers.estimate(id, messages, max),
      generate: async (id, messages, options) => providers.generateDirect(await providers.getProvider(id), messages, options),
    }, {
      reserve: (record, policy) => workspace.run(() => this.records.mutate<UsageRecord, void>(record.projectId, 'ai-usage', rows => {
        checkBudget(rows, record, policy);
        return { rows: [...rows, record], result: undefined };
      })),
      settle: record => workspace.run(() => this.records.mutate<UsageRecord, void>(record.projectId, 'ai-usage', rows => ({
        rows: rows.map(row => row.id === record.id ? record : row), result: undefined,
      }))),
    });
  }
  async policy(projectId: string) {
    return (await this.workspace.run(() => this.records.list<RoutingPolicy>(projectId, 'ai-routing'), false))[0];
  }
  async invoke(provider: AIProviderEntity, messages: AIProviderMessage[], options?: AIProviderGenerateOptions) {
    const policy = await this.policy(provider.projectId);
    if (!policy) return this.providers.generateDirect(provider, messages, options);
    if (!policy.providerIds.includes(provider.id)) throw new ForbiddenError('Provider is outside the project routing policy.');
    return this.generation.generate(provider.projectId, { ...policy, providerIds: [provider.id] }, 'provider-generation', messages, options);
  }
}
