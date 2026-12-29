import { readFile, stat } from 'node:fs/promises';
import { createHash, createHmac } from 'node:crypto';
import { secureHttpExecutor } from '../../infrastructure/http/SecureHttpExecutor.js';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const hmac = (key: Buffer | string, text: string) => createHmac('sha256', key).update(text).digest();
/** Deployment credentials are opt-in and never accepted from a project endpoint. */
function allowedProject(projectId?: string) {
  return !!projectId && (process.env.TESTFORGE_CLOUD_IDENTITY_PROJECT_IDS || '').split(',').map(s => s.trim()).includes(projectId);
}
export function azureIdentityConfigured(projectId?: string) {
  return allowedProject(projectId) && process.env.TESTFORGE_AZURE_IDENTITY === 'true' && !!process.env.AZURE_TENANT_ID &&
    !!process.env.AZURE_CLIENT_ID && !!(process.env.AZURE_CLIENT_SECRET || process.env.AZURE_FEDERATED_TOKEN_FILE);
}
export function azureIdentityHostAllowed(origin: string) {
  try {
    const host = new URL(origin).hostname;
    return (process.env.TESTFORGE_AZURE_IDENTITY_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).includes(host);
  } catch { return false; }
}
async function workloadToken(file: string) {
  const info = await stat(file);
  if (!info.isFile() || info.size > 65536) throw new Error('Workload identity unavailable.');
  const token = (await readFile(file, 'utf8')).trim();
  if (!token || token.length > 65536) throw new Error('Workload identity unavailable.');
  return token;
}
export async function azureAccessToken(projectId: string) {
  if (!azureIdentityConfigured(projectId) || !/^[a-zA-Z0-9.-]{1,128}$/.test(process.env.AZURE_TENANT_ID!)) throw new Error('Azure identity unavailable.');
  const form = new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.AZURE_CLIENT_ID!,
    scope: 'https://cognitiveservices.azure.com/.default' });
  if (process.env.AZURE_FEDERATED_TOKEN_FILE) {
    form.set('client_assertion_type', 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer');
    form.set('client_assertion', await workloadToken(process.env.AZURE_FEDERATED_TOKEN_FILE));
  } else form.set('client_secret', process.env.AZURE_CLIENT_SECRET!);
  const { data } = await secureHttpExecutor.execute<{ access_token?: string }>({
    url: 'https://login.microsoftonline.com/' + process.env.AZURE_TENANT_ID + '/oauth2/v2.0/token',
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: form.toString(), timeout: 10000,
  });
  if (!data.access_token) throw new Error('Azure identity unavailable.');
  return data.access_token;
}
export function awsIdentityConfigured(projectId?: string) {
  return allowedProject(projectId) && process.env.TESTFORGE_AWS_IDENTITY === 'true' && !!((process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) || (process.env.AWS_ROLE_ARN && process.env.AWS_WEB_IDENTITY_TOKEN_FILE));
}
type AwsCredentials = { accessKey: string; secretKey: string; sessionToken?: string };
const cached = new Map<string, { credentials: AwsCredentials; expires: number }>();
export async function resolveAwsCredentials(projectId: string, region: string): Promise<AwsCredentials> {
  if (!awsIdentityConfigured(projectId) || !/^[a-z]{2}(?:-gov)?-[a-z]+-\d+$/.test(region)) throw new Error('AWS identity unavailable.');
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) return {
    accessKey: process.env.AWS_ACCESS_KEY_ID, secretKey: process.env.AWS_SECRET_ACCESS_KEY, sessionToken: process.env.AWS_SESSION_TOKEN,
  };
  const role = process.env.AWS_ROLE_ARN!;
  if (!/^arn:aws(?:-us-gov)?:iam::\d{12}:role\/[\w+=,.@/-]+$/.test(role)) throw new Error('AWS role is invalid.');
  const key = projectId + ':' + region + ':' + role;
  const previous = cached.get(key);
  if (previous && previous.expires > Date.now() + 60000) return previous.credentials;
  const form = new URLSearchParams({ Action: 'AssumeRoleWithWebIdentity', Version: '2011-06-15',
    RoleArn: role, RoleSessionName: 'testforge', WebIdentityToken: await workloadToken(process.env.AWS_WEB_IDENTITY_TOKEN_FILE!) });
  const { data } = await secureHttpExecutor.execute<string>({
    url: 'https://sts.' + region + '.amazonaws.com/', method: 'POST', timeout: 10000,
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: form.toString(),
  });
  const tag = (name: string) => new RegExp('<' + name + '>([^<]+)</' + name + '>').exec(data)?.[1];
  const accessKey = tag('AccessKeyId'), secretKey = tag('SecretAccessKey'), sessionToken = tag('SessionToken');
  const expires = Date.parse(tag('Expiration') || '');
  if (!accessKey || !secretKey || !sessionToken || !Number.isFinite(expires) || expires <= Date.now()) throw new Error('AWS identity unavailable.');
  const credentials = { accessKey, secretKey, sessionToken };
  cached.set(key, { credentials, expires });
  return credentials;
}
/** Sign the exact JSON bytes sent to the regional Bedrock endpoint using SigV4. */
export function signBedrock(url: string, body: string, region: string, projectId: string, now = new Date(), credentials?: AwsCredentials): Record<string, string> {
  if (!awsIdentityConfigured(projectId) || !/^[a-z]{2}(?:-gov)?-[a-z]+-\d+$/.test(region)) throw new Error('AWS identity unavailable.');
  const target = new URL(url);
  if (target.hostname !== 'bedrock-runtime.' + region + '.amazonaws.com' || target.protocol !== 'https:' || target.search) throw new Error('Invalid Bedrock endpoint.');
  const identity = credentials ?? { accessKey: process.env.AWS_ACCESS_KEY_ID!, secretKey: process.env.AWS_SECRET_ACCESS_KEY!, sessionToken: process.env.AWS_SESSION_TOKEN };
  if (!identity.accessKey || !identity.secretKey) throw new Error('AWS credentials unavailable.');
  const date = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = date.slice(0, 8);
  const headers: Record<string, string> = { 'content-type': 'application/json', host: target.host, 'x-amz-date': date };
  if (identity.sessionToken) headers['x-amz-security-token'] = identity.sessionToken;
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map(k => k + ':' + headers[k].trim() + '\n').join('');
  const path = target.pathname.split('/').map(part => encodeURIComponent(part)).join('/');
  const canonical = ['POST', path, '', canonicalHeaders, names.join(';'), hash(body)].join('\n');
  const scope = day + '/' + region + '/bedrock/aws4_request';
  const signing = hmac(hmac(hmac(hmac('AWS4' + identity.secretKey, day), region), 'bedrock'), 'aws4_request');
  const signature = createHmac('sha256', signing).update(['AWS4-HMAC-SHA256', date, scope, hash(canonical)].join('\n')).digest('hex');
  return { ...headers, Authorization: 'AWS4-HMAC-SHA256 Credential=' + identity.accessKey + '/' + scope +
    ', SignedHeaders=' + names.join(';') + ', Signature=' + signature };
}
