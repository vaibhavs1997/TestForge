import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import jwt from 'jsonwebtoken';
import { Client } from 'pg';
import { readFile } from 'node:fs/promises';

const api = 'http://127.0.0.1:3100/api';
const secret = 'e2e-only-jwt-secret-not-for-production';
const token = (projects: string[] | '*') => jwt.sign({ sub: 'e2e-user', projects }, secret, { expiresIn: '5m' });
const headers = (projects: string[] | '*') => ({ Authorization: `Bearer ${token(projects)}` });
const unwrap = async (response: any) => {
  expect(response.ok(), `${response.status()} ${await response.text()}`).toBeTruthy();
  const body = await response.json(); return body.data;
};
const readJobs = async () => {
  if (process.env.TESTFORGE_E2E_POSTGRES === 'true') {
    const client = new Client({ connectionString: process.env.TESTFORGE_PROJECT_DATABASE_URL });
    await client.connect();
    try { return (await client.query('SELECT payload FROM testforge.durable_jobs')).rows.map(row => row.payload) as any[]; }
    finally { await client.end(); }
  }
  try {
    return JSON.parse(await readFile(join(process.env.TESTFORGE_E2E_DATA_ROOT!, 'data/runtime/jobs.json'), 'utf8')) as any[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return [];
  }
};

async function createExecutableFixture(request: any, options: { name: string; path: string; environment?: Record<string, unknown>; confirmMappings?: boolean }) {
  const project = await unwrap(await request.post(`${api}/projects`, { headers: headers('*'), data: { name: options.name, projectKey: `${options.name}-${Date.now()}` } }));
  const projectId = project.id;
  const contract = JSON.stringify({ openapi: '3.0.0', info: { title: options.name, version: '1' }, servers: [{ url: 'http://127.0.0.1:3102' }], paths: { [options.path]: { get: { operationId: `${options.name}-operation`, responses: { '200': { description: 'ok' } } } }, '/confirmed': { get: { operationId: `${options.name}-confirmed`, responses: { '200': { description: 'ok' } } } } } });
  await unwrap(await request.post(`${api}/projects/${projectId}/import`, { headers: { ...headers('*'), 'content-type': 'multipart/form-data; boundary=e2e' }, data: `--e2e\r\nContent-Disposition: form-data; name="file"; filename="fixture.json"\r\nContent-Type: application/json\r\n\r\n${contract}\r\n--e2e--\r\n` }));
  const environment = await unwrap(await request.post(`${api}/projects/${projectId}/environments`, { headers: headers('*'), data: { name: 'fixture', baseUrl: 'http://127.0.0.1:3102', variables: {}, ...options.environment } }));
  const requirement = await unwrap(await request.post(`${api}/projects/${projectId}/requirements`, { headers: headers('*'), data: { title: `${options.name} requirement`, description: 'AC: verify fixture', category: 'Functional', confidence: 1, source: 'manual', approvalStatus: 'APPROVED', acceptanceCriteria: ['verify fixture'] } }));
  await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/strategy`, { headers: headers('*') }));
  const designs = await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/designs`, { headers: headers('*') }));
  const services = await unwrap(await request.get(`${api}/projects/${projectId}/services`, { headers: headers('*') }));
  const operations = await unwrap(await request.get(`${api}/projects/${projectId}/services/${services[0].id}/apis`, { headers: headers('*') }));
  if (options.confirmMappings !== false) for (const design of designs) {
    // Switch through a second valid operation so the public update flow records
    // explicit user confirmation even when the matcher selected operation[0].
    await unwrap(await request.patch(`${api}/projects/${projectId}/test-designs/${design.id}`, { headers: headers('*'), data: { status: 'Ready', operationId: operations[1].id, rebuildPayload: true } }));
    await unwrap(await request.patch(`${api}/projects/${projectId}/test-designs/${design.id}`, { headers: headers('*'), data: { status: 'Ready', operationId: operations[0].id, rebuildPayload: true } }));
  }
  const plans = await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/execution-plans`, { headers: headers('*') }));
  for (const plan of plans) await unwrap(await request.patch(`${api}/projects/${projectId}/execution-plans/${plan.id}`, { headers: headers('*'), data: { status: 'Ready' } }));
  return { projectId, environment, requirement, designs, plans, operation: operations[0], operations };
}

async function createProfile(request: any, projectId: string, environmentId: string, retries = 0) {
  return unwrap(await request.post(`${api}/projects/${projectId}/execution-profiles`, { headers: headers('*'), data: { name: `profile-${Date.now()}`, description: '', defaultEnvironmentId: environmentId, failureMode: 'ContinueOnFailure', retryPolicy: { enabled: retries > 0, maxRetries: retries, retryDelay: 1 }, timeout: 10_000, parallelism: { enabled: false, maxConcurrent: 1 }, assertionMode: 'all', runtimeVariableReset: true, datasetSelectionStrategy: 'first', tags: [], enabled: true, isDefault: true } }));
}

test('production preview loads and routes its API requests through the built-artifact proxy', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
  const health = await page.request.get('/api/auth/config');
  expect(health.ok()).toBeTruthy();
  await expect(page.getByText('Qualyntra').first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('production-preview.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('golden API workflow uses authenticated public flows and retains safety decisions', async ({ request }) => {
  const suffix = `e2e-${Date.now()}`;
  const project = await unwrap(await request.post(`${api}/projects`, { headers: headers('*'), data: { name: `Golden ${suffix}`, projectKey: suffix, description: 'deterministic production-artifact fixture' } }));
  const projectId = project.id;
  const contract = JSON.stringify({ openapi: '3.0.0', info: { title: 'Fixture API', version: '1' }, servers: [{ url: 'http://127.0.0.1:3102' }], paths: { '/widgets': { get: { operationId: 'listWidgets', responses: { '200': { description: 'ok' } } } } } });
  await unwrap(await request.post(`${api}/projects/${projectId}/import`, { headers: { ...headers('*'), 'content-type': 'multipart/form-data; boundary=e2e' }, data: `--e2e\r\nContent-Disposition: form-data; name="file"; filename="fixture.json"\r\nContent-Type: application/json\r\n\r\n${contract}\r\n--e2e--\r\n` }));
  const environment = await unwrap(await request.post(`${api}/projects/${projectId}/environments`, { headers: headers('*'), data: { name: 'fixture', baseUrl: 'http://127.0.0.1:3102', variables: { apiToken: 'e2e-secret-value' } } }));
  expect(JSON.stringify(environment)).not.toContain('e2e-secret-value');
  const requirement = await unwrap(await request.post(`${api}/projects/${projectId}/requirements`, { headers: headers('*'), data: { title: 'List widgets', description: 'AC: list returns 200', category: 'Functional', confidence: 1, source: 'manual', approvalStatus: 'APPROVED', acceptanceCriteria: ['list returns 200'] } }));
  await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/strategy`, { headers: headers('*') }));
  const designs = await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/designs`, { headers: headers('*') }));
  expect(Array.isArray(designs)).toBeTruthy();
  const services = await unwrap(await request.get(`${api}/projects/${projectId}/services`, { headers: headers('*') }));
  const operations = await unwrap(await request.get(`${api}/projects/${projectId}/services/${services[0].id}/apis`, { headers: headers('*') }));
  for (const design of designs) {
    await unwrap(await request.patch(`${api}/projects/${projectId}/test-designs/${design.id}`, { headers: headers('*'), data: { status: 'Ready', operationId: operations[0].id, rebuildPayload: true } }));
  }
  const plans = await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/execution-plans`, { headers: headers('*') }));
  for (const plan of plans) {
    await unwrap(await request.patch(`${api}/projects/${projectId}/execution-plans/${plan.id}`, { headers: headers('*'), data: { status: 'Ready' } }));
  }
  const readyPlans = await unwrap(await request.get(`${api}/projects/${projectId}/requirements/${requirement.id}/execution-plans`, { headers: headers('*') }));
  expect(readyPlans.every((plan: any) => plan.status === 'Ready')).toBeTruthy();
  const suite = await unwrap(await request.post(`${api}/projects/${projectId}/suites`, { headers: headers('*'), data: { name: 'Golden suite', executionPlans: readyPlans.map((item: any, index: number) => ({ executionPlanId: item.id, order: index + 1 })), defaultEnvironmentId: environment.id, status: 'Active' } }));
  const run = await unwrap(await request.post(`${api}/projects/${projectId}/suites/${suite.id}/execute`, { headers: headers('*'), data: { failureMode: 'ContinueOnFailure' } }));
  const report = await unwrap(await request.post(`${api}/projects/${projectId}/reports/generate/${run.id}`, { headers: headers('*') }));
  expect(JSON.stringify(report)).not.toContain('e2e-secret-value');
});

