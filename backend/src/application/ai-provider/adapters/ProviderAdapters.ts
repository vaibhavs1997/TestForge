import { azureIdentityConfigured, azureIdentityHostAllowed, azureAccessToken, awsIdentityConfigured, resolveAwsCredentials, signBedrock } from '../CloudIdentity.js';
// ProviderAdapters - Concrete adapter implementations for each supported AI provider category.

import type { AIProviderType } from '../../../domain/ai-provider/index.js';
import { BaseAIProviderAdapter } from './BaseAIProviderAdapter.js';
import { OllamaAdapter } from './OllamaAdapter.js';
import axios from 'axios';
import { secureHttpExecutor } from '../../../infrastructure/http/SecureHttpExecutor.js';

export { OllamaAdapter };

export class OpenAIAdapter extends BaseAIProviderAdapter {
  readonly type: AIProviderType = 'OpenAI';
  readonly category: string = 'OpenAI';
  override readonly capability = 'LIVE' as const;
  protected readonly defaultModel: string = 'gpt-4o';
  protected readonly defaultEndpoint: string = 'https://api.openai.com/v1';
  protected readonly inputCostPer1K = 0.005;
  protected readonly outputCostPer1K = 0.015;

  override validateConfiguration(config: import('../../../domain/ai-provider/index.js').AIProviderConfig): string[] {
    const errors = super.validateConfiguration(config);
    if (!config.apiKey?.trim()) errors.push('API key is required for OpenAI.');
    if (config.endpoint && !/^https?:\/\//i.test(config.endpoint)) {
      errors.push('Endpoint must be a valid HTTP(S) URL (e.g. https://api.openai.com/v1).');
    }
    return errors;
  }

  override async health(config: import('../../../domain/ai-provider/index.js').AIProviderConfig): Promise<import('../../../domain/ai-provider/index.js').AIProviderHealthResult> {
    const errors = this.validateConfiguration(config);
    if (errors.length > 0) return { healthy: false, message: errors.join('; '), details: { errors } };

    const base = resolveOpenAIBase(config, this.defaultEndpoint);
    try {
      await secureHttpExecutor.execute({
        url: `${base}/models/${encodeURIComponent(config.model)}`,
        method: 'GET',
        headers: openAIHeaders(config),
        timeout: config.timeout ?? this.defaultTimeout,
      });
      return { healthy: true, message: `Connected to OpenAI model "${config.model}".`, details: { endpoint: base, model: config.model } };
    } catch (err: unknown) {
      return { healthy: false, message: `OpenAI health check failed: ${formatOpenAIError(err)}`, details: { endpoint: base, model: config.model } };
    }
  }

  override async generate(
    config: import('../../../domain/ai-provider/index.js').AIProviderConfig,
    messages: import('../../../domain/ai-provider/index.js').AIProviderMessage[],
    options?: import('../../../domain/ai-provider/index.js').AIProviderGenerateOptions,
  ): Promise<import('../../../domain/ai-provider/index.js').AIProviderGenerateResult> {
    const errors = this.validateConfiguration(config);
    if (errors.length > 0) throw new Error(errors.join('; '));

    const model = config.model || this.defaultModel;
    const maxTokens = options?.maxTokens ?? config.maxTokens ?? this.defaultMaxTokens;
    const base = resolveOpenAIBase(config, this.defaultEndpoint);

    try {
      const { data } = await secureHttpExecutor.execute<any>({
        url: `${base}/chat/completions`,
        method: 'POST',
        data: {
          model,
          messages,
          temperature: options?.temperature ?? config.temperature ?? 0.7,
          top_p: options?.topP ?? config.topP ?? 1,
          max_tokens: maxTokens,
          ...(options?.stop?.length ? { stop: options.stop } : {}),
        },
        headers: openAIHeaders(config), timeout: config.timeout ?? this.defaultTimeout,
      });

      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new Error('OpenAI returned no assistant content.');

      const promptTokens = Number(data?.usage?.prompt_tokens ?? Math.ceil(messages.map((m) => m.content).join('').length / 4));
      const completionTokens = Number(data?.usage?.completion_tokens ?? Math.ceil(content.length / 4));
      return {
        content,
        model: data?.model || model,
        providerType: this.type,
        usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
        cost: {
          inputCost: (promptTokens / 1000) * this.inputCostPer1K,
          outputCost: (completionTokens / 1000) * this.outputCostPer1K,
          totalCost: (promptTokens / 1000) * this.inputCostPer1K + (completionTokens / 1000) * this.outputCostPer1K,
        },
        finished: data?.choices?.[0]?.finish_reason !== 'length',
      };
    } catch (err: unknown) {
      throw new Error(`OpenAI request failed (model "${model}"): ${formatOpenAIError(err)}`);
    }
  }
}

