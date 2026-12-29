import { describe, expect, it, vi, afterEach } from 'vitest';
import { ClaudeAdapter, GeminiAdapter } from './ProviderAdapters.js';
import { secureHttpExecutor } from '../../../infrastructure/http/SecureHttpExecutor.js';
import type { AIProviderConfig } from '../../../domain/ai-provider/index.js';

const config: AIProviderConfig = { name:'test', provider:'Claude', model:'test-model', apiKey:'test-key', enabled:true, default:false, projectId:'p' };
afterEach(() => vi.restoreAllMocks());
describe('vendor adapters', () => {
  it('maps Claude messages and usage', async () => {
    const http = vi.spyOn(secureHttpExecutor, 'execute').mockResolvedValue({ data:{ content:[{type:'text',text:'ok'}], usage:{input_tokens:3,output_tokens:2} } } as any);
    const result = await new ClaudeAdapter().generate(config, [{role:'system',content:'system'},{role:'user',content:'hello'}]);
    expect(result.content).toBe('ok');
    expect(result.usage.totalTokens).toBe(5);
    expect(http).toHaveBeenCalledWith(expect.objectContaining({ url:'https://api.anthropic.com/v1/messages' }));
  });
  it('maps Gemini content and fails closed on missing responses', async () => {
    const http = vi.spyOn(secureHttpExecutor, 'execute').mockResolvedValueOnce({ data:{ candidates:[{content:{parts:[{text:'ok'}]}}] } } as any)
      .mockResolvedValueOnce({ data:{} } as any);
    const adapter = new GeminiAdapter();
    expect((await adapter.generate({ ...config, provider:'Gemini' }, [{role:'user',content:'hello'}])).content).toBe('ok');
    expect(http).toHaveBeenCalledWith(expect.objectContaining({ url:expect.stringContaining(':generateContent') }));
    await expect(adapter.generate({ ...config, provider:'Gemini' }, [])).rejects.toThrow('Gemini generation failed');
  });
});