test('authorization and execution safety remain enforced in production artifacts', async ({ request }) => {
  const project = await unwrap(await request.post(`${api}/projects`, { headers: headers('*'), data: { name: `Isolated ${Date.now()}`, projectKey: `i${Date.now()}` } }));
  const forbidden = await request.get(`${api}/projects/${project.id}/environments`, { headers: headers([]) });
  expect(forbidden.status()).toBe(403);
  const unsafe = await request.post(`${api}/projects/${project.id}/api-execution`, { headers: headers('*'), data: { requestUrl: 'http://169.254.169.254/latest/meta-data', method: 'GET' } });
  expect(unsafe.ok()).toBeTruthy();
  expect((await unsafe.json()).data.ok).toBe(false);
});

test('safe contract re-import preserves the operation and marks it review-required', async ({ request }) => {
  const suffix = `reimport-${Date.now()}`;
  const project = await unwrap(await request.post(`${api}/projects`, { headers: headers('*'), data: { name: suffix, projectKey: suffix } }));
  const projectId = project.id;
  const upload = async (contract: object) => unwrap(await request.post(`${api}/projects/${projectId}/import`, {
    headers: { ...headers('*'), 'content-type': 'multipart/form-data; boundary=e2e' },
    data: `--e2e\r\nContent-Disposition: form-data; name="file"; filename="contract.json"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(contract)}\r\n--e2e--\r\n`,
  }));
  const base = { openapi: '3.0.0', info: { title: 'Reimport fixture', version: '1' } };
  await upload({ ...base, paths: { '/orders': { get: { operationId: 'listOrders', responses: { '200': { description: 'ok' } } } } } });
  const services = await unwrap(await request.get(`${api}/projects/${projectId}/services`, { headers: headers('*') }));
  const [before] = await unwrap(await request.get(`${api}/projects/${projectId}/services/${services[0].id}/apis`, { headers: headers('*') }));
  const result = await upload({ ...base, paths: {} });
  expect(result.changes).toEqual(expect.arrayContaining([expect.objectContaining({ operationId: before.id, status: 'REMOVED', reviewRequired: true })]));
  const after = await unwrap(await request.get(`${api}/projects/${projectId}/services/${services[0].id}/apis`, { headers: headers('*') }));
  expect(after).toEqual(expect.arrayContaining([expect.objectContaining({ id: before.id, status: 'Review Required' })]));
});

test('low-confidence endpoint mapping is reported without returning a server error', async ({ request }) => {
  const fixture = await createExecutableFixture(request, { name: `mapping-${Date.now()}`, path: '/widgets', confirmMappings: false, environment: { tier: 'DEVELOPMENT', executionPolicy: { mappingConfidenceThreshold: 100 } } });
  const unresolved = await unwrap(await request.post(`${api}/projects/${fixture.projectId}/executions/${fixture.plans[0].id}/start`, { headers: headers('*'), data: {} }));
  expect(unresolved.stepResults[0].status).toBe('Blocked');
  expect(unresolved.stepResults[0].error).toContain('Endpoint mapping is unresolved');
  for (const design of fixture.designs) await unwrap(await request.patch(`${api}/projects/${fixture.projectId}/test-designs/${design.id}`, { headers: headers('*'), data: { status: 'Ready', operationId: fixture.operations[1].id, rebuildPayload: true } }));
  const regenerated = await unwrap(await request.post(`${api}/projects/${fixture.projectId}/requirements/${fixture.requirement.id}/execution-plans`, { headers: headers('*') }));
  const permitted = await request.post(`${api}/projects/${fixture.projectId}/executions/${regenerated[0].id}/start`, { headers: headers('*'), data: {} });
  expect(permitted.status()).toBe(201);
});

test('a 2xx retry still fails when its assertions fail', async ({ request }) => {
  const fixture = await createExecutableFixture(request, { name: `retry-${Date.now()}`, path: '/retry-assert', environment: { tier: 'DEVELOPMENT', executionPolicy: { outboundEgressPolicy: { allowLoopback: true, allowPrivateNetworks: true, allowedHosts: ['127.0.0.1'], allowedPorts: [3102] } } } });
  const profile = await createProfile(request, fixture.projectId, fixture.environment.id, 1);
  const run = await unwrap(await request.post(`${api}/projects/${fixture.projectId}/executions/${fixture.plans[0].id}/start`, { headers: headers('*'), data: { executionProfileId: profile.id } }));
  expect(run.stepResults[0].status).toBe('Failed');
  expect(run.stepResults[0].attempts).toHaveLength(2);
  expect(run.stepResults[0].attempts[1].statusCode).toBe(200);
});

