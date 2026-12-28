import { ForbiddenError } from '../../shared/errors.js';
import type { ManageAIProviders } from '../ai-provider/ManageAIProviders.js';

export async function assertQualityProvider(providers: Pick<ManageAIProviders, 'getProvider'>, projectId: string, providerId: string) {
  if (process.env.AI_ENABLED?.toLowerCase() !== 'true') throw new ForbiddenError('AI generation is disabled.');
  const provider = await providers.getProvider(providerId);
  if (provider.projectId !== projectId || !provider.enabled) throw new ForbiddenError('Provider unavailable for this project.');
  if (process.env.AI_EXTERNAL_GOVERNANCE_MODE === 'LOCAL_ONLY' && (provider.provider !== 'Ollama' ||
    (provider.endpoint && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(provider.endpoint)))) {
    throw new ForbiddenError('External AI providers are disabled.');
  }
  return provider;
}
