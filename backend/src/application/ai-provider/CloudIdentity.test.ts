import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { secureHttpExecutor } from '../../infrastructure/http/SecureHttpExecutor.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { azureIdentityConfigured, azureIdentityHostAllowed, awsIdentityConfigured, signBedrock, azureAccessToken, resolveAwsCredentials } from './CloudIdentity.js';
afterEach(() => vi.unstubAllEnvs());
describe('deployment cloud identity', () => {
  it('requires project and Azure host allowlists', () => {
    vi.stubEnv('TESTFORGE_CLOUD_IDENTITY_PROJECT_IDS', 'p');
    vi.stubEnv('TESTFORGE_AZURE_IDENTITY', 'true');
    vi.stubEnv('AZURE_TENANT_ID', 'tenant'); vi.stubEnv('AZURE_CLIENT_ID', 'client'); vi.stubEnv('AZURE_CLIENT_SECRET', 'secret');
    vi.stubEnv('TESTFORGE_AZURE_IDENTITY_HOSTS', 'resource.openai.azure.com');
    expect(azureIdentityConfigured('p')).toBe(true);
    expect(azureIdentityConfigured('other')).toBe(false);
    expect(azureIdentityHostAllowed('https://resource.openai.azure.com')).toBe(true);
    expect(azureIdentityHostAllowed('https://other.openai.azure.com')).toBe(false);
  });
  it('signs regional Bedrock requests without exposing the secret', () => {
    vi.stubEnv('TESTFORGE_CLOUD_IDENTITY_PROJECT_IDS', 'p'); vi.stubEnv('TESTFORGE_AWS_IDENTITY', 'true');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKIDEXAMPLE'); vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'private-key');
    vi.stubEnv('AWS_SESSION_TOKEN', 'session');
    const url = 'https://bedrock-runtime.us-east-1.amazonaws.com/model/example/converse';
    const headers = signBedrock(url, '{}', 'us-east-1', 'p', new Date('2026-01-01T01:02:03Z'));
    expect(awsIdentityConfigured('other')).toBe(false);
    expect(headers['x-amz-date']).toBe('20260101T010203Z');
    expect(headers.Authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20260101\/us-east-1\/bedrock\/aws4_request/);
    expect(JSON.stringify(headers)).not.toContain('private-key');
    expect(() => signBedrock('https://evil.example', '{}', 'us-east-1', 'p')).toThrow();
  });
  it('exchanges federated workload tokens only at fixed identity endpoints', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'testforge-identity-'));
    const tokenFile = join(dir, 'token');
    await writeFile(tokenFile, 'workload-token');
    const call = vi.spyOn(secureHttpExecutor, 'execute')
      .mockResolvedValueOnce({ data: { access_token: 'azure-token' } } as any)
      .mockResolvedValueOnce({ data: '<Credentials><AccessKeyId>KEY</AccessKeyId><SecretAccessKey>SECRET</SecretAccessKey><SessionToken>SESSION</SessionToken><Expiration>2099-01-01T00:00:00Z</Expiration></Credentials>' } as any);
    try {
      vi.stubEnv('TESTFORGE_CLOUD_IDENTITY_PROJECT_IDS', 'federated');
      vi.stubEnv('TESTFORGE_AZURE_IDENTITY', 'true'); vi.stubEnv('AZURE_TENANT_ID', 'tenant');
      vi.stubEnv('AZURE_CLIENT_ID', 'client'); vi.stubEnv('AZURE_FEDERATED_TOKEN_FILE', tokenFile);
      vi.stubEnv('TESTFORGE_AWS_IDENTITY', 'true'); vi.stubEnv('AWS_ROLE_ARN', 'arn:aws:iam::123456789012:role/test');
      vi.stubEnv('AWS_WEB_IDENTITY_TOKEN_FILE', tokenFile);
      vi.stubEnv('AWS_ACCESS_KEY_ID', ''); vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
      expect(await azureAccessToken('federated')).toBe('azure-token');
      expect(await resolveAwsCredentials('federated', 'us-east-1')).toMatchObject({ accessKey: 'KEY', sessionToken: 'SESSION' });
      expect(call.mock.calls[0][0].url).toBe('https://login.microsoftonline.com/tenant/oauth2/v2.0/token');
      expect(call.mock.calls[1][0].url).toBe('https://sts.us-east-1.amazonaws.com/');
      await expect(resolveAwsCredentials('other', 'us-east-1')).rejects.toThrow();
    } finally { call.mockRestore(); await rm(dir, { recursive: true, force: true }); }
  });
});