test('scheduled execution applies the same default egress block and explicit fixture allowlist', async ({ request }) => {
  const scheduleRun = async (fixture: any) => {
    const profile = await createProfile(request, fixture.projectId, fixture.environment.id);
    const suite = await unwrap(await request.post(`${api}/projects/${fixture.projectId}/suites`, { headers: headers('*'), data: { name: `suite-${Date.now()}`, executionPlans: fixture.plans.slice(0, 1).map((plan: any, index: number) => ({ executionPlanId: plan.id, order: index + 1 })), defaultEnvironmentId: fixture.environment.id, status: 'Active' } }));
    const schedule = await unwrap(await request.post(`${api}/projects/${fixture.projectId}/schedules`, { headers: headers('*'), data: { name: `schedule-${Date.now()}`, description: '', suiteId: suite.id, executionProfileId: profile.id, environmentId: fixture.environment.id, cronExpression: '* * * * *', timezone: 'UTC', enabled: false } }));
    await unwrap(await request.post(`${api}/projects/${fixture.projectId}/schedules/${schedule.id}/run`, { headers: headers('*') }));
    return schedule;
  };
  const blocked = await createExecutableFixture(request, { name: `scheduled-block-${Date.now()}`, path: '/widgets' });
  const blockedSchedule = await scheduleRun(blocked);
  await expect.poll(async () => ((await readJobs()).find((job: any) => job.payload.scheduleId === blockedSchedule.id) || {}).status, { timeout: 8_000 }).toBe('FAILED');
  const blockedJob = (await readJobs()).find((job: any) => job.payload.scheduleId === blockedSchedule.id);
  const blockedRun = await unwrap(await request.get(`${api}/projects/${blocked.projectId}/executions/${blockedJob.payload.executionRunId}`, { headers: headers('*') }));
  expect(blockedRun.stepResults[0].error).toContain('network safety policy');
  const allowed = await createExecutableFixture(request, { name: `scheduled-allow-${Date.now()}`, path: '/widgets', environment: { tier: 'DEVELOPMENT', executionPolicy: { outboundEgressPolicy: { allowLoopback: true, allowPrivateNetworks: true, allowedHosts: ['127.0.0.1'], allowedPorts: [3102] } } } });
  const allowedSchedule = await scheduleRun(allowed);
  await expect.poll(async () => ((await readJobs()).find((job: any) => job.payload.scheduleId === allowedSchedule.id) || {}).status, { timeout: 8_000 }).toBe('SUCCEEDED');
});

test('scheduled durable execution cancels an active slow run without executing remaining steps', async ({ request }) => {
  const suffix = `cancel-${Date.now()}`;
  const project = await unwrap(await request.post(`${api}/projects`, { headers: headers('*'), data: { name: suffix, projectKey: suffix } }));
  const projectId = project.id;
  const contract = JSON.stringify({ openapi: '3.0.0', info: { title: 'Slow fixture', version: '1' }, servers: [{ url: 'http://127.0.0.1:3102' }], paths: { '/slow': { get: { operationId: 'slow', responses: { '200': { description: 'ok' } } } } } });
  await unwrap(await request.post(`${api}/projects/${projectId}/import`, { headers: { ...headers('*'), 'content-type': 'multipart/form-data; boundary=e2e' }, data: `--e2e\r\nContent-Disposition: form-data; name="file"; filename="slow.json"\r\nContent-Type: application/json\r\n\r\n${contract}\r\n--e2e--\r\n` }));
  const environment = await unwrap(await request.post(`${api}/projects/${projectId}/environments`, { headers: headers('*'), data: { name: 'slow', baseUrl: 'http://127.0.0.1:3102', variables: {}, tier: 'DEVELOPMENT', executionPolicy: { outboundEgressPolicy: { allowLoopback: true, allowPrivateNetworks: true, allowedHosts: ['127.0.0.1'], allowedPorts: [3102] } } } }));
  const requirement = await unwrap(await request.post(`${api}/projects/${projectId}/requirements`, { headers: headers('*'), data: { title: 'Slow cancellation', description: 'AC: cancellation', category: 'Functional', confidence: 1, source: 'manual', approvalStatus: 'APPROVED', acceptanceCriteria: ['cancel slow request'] } }));
  await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/strategy`, { headers: headers('*') }));
  const designs = await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/designs`, { headers: headers('*') }));
  const services = await unwrap(await request.get(`${api}/projects/${projectId}/services`, { headers: headers('*') }));
  const operations = await unwrap(await request.get(`${api}/projects/${projectId}/services/${services[0].id}/apis`, { headers: headers('*') }));
  for (const design of designs) await unwrap(await request.patch(`${api}/projects/${projectId}/test-designs/${design.id}`, { headers: headers('*'), data: { status: 'Ready', operationId: operations[0].id, rebuildPayload: true } }));
  const plans = await unwrap(await request.post(`${api}/projects/${projectId}/requirements/${requirement.id}/execution-plans`, { headers: headers('*') }));
  for (const plan of plans) await unwrap(await request.patch(`${api}/projects/${projectId}/execution-plans/${plan.id}`, { headers: headers('*'), data: { status: 'Ready' } }));
  const suite = await unwrap(await request.post(`${api}/projects/${projectId}/suites`, { headers: headers('*'), data: { name: 'Slow suite', executionPlans: plans.map((plan: any, index: number) => ({ executionPlanId: plan.id, order: index + 1 })), defaultEnvironmentId: environment.id, status: 'Active' } }));
  const profile = await unwrap(await request.post(`${api}/projects/${projectId}/execution-profiles`, { headers: headers('*'), data: { name: 'slow profile', description: '', defaultEnvironmentId: environment.id, failureMode: 'ContinueOnFailure', retryPolicy: { enabled: false, maxRetries: 0, retryDelay: 0 }, timeout: 10_000, parallelism: { enabled: false, maxConcurrent: 1 }, assertionMode: 'all', runtimeVariableReset: true, datasetSelectionStrategy: 'first', tags: [], enabled: true, isDefault: true } }));
  const schedule = await unwrap(await request.post(`${api}/projects/${projectId}/schedules`, { headers: headers('*'), data: { name: 'Slow schedule', description: '', suiteId: suite.id, executionProfileId: profile.id, environmentId: environment.id, cronExpression: '* * * * *', timezone: 'UTC', enabled: false } }));
  const initialFixtureState = await (await request.get('http://127.0.0.1:3102/__fixture/state')).json();
  await unwrap(await request.post(`${api}/projects/${projectId}/schedules/${schedule.id}/run`, { headers: headers('*') }));
  await expect.poll(async () => (await (await request.get('http://127.0.0.1:3102/__fixture/state')).json()).slowStarted, { timeout: 8_000 }).toBe(initialFixtureState.slowStarted + 1);
  const run = await expect.poll(async () => { const runs = await unwrap(await request.get(`${api}/projects/${projectId}/executions`, { headers: headers('*') })); return runs.find((item: any) => item.status === 'Running') || null; }, { timeout: 8_000 }).not.toBeNull();
  const activeRun = (await unwrap(await request.get(`${api}/projects/${projectId}/executions`, { headers: headers('*') }))).find((item: any) => item.status === 'Running');
  await unwrap(await request.post(`${api}/projects/${projectId}/executions/${activeRun.id}/cancel`, { headers: headers('*') }));
  await expect.poll(async () => (await unwrap(await request.get(`${api}/projects/${projectId}/executions/${activeRun.id}`, { headers: headers('*') }))).status).toBe('Cancelled');
  await new Promise(resolve => setTimeout(resolve, 2_200));
  const finalRun = await unwrap(await request.get(`${api}/projects/${projectId}/executions/${activeRun.id}`, { headers: headers('*') }));
  expect(finalRun.status).toBe('Cancelled');
  const state = await (await request.get('http://127.0.0.1:3102/__fixture/state')).json();
  // The in-flight response may finish at the fixture after its client has
  // been aborted. Exactly one completion proves no subsequent suite step was
  // dispatched, while the run must remain cancellation-dominant.
  expect(state.slowStarted).toBe(initialFixtureState.slowStarted + 1);
  expect(state.completedRequests).toBeLessThanOrEqual(initialFixtureState.completedRequests + 1);
  const jobs = await readJobs();
  expect(jobs).toEqual(expect.arrayContaining([expect.objectContaining({ projectId, status: 'CANCELLED', payload: expect.objectContaining({ executionRunId: activeRun.id }) })]));
  expect(finalRun.stepResults.length).toBeLessThan(plans.length);
});