/** Groq exposes an OpenAI-compatible chat completions API. */
export class GroqAdapter extends OpenAIAdapter {
  override readonly type: AIProviderType = 'Groq';
  override readonly category: string = 'Groq';
  override readonly capability = 'LIVE' as const;
  protected override readonly defaultModel: string = 'llama-3.3-70b-versatile';
  protected override readonly defaultEndpoint: string = 'https://api.groq.com/openai/v1';
}

function resolveOpenAIBase(config: import('../../../domain/ai-provider/index.js').AIProviderConfig, fallback: string): string {
  return (config.endpoint || fallback).trim().replace(/\/+$/, '');
}

function openAIHeaders(config: import('../../../domain/ai-provider/index.js').AIProviderConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${config.apiKey}`,
    ...(config.organization ? { 'OpenAI-Organization': config.organization } : {}),
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

function formatOpenAIError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.error?.message || err.response?.data?.message || err.message;
    return String(detail).slice(0, 500);
  }
  return err instanceof Error ? err.message : String(err);
}

type ProviderConfig = import('../../../domain/ai-provider/index.js').AIProviderConfig;
type ProviderMessage = import('../../../domain/ai-provider/index.js').AIProviderMessage;
type GenerateOptions = import('../../../domain/ai-provider/index.js').AIProviderGenerateOptions;

abstract class StructuredVendorAdapter extends BaseAIProviderAdapter {
  protected abstract endpoint: string;
  protected abstract headers(config: ProviderConfig): Record<string,string>;
  override readonly capability = 'LIVE' as const;
  override validateConfiguration(config: ProviderConfig) {
    return [...super.validateConfiguration(config), ...(!config.apiKey ? ['API key is required.'] : [])];
  }
  protected base(config: ProviderConfig) { return (config.endpoint || this.endpoint).replace(/\/+$/, ''); }
  protected result(config: ProviderConfig, content: string, input: number, output: number) {
    const inputCost = input / 1000 * this.inputCostPer1K, outputCost = output / 1000 * this.outputCostPer1K;
    return { content, model: config.model, providerType: this.type,
      usage: { promptTokens: input, completionTokens: output, totalTokens: input + output },
      cost: { inputCost, outputCost, totalCost: inputCost + outputCost }, finished: true };
  }
  override async health(config: ProviderConfig) {
    if (this.validateConfiguration(config).length) return { healthy: false, message: 'Invalid provider configuration.' };
    try {
      await secureHttpExecutor.execute({ url: this.base(config) + '/models/' + encodeURIComponent(config.model),
        method: 'GET', headers: this.headers(config), timeout: Math.min(config.timeout || 3000, 3000) });
      return { healthy: true, message: 'Provider model is reachable.' };
    } catch { return { healthy: false, message: 'Provider model is unreachable.' }; }
  }
  protected check(config: ProviderConfig) {
    const errors = this.validateConfiguration(config);
    if (errors.length) throw new Error(errors.join('; '));
  }
}
export class ClaudeAdapter extends StructuredVendorAdapter {
  readonly type: AIProviderType = 'Claude';
  readonly category = 'Claude';
  protected readonly defaultModel = 'claude-3-5-sonnet-20241022';
  protected readonly endpoint = 'https://api.anthropic.com/v1';
  protected readonly inputCostPer1K = 0.003;
  protected readonly outputCostPer1K = 0.015;
  protected headers(config: ProviderConfig) {
    return { 'x-api-key': config.apiKey || '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
  }
  override async generate(config: ProviderConfig, messages: ProviderMessage[], options?: GenerateOptions) {
    this.check(config);
    try {
      const { data } = await secureHttpExecutor.execute<any>({ url: this.base(config) + '/messages', method: 'POST',
        headers: this.headers(config), timeout: config.timeout,
        data: { model: config.model, max_tokens: options?.maxTokens ?? config.maxTokens ?? this.defaultMaxTokens,
          temperature: options?.temperature ?? config.temperature,
          system: messages.filter(m => m.role === 'system').map(m => m.content).join('\n'),
          messages: messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content })) } });
      const content = Array.isArray(data?.content) ? data.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('') : '';
      if (!content) throw new Error();
      return { ...this.result(config, content, Number(data.usage?.input_tokens || 0), Number(data.usage?.output_tokens || 0)),
        finished: data.stop_reason !== 'max_tokens' };
    } catch { throw new Error('Claude generation failed.'); }
  }
}
export class GeminiAdapter extends StructuredVendorAdapter {
  readonly type: AIProviderType = 'Gemini';
  readonly category = 'Gemini';
  protected readonly defaultModel = 'gemini-1.5-pro';
  protected readonly endpoint = 'https://generativelanguage.googleapis.com/v1beta';
  protected readonly inputCostPer1K = 0.00125;
  protected readonly outputCostPer1K = 0.005;
  protected headers(config: ProviderConfig) { return { 'x-goog-api-key': config.apiKey || '', 'content-type': 'application/json' }; }
  override async generate(config: ProviderConfig, messages: ProviderMessage[], options?: GenerateOptions) {
    this.check(config);
    try {
      const { data } = await secureHttpExecutor.execute<any>({ url: this.base(config) + '/models/' + encodeURIComponent(config.model) + ':generateContent',
        method: 'POST', headers: this.headers(config), timeout: config.timeout,
        data: { systemInstruction: { parts: [{ text: messages.filter(m => m.role === 'system').map(m => m.content).join('\n') }] },
          contents: messages.filter(m => m.role !== 'system').map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: options?.maxTokens ?? config.maxTokens, temperature: options?.temperature ?? config.temperature } } });
      const candidate = data?.candidates?.[0];
      const content = candidate?.content?.parts?.map((p: any) => p.text || '').join('');
      if (!content) throw new Error();
      return { ...this.result(config, content, Number(data.usageMetadata?.promptTokenCount || 0),
        Number(data.usageMetadata?.candidatesTokenCount || 0)), finished: candidate.finishReason !== 'MAX_TOKENS' };
    } catch { throw new Error('Gemini generation failed.'); }
  }
}

// OllamaAdapter is implemented in OllamaAdapter.ts (real local API calls).

function providerOrigin(endpoint: string | undefined, pattern: RegExp): string | null {
  try {
    const url = new URL(endpoint || '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      url.pathname === '/' && !url.search && !url.hash && pattern.test(url.hostname) ? url.origin : null;
  } catch { return null; }
}

export class AzureOpenAIAdapter extends StructuredVendorAdapter {
  readonly type: AIProviderType = 'Azure OpenAI';
  readonly category = 'Azure OpenAI';
  protected readonly defaultModel = 'gpt-4o';
  protected readonly endpoint = '';
  protected readonly inputCostPer1K = 0.005;
  protected readonly outputCostPer1K = 0.015;
  protected headers(config: ProviderConfig) { return { 'api-key': config.apiKey || '', 'content-type': 'application/json' }; }
  private async authHeaders(config: ProviderConfig) {
    return config.apiKey ? this.headers(config) : { Authorization: 'Bearer ' + await azureAccessToken(config.projectId), 'content-type': 'application/json' };
  }
  private origin(config: ProviderConfig) {
    return providerOrigin(config.endpoint, /^[a-z0-9-]+\.openai\.azure\.com$/);
  }
  override validateConfiguration(config: ProviderConfig) {
    return [...super.validateConfiguration(config).filter(e => e !== 'API key is required.' || !azureIdentityConfigured(config.projectId)), ...(!config.apiKey && !azureIdentityHostAllowed(this.origin(config) || '') ? ['Azure identity endpoint is not allowlisted.'] : []), ...(!this.origin(config) ? ['An Azure OpenAI resource HTTPS endpoint is required.'] : [])];
  }
  override async health(config: ProviderConfig) {
    if (this.validateConfiguration(config).length) return { healthy: false, message: 'Invalid Azure configuration.' };
    try {
      await secureHttpExecutor.execute({ url: this.origin(config) + '/openai/models?api-version=2024-10-21',
        method: 'GET', headers: await this.authHeaders(config), timeout: Math.min(config.timeout || 3000, 3000) });
      return { healthy: true, message: 'Azure OpenAI resource is reachable.' };
    } catch { return { healthy: false, message: 'Azure OpenAI resource is unreachable.' }; }
  }
  override async generate(config: ProviderConfig, messages: ProviderMessage[], options?: GenerateOptions) {
    this.check(config);
    try {
      const { data } = await secureHttpExecutor.execute<any>({
        url: this.origin(config) + '/openai/deployments/' + encodeURIComponent(config.model) + '/chat/completions?api-version=2024-10-21',
        method: 'POST', headers: await this.authHeaders(config), timeout: config.timeout,
        data: { messages, max_tokens: options?.maxTokens ?? config.maxTokens ?? this.defaultMaxTokens,
          temperature: options?.temperature ?? config.temperature, top_p: options?.topP ?? config.topP,
          ...(options?.stop?.length ? { stop: options.stop } : {}) },
      });
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content) throw new Error();
      return { ...this.result(config, content, Number(data.usage?.prompt_tokens || 0), Number(data.usage?.completion_tokens || 0)),
        finished: data.choices[0].finish_reason !== 'length' };
    } catch { throw new Error('Azure OpenAI generation failed.'); }
  }
}

export class AWSBedrockAdapter extends StructuredVendorAdapter {
  readonly type: AIProviderType = 'AWS Bedrock';
  readonly category = 'AWS Bedrock';
  protected readonly defaultModel = 'anthropic.claude-3-5-sonnet-20241022-v2:0';
  protected readonly endpoint = '';
  protected readonly inputCostPer1K = 0.003;
  protected readonly outputCostPer1K = 0.015;
  protected headers(config: ProviderConfig) { return { Authorization: 'Bearer ' + (config.apiKey || ''), 'content-type': 'application/json' }; }
  private origin(config: ProviderConfig) {
    return providerOrigin(config.endpoint, /^bedrock-runtime\.[a-z]{2}(?:-gov)?-[a-z]+-\d+\.amazonaws\.com$/);
  }
  override validateConfiguration(config: ProviderConfig) {
    return [...super.validateConfiguration(config).filter(e => e !== 'API key is required.' || !awsIdentityConfigured(config.projectId)), ...(!this.origin(config) ? ['A regional Bedrock runtime HTTPS endpoint is required.'] : [])];
  }
  // Bedrock API keys authenticate inference operations. A health probe performs
  // a one-token inference and may incur a small provider charge.
  override async health(config: ProviderConfig) {
    if (this.validateConfiguration(config).length) return { healthy: false, message: 'Invalid Bedrock configuration.' };
    try {
      await this.generate(config, [{ role: 'user', content: 'Reply OK.' }], { maxTokens: 1 });
      return { healthy: true, message: 'Bedrock inference succeeded.' };
    } catch { return { healthy: false, message: 'Bedrock inference failed.' }; }
  }
  override async generate(config: ProviderConfig, messages: ProviderMessage[], options?: GenerateOptions) {
    this.check(config);
    try {
      const url = this.origin(config) + '/model/' + encodeURIComponent(config.model) + '/converse';
      const body = JSON.stringify({ system: messages.filter(m => m.role === 'system').map(m => ({ text: m.content })),
        messages: messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: [{ text: m.content }] })),
        inferenceConfig: { maxTokens: options?.maxTokens ?? config.maxTokens ?? this.defaultMaxTokens,
          temperature: options?.temperature ?? config.temperature, topP: options?.topP ?? config.topP,
          ...(options?.stop?.length ? { stopSequences: options.stop } : {}) } });
      const region = new URL(url).hostname.split('.')[1];
      const headers = config.apiKey ? this.headers(config) : signBedrock(url, body, region, config.projectId, new Date(), await resolveAwsCredentials(config.projectId, region));
      const { data } = await secureHttpExecutor.execute<any>({
        url, method: 'POST', headers, timeout: config.timeout, data: body,
      });
      const content = data?.output?.message?.content?.map((p: { text?: string }) => p.text || '').join('');
      if (!content) throw new Error();
      return { ...this.result(config, content, Number(data.usage?.inputTokens || 0), Number(data.usage?.outputTokens || 0)),
        finished: data.stopReason !== 'max_tokens' };
    } catch { throw new Error('Bedrock generation failed.'); }
  }
}

export class CustomAdapter extends BaseAIProviderAdapter {
  readonly type: AIProviderType = 'Custom';
  readonly category = 'Custom';
  override readonly capability = 'UNAVAILABLE' as const;
  protected readonly defaultModel = 'custom-model';
  protected readonly inputCostPer1K = 0;
  protected readonly outputCostPer1K = 0;
}
