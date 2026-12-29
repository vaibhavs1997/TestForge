import { BaseAIProviderAdapter } from './adapters/BaseAIProviderAdapter.js';
import { describe, expect, it, vi } from 'vitest';
import { AIProviderRegistry } from './AIProviderRegistry.js';
import { AIProviderResolutionService } from './AIProviderResolutionService.js';
import { AIProviderEntity } from '../../domain/ai-provider/index.js';
import { secureHttpExecutor } from '../../infrastructure/http/SecureHttpExecutor.js';
const entity = (provider: any) => new AIProviderEntity('p', 'project', 'Provider', provider, 'model', null, 'secret-key', null, 0.2, 1, 10, 1000, true, false, 1, 1);
function simulatedRegistry() {
  const registry = new AIProviderRegistry();
  const adapter = registry.resolve('Azure OpenAI');
  Object.defineProperty(adapter, 'capability', { value: 'SIMULATED' });
  adapter.generate = BaseAIProviderAdapter.prototype.generate.bind(adapter);
  return registry;
}
describe('provider truthfulness', () => {
  it('classifies live, local, simulated, and unavailable adapters', () => { const r = new AIProviderRegistry(); expect(r.resolve('OpenAI').capability).toBe('LIVE'); expect(r.resolve('Ollama').capability).toBe('LOCAL'); expect(r.resolve('Claude').capability).toBe('LIVE'); expect(r.resolve('Azure OpenAI').capability).toBe('LIVE'); expect(r.resolve('AWS Bedrock').capability).toBe('LIVE'); expect(r.resolve('Custom').capability).toBe('UNAVAILABLE'); });
  it('blocks simulated providers outside development/test override', async () => { const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production'; delete process.env.ALLOW_SIMULATED_AI; await expect(new AIProviderResolutionService(simulatedRegistry()).generate(entity('Azure OpenAI'), [])).rejects.toThrow('simulated'); process.env.NODE_ENV = previous; });
  it('permits simulated providers only with explicit override', async () => { const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production'; process.env.ALLOW_SIMULATED_AI = 'true'; await expect(new AIProviderResolutionService(simulatedRegistry()).generate(entity('Azure OpenAI'), [])).resolves.toMatchObject({ providerType: 'Azure OpenAI' }); delete process.env.ALLOW_SIMULATED_AI; process.env.NODE_ENV = previous; });
  it('rejects simulated streams and relays real adapter output', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ALLOW_SIMULATED_AI', 'false');
    try {
      const registry = simulatedRegistry();
      const service = new AIProviderResolutionService(registry);
      await expect(service.stream(entity('Azure OpenAI'), []).next()).rejects.toThrow('simulated');
      await expect(service.stream(entity('Custom'), []).next()).rejects.toThrow('unavailable');
      vi.spyOn(registry.resolve('OpenAI'), 'generate').mockResolvedValue({ content: 'fixture response' } as any);
      const stream = service.stream(entity('OpenAI'), []);
      expect((await stream.next()).value).toMatchObject({ content: 'fixture response', done: false });
      expect((await stream.next()).value).toMatchObject({ done: true });
    } finally { vi.unstubAllEnvs(); }
  });
  it('sanitizes health errors', async () => { vi.spyOn(secureHttpExecutor, 'execute').mockRejectedValue(new Error('Incorrect API key provided: secret-key.')); const result = await new AIProviderResolutionService(new AIProviderRegistry()).health(entity('OpenAI')); expect(JSON.stringify(result)).not.toContain('secret-key'); });
});