test('project URLs cannot authorize foreign resource IDs or AI provider references', async ({ request }) => {
  const makeProject = async (name: string) => unwrap(await request.post(api + '/projects', { headers: headers('*'), data: {name, projectKey:name + Date.now()} }));
  const own = await makeProject('scope-own');
  const foreign = await makeProject('scope-foreign');
  const requirement = await unwrap(await request.post(api + '/projects/' + foreign.id + '/requirements', { headers:headers('*'), data:{title:'Foreign requirement',description:'Private',category:'Functional',confidence:1,source:'manual',acceptanceCriteria:['private']} }));
  const path = api + '/projects/' + own.id + '/requirements/' + requirement.id;
  expect((await request.get(path, {headers:headers([own.id])})).status()).toBe(404);
  expect((await request.get(path + '/strategy', {headers:headers([own.id])})).status()).toBe(404);
  expect((await request.patch(path, {headers:headers([own.id]),data:{title:'tampered'}})).status()).toBe(404);
  const provider = await unwrap(await request.post(api + '/projects/' + foreign.id + '/ai/providers', { headers:headers('*'), data:{name:'Fixture provider',provider:'Groq',model:'fixture',apiKey:'e2e-only-provider-key'} }));
  expect(provider.apiKey).not.toBe('e2e-only-provider-key');
  const generated = await request.post(api + '/projects/' + own.id + '/requirements/generate-ai', {headers:headers([own.id]),data:{providerId:provider.id,prompt:'must not run'}});
  expect(generated.status()).toBe(404);
  const unchanged = await unwrap(await request.get(api + '/projects/' + foreign.id + '/requirements/' + requirement.id, {headers:headers('*')}));
  expect(unchanged.title).toBe('Foreign requirement');
});

test('dataset changes survive a browser reload', async ({ page, request }) => {
  const project = await unwrap(await request.post(api + '/projects', {
    headers: headers('*'), data: { name: 'Browser datasets', projectKey: 'ui-' + Date.now() },
  }));
  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token('*'));
  await page.goto('/projects/' + project.id + '/testdata');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New Dataset').click({ timeout: 10000 });
  const field = page.getByPlaceholder('e.g., Customer Data, Product Catalog');
  await field.fill('Persistent customers');
  await button('Create').click();
  await expect(page.getByText('Persistent customers', { exact: true })).toBeVisible();
  await page.reload();
  await button('Edit').click();
  await field.fill('Edited customers');
  await button('Update').click();
  await button('Duplicate Edited customers').click();
  await expect(page.getByText('Edited customers Copy', { exact: true })).toBeVisible();
  await page.reload();
  await button('Delete Edited customers Copy').click();
  await button('Delete').click();
  await expect(page.getByText('Edited customers Copy', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Edited customers', { exact: true })).toBeVisible();
  await expect(page.getByText('Edited customers Copy', { exact: true })).toHaveCount(0);
  await button('View').click();
  await button('Data').click();
  await expect(button('Add columns in Structure')).toBeVisible();
  const base = api + '/projects/' + project.id + '/test-data/';
  const [dataset] = await unwrap(await request.get(base + 'datasets', { headers: headers('*') }));
  await unwrap(await request.post(base + 'columns', {
    headers: headers('*'), data: { datasetId: dataset.id, name: 'customer', displayName: 'Customer',
      dataType: 'string', nullable: true, unique: false, required: false },
  }));
  await page.reload();
  await button('View').click();
  await button('Data').click();
  await button('Add Row').first().click();
  const customer = button('Edit Customer row 1');
  await customer.click();
  const input = page.locator('td input[type=text]');
  await input.fill('Ada');
  await input.press('Enter');
  await expect(customer).toHaveText('Ada');
  await page.reload();
  await button('View').click();
  await button('Data').click();
  await expect(customer).toHaveText('Ada');
  const [saved] = await unwrap(await request.get(base + 'datasets', { headers: headers('*') }));
  expect(saved).toMatchObject({ rowCount: 1, columnCount: 1 });
  const other = await unwrap(await request.post(api + '/projects', {
    headers: headers('*'), data: { name: 'Other workspace', projectKey: 'other-' + Date.now() },
  }));
  expect(await unwrap(await request.get(api + '/projects/' + other.id + '/test-data/columns', {
    headers: headers([other.id]),
  }))).toEqual([]);
});

test('authenticated browser runs a suite and opens project reports', async ({ page, request }) => {
  const fixture = await createExecutableFixture(request, {
    name: 'browser-' + Date.now(), path: '/widgets',
    environment: { tier: 'DEVELOPMENT', executionPolicy: { outboundEgressPolicy: {
      allowLoopback: true, allowPrivateNetworks: true, allowedHosts: ['127.0.0.1'], allowedPorts: [3102],
    } } },
  });
  const path = '/projects/' + fixture.projectId;
  const suite = await unwrap(await request.post(api + path + '/suites', {
    headers: headers('*'), data: { name: 'Browser smoke suite', status: 'Active',
      defaultEnvironmentId: fixture.environment.id,
      executionPlans: fixture.plans.map((plan: any, i: number) => ({ executionPlanId: plan.id, order: i + 1 })),
    },
  }));
  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token([fixture.projectId]));
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(path + '/execution/suites');
  await expect(page.getByText(suite.name, { exact: true }).first()).toBeVisible();
  const execution = page.waitForResponse(response => response.url().endsWith('/suites/' + suite.id + '/execute'));
  await page.getByRole('button', { name: 'Run entire suite' }).click();
  const run = await unwrap(await execution);
  expect(run.stepResults.length).toBeGreaterThan(0);
  await expect(page).toHaveURL(/execution\/?$/);
  await page.goto(path + '/reports');
  const generate = page.getByRole('button', { name: 'Generate Report', exact: true });
  await generate.first().click();
  await page.getByText('Select a completed run…', { exact: true }).click();
  await page.getByRole('option', { name: new RegExp(run.id.slice(0, 8)) }).click();
  const reportResponse = page.waitForResponse(response => response.url().endsWith('/reports/generate/' + run.id));
  await generate.last().click();
  const report = await unwrap(await reportResponse);
  expect(report.executionRunId).toBe(run.id);
  await expect(page).toHaveURL(new RegExp('/reports/' + report.id + '$'));
  await page.goto(path + '/overview');
  const recent = page.getByRole('region', { name: 'Recent runs' });
  await expect(recent).toBeVisible();
  await expect(page.locator('details').filter({ hasText: 'Project setup' })).not.toHaveAttribute('open', '');
  await recent.getByRole('link', { name: /Open report/ }).first().click();
  await expect(page).toHaveURL(new RegExp('/reports/' + report.id + '$'));
  expect(errors).toEqual([]);
});

