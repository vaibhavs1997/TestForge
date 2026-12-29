// Isolate the staging topology from local credentials, published ports and volumes.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

const project = 'forge-smoke-' + randomBytes(6).toString('hex');
const stack = JSON.parse(execFileSync('docker', ['compose', '-f', 'docker-compose.staging.yml',
  'config', '--no-env-resolution', '--format', 'json'], { encoding: 'utf8' }));
delete stack.name;
for (const resource of [...Object.values(stack.volumes), ...Object.values(stack.networks)]) delete resource.name;
const { backend, frontend } = stack.services;
for (const service of [backend, frontend]) {
  delete service.container_name;
  delete service.env_file;
  delete service.labels;
  service.restart = 'no';
}
frontend.ports = ['127.0.0.1::80'];
Object.assign(backend.environment, {
  TESTFORGE_JWT_SECRET: randomBytes(32).toString('hex'),
  TESTFORGE_SECRET_STORE_KEY: randomBytes(32).toString('base64'),
  TESTFORGE_API_KEY: randomBytes(32).toString('hex'),
  TESTFORGE_AUTH_ENABLED: 'true', CORS_ORIGIN: 'http://127.0.0.1',
});
function compose(...args) {
  return execFileSync('docker', ['compose', '-p', project, '-f', '-', ...args], {
    input: JSON.stringify(stack), stdio: ['pipe', 'pipe', 'inherit'], encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}

try {
  compose('up', '--build', '--wait', '--wait-timeout', '120');
  const origin = 'http://' + compose('port', 'frontend', '80').trim();
  async function check(path, status) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, status, path);
    return response;
  }
  assert.match(await (await check('/', 200)).text(), /id="root"/);
  assert.equal((await (await check('/api/auth/config', 200)).json()).success, true);
  await check('/api/projects', 401);
  const headers = { 'x-api-key': backend.environment.TESTFORGE_API_KEY, 'content-type': 'application/json' };
  const projects = origin + '/api/projects';
  const created = await fetch(projects, {
    method: 'POST', headers, body: JSON.stringify({ name: 'Persistence smoke', projectKey: project }),
  });
  assert.equal(created.ok, true, 'authenticated creation');
  const { data } = await created.json();
  compose('restart', 'backend');
  compose('up', '--no-build', '--wait', '--wait-timeout', '90');
  const recovered = await fetch(projects + '/' + data.id, { headers });
  assert.equal(recovered.ok, true, 'authenticated read after restart');
  assert.equal((await recovered.json()).data.name, 'Persistence smoke');
  console.log('Staging startup, API proxy, authentication and persistence across restart passed.');
} catch (error) {
  console.error(compose('logs', '--tail', '35'));
  throw new Error('Staging verification failed: ' + error.message);
} finally {
  compose('down', '--volumes', '--rmi', 'local');
}
