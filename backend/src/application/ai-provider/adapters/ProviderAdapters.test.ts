import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { OpenAIAdapter, AzureOpenAIAdapter, AWSBedrockAdapter } from './ProviderAdapters.js';
import { secureHttpExecutor } from '../../../infrastructure/http/SecureHttpExecutor.js';
import type { AIProviderConfig } from '../../../domain/ai-provider/index.js';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    isAxiosError: (error: unknown) => Boolean(error && typeof error === 'object' && 'response' in error),
  },
}));

const config: AIProviderConfig = {
  name: 'Test OpenAI',
  provider: 'OpenAI',
  model: 'gpt-4o',
  endpoint: 'https://api.openai.com/v1',
  apiKey: 'test-key',
  organization: 'org-test',
  temperature: 0.2,
  topP: 1,
  maxTokens: 128,
  timeout: 5000,
  enabled: true,
  default: true,
  projectId: 'project-1',
};

describe('OpenAIAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(secureHttpExecutor, 'execute').mockImplementation((request: any) =>
      String(request.method || 'GET').toUpperCase() === 'GET'
        ? axios.get(request.url, { headers: request.headers, timeout: request.timeout })
        : axios.post(request.url, request.data, { headers: request.headers, timeout: request.timeout }),
    );
  });

  it('requires an API key', () => {
    const errors = new OpenAIAdapter().validateConfiguration({ ...config, apiKey: undefined });
    expect(errors).toContain('API key is required for OpenAI.');
  });

  it('performs a real-model health check', async () => {
    vi.mocked(axios.get).mockResolvedValueOnce({ data: { id: 'gpt-4o' } });

    const result = await new OpenAIAdapter().health(config);

    expect(result.healthy).toBe(true);
    expect(axios.get).toHaveBeenCalledWith(
      'https://api.openai.com/v1/models/gpt-4o',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-key' }),
      }),
    );
  });

  it('generates content from the chat completion response', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        model: 'gpt-4o-2024-08-06',
        choices: [{ message: { content: '{"cases":[]}' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 12, completion_tokens: 8 },
      },
    });

    const result = await new OpenAIAdapter().generate(config, [
      { role: 'user', content: 'Generate API test cases.' },
    ]);

    expect(result.content).toBe('{"cases":[]}');
    expect(result.model).toBe('gpt-4o-2024-08-06');
    expect(result.usage).toEqual({ promptTokens: 12, completionTokens: 8, totalTokens: 20 });
    expect(axios.post).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({ model: 'gpt-4o', max_tokens: 128 }),
      expect.objectContaining({ timeout: 5000 }),
    );
  });
});

describe('cloud provider adapters', () => {
  it('uses the Azure deployment endpoint and key header', async () => {
    const call = vi.spyOn(secureHttpExecutor, 'execute').mockResolvedValue({ data: {
      choices: [{ message: { content: 'answer' }, finish_reason: 'stop' }], usage: { prompt_tokens: 2, completion_tokens: 1 },
    } } as any);
    const adapter = new AzureOpenAIAdapter();
    const azure = { ...config, provider: 'Azure OpenAI' as const, endpoint: 'https://resource.openai.azure.com', model: 'deployment' };
    expect((await adapter.generate(azure, [{ role: 'user', content: 'hello' }])).content).toBe('answer');
    expect(call).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://resource.openai.azure.com/openai/deployments/deployment/chat/completions?api-version=2024-10-21',
      headers: expect.objectContaining({ 'api-key': 'test-key' }) }));
    expect(adapter.validateConfiguration({ ...azure, endpoint: 'https://evil.example' }).length).toBeGreaterThan(0);
    call.mockRestore();
  });
  it('uses Bedrock Converse with a bearer key and rejects foreign endpoints', async () => {
    const call = vi.spyOn(secureHttpExecutor, 'execute').mockResolvedValue({ data: {
      output: { message: { content: [{ text: 'answer' }] } }, usage: { inputTokens: 3, outputTokens: 2 }, stopReason: 'end_turn',
    } } as any);
    const adapter = new AWSBedrockAdapter();
    const bedrock = { ...config, provider: 'AWS Bedrock' as const, endpoint: 'https://bedrock-runtime.us-east-1.amazonaws.com', model: 'model:1' };
    expect((await adapter.generate(bedrock, [{ role: 'user', content: 'hello' }])).usage.totalTokens).toBe(5);
    expect(call).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://bedrock-runtime.us-east-1.amazonaws.com/model/model%3A1/converse',
      headers: expect.objectContaining({ Authorization: 'Bearer test-key' }) }));
    expect(adapter.validateConfiguration({ ...bedrock, endpoint: 'https://bedrock-runtime.us-east-1.amazonaws.com.evil.example' }).length).toBeGreaterThan(0);
    call.mockRestore();
  });
});