test('concurrent row edits and reservations preserve every record', async ({ request }) => {
  const auth = headers('*');
  const project = await unwrap(await request.post(api + '/projects', {
    headers: auth, data: { name: 'Parallel rows', projectKey: 'rows-' + Date.now() },
  }));
  const base = api + '/projects/' + project.id + '/test-data/';
  const dataset = await unwrap(await request.post(base + 'datasets', { headers: auth, data: { name: 'Pool' } }));
  const post = async (route: string, data: object) =>
    unwrap(await request.post(base + route, { headers: auth, data: { datasetId: dataset.id, ...data } }));
  const ids = Array.from({ length: 6 }, (_, i) => i);
  const rows = await Promise.all(ids.map(i => post('rows', { values: { customer: i } })));
  await Promise.all(rows.map(async row => unwrap(await request.patch(base + 'rows/' + row.id, {
    headers: auth, data: { values: { customer: row.values.customer + 10 } },
  }))));
  const reserved = await Promise.all(ids.map(i => post('rows/reserve', { consumerId: 'user-' + i })));
  expect(new Set(reserved.map(row => row.id)).size).toBe(ids.length);
  expect(reserved.map(row => row.values.customer).sort()).toEqual(ids.map(i => i + 10));
  expect((await request.post(base + 'rows/reserve', {
    headers: auth, data: { datasetId: dataset.id, consumerId: 'overflow' },
  })).status()).toBe(409);
});

test('browser creates a project and distinguishes simulated providers before saving', async ({ page }) => {
  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token('*'));
  await page.goto('/projects');
  await page.getByRole('button', { name: 'Create New Project' }).click();
  await page.getByPlaceholder('Enter project name').fill('Browser project ' + Date.now());
  const created = page.waitForResponse(response => response.url().endsWith('/api/projects') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const project = await unwrap(await created);
  await page.goto('/projects/' + project.id + '/ai-providers');
  await page.getByRole('button', { name: /Add provider/i }).click();
  for (const label of ['Claude (Live adapter)', 'OpenAI (Live adapter)', 'Ollama (Local adapter)', 'Azure OpenAI (Live adapter)', 'AWS Bedrock (Live adapter)', 'Custom (Unavailable)']) {
    await expect(page.getByRole('option', { name: label, exact: true })).toHaveCount(1);
  }
  await page.goto('/projects/' + project.id + '/testdata');
  for (const name of ['Data Sources', 'Generators', 'Datasets']) {
    const section = page.getByRole('navigation', { name: 'Test data sections' }).getByRole('button', { name });
    await section.click();
    await expect(section).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.getByRole('button', { name: 'New Dataset' })).toBeVisible();
});

test('automation saves and executes workflows, serves mocks and records evidence', async ({ request, page }) => {
  const fixture = await createExecutableFixture(request, {
    name: 'automation-' + Date.now(), path: '/widgets',
    environment: { tier: 'DEVELOPMENT', executionPolicy: { outboundEgressPolicy: {
      allowLoopback: true, allowPrivateNetworks: true, allowedHosts: ['127.0.0.1'], allowedPorts: [3102],
    } } },
  });
  const auth = headers([fixture.projectId]);
  const base = api + '/projects/' + fixture.projectId + '/automation';
  const workflow = await unwrap(await request.post(base + '/workflows', {
    headers: auth, data: { name: 'E2E workflow', nodes: [{ planId: fixture.plans[0].id, bindings: [] }] },
  }));
  const run = await unwrap(await request.post(base + '/workflows/' + workflow.id + '/execute', { headers: auth, data: {} }));
  expect(run.stepResults).toHaveLength(1);
  const history = await unwrap(await request.get(base + '/history', { headers: auth }));
  expect(history).toEqual(expect.arrayContaining([expect.objectContaining({ runId: run.id, integrityValid: true })]));
  const mock = await unwrap(await request.post(base + '/mocks', { headers: auth,
    data: { method: 'GET', path: '/widgets/:id', status: 200, body: { id: 7 } } }));
  const response = await request.get(base + '/mock/widgets/7', { headers: auth });
  expect(await response.json()).toEqual({ id: 7 });
  expect((await request.get(base + '/history', { headers: headers([]) })).status()).toBe(403);
  await unwrap(await request.delete(base + '/mocks/' + mock.id, { headers: auth }));
  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token([fixture.projectId]));
  await page.goto('/projects/' + fixture.projectId + '/execution/automation');
  await expect(page.getByRole('heading', { name: 'Workflow designer' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'E2E workflow' })).toBeVisible();
});

test('quality reviews and evaluations stay project scoped', async ({ request, page }) => {
  const project = await unwrap(await request.post(api + '/projects', { headers: headers('*'),
    data: { name: 'Quality fixture', projectKey: 'quality-' + Date.now() } }));
  const auth = headers([project.id]);
  const root = api + '/projects/' + project.id;
  const requirement = await unwrap(await request.post(root + '/requirements', { headers: auth, data: {
    title: 'Uncovered quality requirement', description: 'A test requirement', category: 'Functional',
    confidence: 1, source: 'manual', approvalStatus: 'Approved', acceptanceCriteria: ['Must be verified'],
  } }));
  const reviews = await unwrap(await request.post(root + '/quality/reviews/generate', { headers: auth, data: {} }));
  const review = reviews.find((r: any) => r.evidenceId === requirement.id);
  expect(review).toBeTruthy();
  const decision = await unwrap(await request.post(root + '/quality/reviews/' + review.id + '/decision', {
    headers: auth, data: { decision: 'approved' },
  }));
  expect(decision.status).toBe('approved');
  const dataset = await unwrap(await request.post(root + '/quality/evaluation-datasets', { headers: auth, data: {
    name: 'Evidence fixture', cases: [{ id: 'case1', evidence: [{ id: 'run:0', stepId: 'step1', category: 'server', statusCode: 503, failedValidations: 0 }], expectedEvidenceIds: ['run:0'] }],
  } }));
  const datasets = await unwrap(await request.get(root + '/quality/evaluation-datasets', { headers: auth }));
  expect(datasets[0].id).toBe(dataset.id);
  expect((await request.get(root + '/quality/reviews', { headers: headers([]) })).status()).toBe(403);
  const maintenance = await unwrap(await request.get(root + '/quality/maintenance-suggestions', { headers: auth }));
  expect(maintenance).toMatchObject({ total: 0, suggestions: [], historyWindow: 10 });
  expect((await request.get(root + '/quality/maintenance-suggestions', { headers: headers([]) })).status()).toBe(403);

  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token([project.id]));
  await page.goto('/projects/' + project.id + '/execution/quality');
  await expect(page.getByRole('heading', { name: 'Quality intelligence' })).toBeVisible();
  await page.getByRole('button', { name: 'Reviews' }).click();
  await expect(page.getByText(/coverage ·/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Maintenance' }).click();
  await expect(page.getByText('No suggestions found.')).toBeVisible();

});


test('row pages preserve legacy responses and scope search and sorting to a project', async ({ request, page }) => {
  const makeProject = async (name: string) => unwrap(await request.post(api + '/projects', {
    headers: headers('*'), data: { name, projectKey: name + '-' + Date.now() }
  }));
  const project = await makeProject('Paged');
  const other = await makeProject('OtherPaged');
  const base = api + '/projects/' + project.id + '/test-data';
  const dataset = await unwrap(await request.post(base + '/datasets', {
    headers: headers([project.id]), data: { name: 'Paged rows', description: '' }
  }));
  await unwrap(await request.post(base + '/columns', { headers: headers([project.id]), data: {
    datasetId: dataset.id, name: 'name', displayName: 'Name', dataType: 'string', nullable: true, unique: true, required: false
  } }));
  for (const name of ['Ada', 'Bob', 'Adam', 'Zoe']) {
    await unwrap(await request.post(base + '/rows', {
      headers: headers([project.id]), data: { datasetId: dataset.id, values: { name } }
    }));
  }
  const legacy = await unwrap(await request.get(base + '/rows?datasetId=' + dataset.id, { headers: headers([project.id]) }));
  expect(legacy).toHaveLength(4);
  const resultPage = await unwrap(await request.get(base + '/rows', { headers: headers([project.id]),
    params: { datasetId: dataset.id, limit: '1', offset: '1', search: 'ada', sortBy: 'value:name' } }));
  expect(resultPage.total).toBe(2);
  expect(resultPage.items[0].values.name).toBe('Adam');
  const denied = await request.get(api + '/projects/' + other.id + '/test-data/rows', {
    headers: headers([other.id]), params: { datasetId: dataset.id, limit: '1' }
  });
  expect([403, 404]).toContain(denied.status());
  const invalid = await request.get(base + '/rows', {
    headers: headers([project.id]), params: { datasetId: dataset.id, limit: '101' }
  });
  expect(invalid.status()).toBe(400);
  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token([project.id]));
  await page.goto('/projects/' + project.id + '/testdata');
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByPlaceholder('Search rows...').fill('ada');
  await page.getByLabel('Sort rows').selectOption('createdAt');
  await expect(page.locator('.app-modal-panel').getByRole('table').getByRole('row')).toHaveCount(3, { timeout: 10000 });
  const unique = await unwrap(await request.post(base + '/rows/check-unique', {
    headers: headers([project.id]), data: { datasetId: dataset.id, rowId: legacy[0].id, field: 'name', value: 'Bob' }
  }));
  expect(unique.duplicate).toBe(true);
});
test('AI workbench proposals require review and stay project scoped', async ({ request, page }) => {
  const project = await unwrap(await request.post(api + '/projects', { headers: headers('*'),
    data: { name: 'Phase 9 workbench', projectKey: 'phase9-' + Date.now() } }));
  const root = api + '/projects/' + project.id;
  const auth = headers([project.id]);
  const contract = JSON.stringify({ openapi: '3.0.0', info: { title: 'Workbench', version: '1' },
    paths: { '/widgets': { get: { operationId: 'listWidgets', responses: { '200': { description: 'ok' } } } } } });
  await unwrap(await request.post(root + '/import', { headers: { ...auth, 'content-type': 'multipart/form-data; boundary=e2e' },
    data: '--e2e\r\nContent-Disposition: form-data; name="file"; filename="fixture.json"\r\nContent-Type: application/json\r\n\r\n' + contract + '\r\n--e2e--\r\n' }));
  const services = await unwrap(await request.get(root + '/services', { headers: auth }));
  const operations = await unwrap(await request.get(root + '/services/' + services[0].id + '/apis', { headers: auth }));
  const environment = await unwrap(await request.post(root + '/environments', { headers: auth, data: { name: 'Test', baseUrl: 'https://example.com' } }));
  const dataset = await unwrap(await request.post(root + '/test-data/datasets', { headers: auth, data: { name: 'Widgets' } }));
  const requirement = await unwrap(await request.post(root + '/requirements', { headers: auth, data: {
    title: 'List widgets', approvalStatus: 'Approved', acceptanceCriteria: ['Returns HTTP 200'],
  } }));
  const refs = { requirementId: requirement.id, operationId: operations[0].id, environmentId: environment.id, datasetId: dataset.id };
  const draft = await unwrap(await request.post(root + '/quality/conversation-draft', { headers: auth,
    data: { ...refs, messages: [{ role: 'user', content: 'List widgets returns HTTP 200' }] } }));
  expect((await request.post(root + '/quality/test-proposals/' + draft.id + '/apply', { headers: auth })).status()).toBe(409);
  await unwrap(await request.post(root + '/quality/test-proposals/' + draft.id + '/decision', { headers: auth, data: { decision: 'approved' } }));
  const applied = await unwrap(await request.post(root + '/quality/test-proposals/' + draft.id + '/apply', { headers: auth }));
  expect(applied.status).toBe('applied');
  expect(applied.events.map((e: any) => e.action)).toEqual(['proposed','approved','applied']);
  expect((await request.get(root + '/quality/test-proposals', { headers: headers([]) })).status()).toBe(403);
  const repair = await unwrap(await request.post(root + '/quality/test-proposals', { headers: auth,
    data: { kind: 'repair', designId: applied.designId, assertions: [{ type: 'status', operator: 'equals', path: '', expected: 201 }] } }));
  expect(repair.status).toBe('pending');
  const ranking = await unwrap(await request.post(root + '/quality/risk-ranking', { headers: auth, data: { changedOperationIds: [operations[0].id] } }));
  expect(Array.isArray(ranking)).toBeTruthy();
  await page.addInitScript(jwtToken => sessionStorage.setItem('testforge_jwt', jwtToken), token([project.id]));
  await page.goto('/projects/' + project.id + '/execution/quality');
  await page.getByRole('button', { name: 'Workbench' }).click();
  await expect(page.getByRole('heading', { name: 'Proposal review and audit' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /List widgets returns HTTP 200/ }).first()).toBeVisible();
});

test('workspace navigation preserves project scope, keyboard access and mobile switching', async ({ page, request }) => {
  const create = (name: string) => request.post(api + '/projects', {
    headers: headers('*'), data: { name, projectKey: name + Date.now() },
  }).then(unwrap);
  const first = await create('NavFirst');
  const second = await create('NavSecond');
  await page.addInitScript(value => sessionStorage.setItem('testforge_jwt', value), token('*'));
  const base = '/projects/' + first.id;
  await page.goto(base + '/overview');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Tests', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(base + '/requirements$'));
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Quick search' });
  await dialog.getByRole('searchbox').fill('profiles');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(base + '/execution/profiles$'));
  await expect(page.getByRole('banner').getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Profiles');
  await nav.getByRole('link', { name: 'Resources' }).click();
  await nav.getByRole('link', { name: 'Knowledge' }).click();
  await expect(page).toHaveURL(new RegExp(base + '/knowledge$'));
  await page.getByRole('button', { name: 'Collapse navigation sidebar' }).click();
  await page.getByRole('button', { name: 'Project settings', exact: true }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'AI providers' }).click();
  await expect(page).toHaveURL(new RegExp(base + '/ai-providers$'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Reports' }).click();
  await expect(page).toHaveURL(new RegExp(base + '/reports$'));
  await page.getByRole('button', { name: 'Switch project' }).click();
  await page.getByRole('dialog').getByRole('link', { name: /NavSecond/ }).first().click();
  await expect(page).toHaveURL(new RegExp('/projects/' + second.id + '/overview$'));
  await page.getByRole('button', { name: 'User preferences' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'User preferences' })).toBeFocused();
});

test('project directory, first-run setup and archive recovery', async ({ page, request }) => {
  const name = 'Onboarding ' + Date.now();
  const project = await unwrap(await request.post(api + '/projects', { headers: headers('*'), data: { name } }));
  await page.addInitScript(value => sessionStorage.setItem('testforge_jwt', value), token([project.id]));
  const base = '/projects/' + project.id;
  await page.goto('/projects');
  const directory = page.getByRole('region', { name: 'Project directory' });
  await directory.getByRole('button', { name: 'Favorite ' + name }).click();
  await page.reload();
  await directory.getByRole('button', { name: /Favorites/ }).click();
  await directory.getByRole('button', { name: 'Grid view' }).click();
  await directory.getByRole('button', { name: 'Open project ' + name }).click();
  await expect(page).toHaveURL(new RegExp(base + '/overview$'));
  await expect(page.getByRole('button', { name: 'Open APIs' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download example contract' })).toHaveAttribute('download');
  await page.getByRole('link', { name: /Configure an environment/ }).click();
  await expect(page.getByRole('dialog', { name: 'Manage environments' })).toBeVisible();
  await page.goto('/projects');
  await directory.getByRole('searchbox').fill(name);
  await directory.getByRole('button', { name: 'More options' }).first().click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(directory.getByRole('button', { name: 'Open project ' + name })).toBeVisible();
  await directory.getByRole('button', { name: 'More options' }).first().click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await directory.getByRole('button', { name: /Archived/ }).click();
  await directory.getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('button', { name: 'Unarchive', exact: true }).click();
  await directory.getByRole('button', { name: /All/ }).first().click();
  await expect(directory.getByRole('button', { name: 'Open project ' + name })).toBeVisible();
});

test('API workspace filters collections and preserves requests through inspection and menus', async ({ page, request }) => {
  const project = await unwrap(await request.post(api + '/projects', {
    headers: headers('*'), data: { name: 'API workspace ' + Date.now() },
  }));
  await page.addInitScript(value => sessionStorage.setItem('testforge_jwt', value), token([project.id]));
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/projects/' + project.id + '/apis');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const explorer = page.getByRole('complementary', { name: 'API Explorer' });
  const editor = page.getByRole('group', { name: 'Request editor' });
  const inspector = page.getByRole('region', { name: 'Response inspector' });
  const url = page.getByRole('textbox', { name: 'Request URL' });
  const file = page.waitForEvent('filechooser');
  await button('Import API').click();
  await (await file).setFiles({
    name: 'inventory.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ openapi: '3.0.0', info: { title: 'Inventory', version: '1' },
      paths: { '/items': { get: { summary: 'List items', operationId: 'listItems', responses: { '200': { description: 'Inventory' } } } } } })),
  });
  await button('Import files').click();
  await expect(explorer.getByText(/^list ?items$/i)).toBeVisible();
  await button('API workspace actions').click();
  await page.getByRole('menuitem', { name: 'Collapse collections' }).click();
  await expect(explorer.getByText(/^list ?items$/i)).toBeHidden();
  await explorer.getByRole('searchbox').fill('/items');
  await explorer.getByText(/^list ?items$/i).click();
  await expect(url).toHaveValue(/items/);
  await button('Request details').click();
  await expect(page.getByRole('dialog', { name: 'Request details' })).toContainText(/list ?items/i);
  await page.keyboard.press('Escape');
  await button('API workspace actions').click();
  await page.getByRole('menuitem', { name: 'Delete APIs' }).click();
  await button('Keep APIs').click();
  await expect(explorer.getByText(/^list ?items$/i)).toBeVisible();
  await button('New Request').click();
  const target = new URL('/api-workspace-fixture', page.url()).href;
  await page.route(target, route => route.fulfill({ json: { result: 'inventory-ready' }, headers: { 'x-workspace': 'fixture' } }));
  await url.fill(target);
  await page.getByRole('combobox', { name: 'Request method' }).selectOption('POST');
  await editor.getByRole('button', { name: /body/i }).click();
  await page.getByRole('combobox', { name: 'Body type', exact: true }).selectOption('raw');
  await button('More request options').click();
  await page.getByRole('menuitem', { name: 'Scripts' }).click();
  await expect(page.getByText('Pre-request script', { exact: true })).toBeVisible();
  const useData = page.getByRole('checkbox', { name: 'Use Test Data for this request' });
  await useData.check();
  await button('Hide editor').click();
  await expect(useData).toBeVisible();
  await expect(useData).toBeChecked();
  await useData.uncheck();
  await button('Show editor').click();
  await expect(url).toHaveValue(target);
  await editor.getByRole('button', { name: /params/i }).click();
  const sent = page.waitForRequest(target);
  await button('Send').click();
  expect((await sent).method()).toBe('POST');
  await expect(inspector).toContainText('inventory-ready');
  await inspector.getByRole('button', { name: 'Headers' }).click();
  await expect(inspector).toContainText('x-workspace');
  await inspector.getByRole('button', { name: 'Body' }).click();
  await inspector.getByRole('combobox', { name: 'Response format' }).selectOption('preview');
  await expect(inspector).toContainText('inventory-ready');
  await button('Response actions').click();
  await page.getByRole('menuitem', { name: 'Clear response' }).click();
  await expect(inspector).toContainText('Send a request');
  await button('Save').click();
  await expect(explorer.getByText('Manual APIs', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Explorer').click();
  await expect(url).toHaveValue(target);
  await expect(button('Send')).toBeVisible();
  await button('More request options').click();
  await expect(page.getByRole('menuitem', { name: 'Tests' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Quick search' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('Requirements workspace keeps drafts, filters suites and isolates destructive actions', async ({ page, request }) => {
  const project = await unwrap(await request.post(api + '/projects', {
    headers: headers('*'), data: { name: 'Requirements review ' + Date.now() },
  }));
  const path = '/projects/' + project.id + '/requirements';
  for (const [title, approvalStatus] of [['Track orders', 'Suggested'], ['Verify stock', 'Approved']]) {
    await unwrap(await request.post(api + path, { headers: headers('*'), data: {
      title, approvalStatus, source: 'Jira', jiraIssueKey: 'QA-42', acceptanceCriteria: ['Display shipment status'],
    } }));
  }
  await page.addInitScript(value => sessionStorage.setItem('testforge_jwt', value), token([project.id]));
  await page.goto(path);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const nav = page.getByRole('navigation', { name: 'Requirements navigation' });
  await button('New requirement').click();
  const title = page.getByLabel('Requirement title', { exact: false });
  await title.fill('Retain draft');
  await button('Import from Jira').click();
  await expect(button('Open Jira import')).toBeVisible();
  await button('Paste acceptance criteria').click();
  await expect(title).toHaveValue('Retain draft');
  await button('Hide form').click();
  const search = page.getByRole('searchbox', { name: 'Search requirements' });
  await search.fill('shipment');
  await expect(button('Actions for Track orders')).toBeVisible();
  await expect(button('Pending review actions')).toHaveCount(0);
  await search.fill('missing');
  await button('Clear search').click();
  await button('Pending review actions').click();
  await page.getByRole('menuitem', { name: 'Delete all pending suites' }).click();
  await button('Cancel').click();
  await button('Show test cases').click();
  await button('Hide test cases').click();
  await nav.getByText('Approved').click();
  await search.fill('qa-42');
  await button('Actions for Verify stock').click();
  await page.getByRole('menuitem', { name: 'Archive requirement' }).click();
  await expect(button('Actions for Verify stock')).toHaveCount(0);
  await nav.getByText('Archived').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Actions for Verify stock').click();
  await expect(page.getByRole('menuitem', { name: 'Delete requirement' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(button('Actions for Verify stock')).toBeFocused();
  await expect(nav).toBeInViewport();
});

test('Strategy review reads saved scenarios and preserves design filters without generating data', async ({ page, request }) => {
  const auth = headers('*');
  const project = await unwrap(await request.post(api + '/projects', {
    headers: auth, data: { name: 'Strategy review ' + Date.now() },
  }));
  const path = '/projects/' + project.id + '/requirements';
  const requirement = await unwrap(await request.post(api + path, { headers: auth, data: {
    title: 'Customer lookup', approvalStatus: 'Approved', source: 'Manual',
    acceptanceCriteria: ['Return a customer for a valid ID', 'Reject an invalid customer ID'],
  } }));
  const root = api + path + '/' + requirement.id;
  const saved = async () => (await unwrap(await request.get(root + '/strategy', { headers: auth }))).strategy;
  expect(await saved()).toBeNull();
  const strategy = await unwrap(await request.post(root + '/strategy', { headers: auth }));
  expect((await saved()).id).toBe(strategy.id);
  const designs = await unwrap(await request.post(root + '/designs', { headers: auth }));
  expect(designs.length).toBeGreaterThan(0);
  await page.addInitScript(value => sessionStorage.setItem('testforge_jwt', value), token([project.id]));
  const mutations: string[] = [];
  page.on('request', req => {
    if (req.url().includes('/requirements/') && !['GET', 'OPTIONS'].includes(req.method())) mutations.push(req.url());
  });
  await page.goto(path + '/approved');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Show test cases').click();
  await page.getByLabel('Search designs').fill('no-such-design');
  await button('Test strategy').click();
  const review = page.getByRole('region', { name: 'Test strategy' });
  await expect(review.locator('summary').first()).toContainText(strategy.sections[0].items[0].title);
  await review.locator('summary').first().click();
  await expect(review.locator('details[open]')).toHaveCount(1);
  await review.getByLabel('Only show gaps').check();
  await button('Test design').click();
  await button('Clear filters').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^Details for / }).first().click();
  await expect(page.getByText('Request body', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Include in suite/ })).toHaveCount(designs.length);
  expect(mutations).toEqual([]);
});

test('Case library selects plans for a suite without adding or running them automatically', async ({ page, request }) => {
  const fixture = await createExecutableFixture(request, { name: 'CaseLibrary' + Date.now(), path: '/orders' });
  const path = '/projects/' + fixture.projectId;
  const cases = await unwrap(await request.get(api + path + '/test-cases', { headers: headers([fixture.projectId]) }));
  const ids = cases.flatMap((item: any) => item.plans.map((plan: any) => plan.id));
  expect(ids.length).toBeGreaterThan(0);
  expect(JSON.stringify(cases)).not.toMatch(/requestOverrides|requestTemplate|runtimeBindings/);
  const other = await unwrap(await request.post(api + '/projects', { headers: headers('*'), data: { name: 'Other ' + Date.now() } }));
  expect((await request.get(api + path + '/test-cases', { headers: headers([other.id]) })).ok()).toBe(false);
  expect(await unwrap(await request.get(api + '/projects/' + other.id + '/test-cases', { headers: headers('*') }))).toEqual([]);
  await page.addInitScript(value => sessionStorage.setItem('testforge_jwt', value), token([fixture.projectId]));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const action = (name: string) => page.getByRole('menuitem', { name, exact: true });
  await page.goto(path + '/requirements/cases');
  await page.getByLabel('Search test cases').fill('unknown case text');
  await button('Clear filters').click();
  await page.getByLabel('Search test cases').fill(ids[0]);
  await page.locator('details summary').first().click();
  await page.getByRole('link', { name: 'Choose suite' }).first().click();
  await button('Create suite').click();
  const dialog = page.getByRole('dialog', { name: 'Create test suite' });
  await dialog.getByLabel('Name').fill('Checkout smoke');
  await dialog.getByLabel('Tags').fill('checkout, orders');
  await dialog.getByRole('button', { name: 'Create suite' }).click();
  await expect(page.getByLabel('Execution plan', { exact: true })).toHaveValue(ids[0]);
  await expect(button('Run entire suite')).toBeDisabled();
  await button('Add plan').click();
  await expect(button('Plan 1 options')).toBeEnabled();
  if (ids.length > 1) {
    await button('Enter plan ID').click();
    await page.getByLabel('Execution plan ID').fill(ids[1]);
    await button('Add plan').click();
    await button('Plan 2 options').click();
    await action('Move up').click();
    await expect(page.locator('ol li').filter({ has: button('Plan 1 options') })).toContainText(ids[1]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Plan 1 options').click();
  await action('Remove from suite').click();
  await expect(button('Plan ' + Math.min(ids.length, 2) + ' options')).toHaveCount(0);
  await button('Suite options').click();
  await action('Duplicate suite').click();
  await expect(page.getByRole('heading', { name: 'Checkout smoke (Copy)' })).toBeVisible();
  await button('Suite options').click();
  await action('Delete suite').click();
  await button('Cancel').click();
  await button('Suite options').click();
  await action('Archive suite').click();
  await expect(page.getByText(/Archived · Sequential/)).toBeVisible();
  await page.getByLabel('Search suites').fill('orders');
  await page.getByLabel('Suite status').selectOption('Draft');
  await expect(page.getByRole('heading', { name: 'Checkout smoke', exact: true })).toBeVisible();
  if (ids.length === 1) {
    await page.getByLabel('Find a case').fill(ids[0]);
    await page.getByLabel('Execution plan', { exact: true }).selectOption(ids[0]);
    await button('Add plan').click();
    await expect(button('Plan 1 options')).toBeEnabled();
  }
  await page.getByLabel('Suite status').selectOption('All');
  await expect(page.getByRole('heading', { name: 'Checkout smoke', exact: true })).toBeVisible();
  await button('Suite options').click();
  await action('Activate suite').click();
  await button('Activate').click();
  await expect(button('Run entire suite')).toBeEnabled();
  await expect(button('Add plan')).toHaveCount(0);
  await expect(button('Plan 1 options')).toHaveCount(0);
});
