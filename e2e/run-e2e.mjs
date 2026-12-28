import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '..');
const dataRoot = mkdtempSync(join(tmpdir(), 'testforge-e2e-'));
const environment = { ...process.env, TESTFORGE_E2E_MANAGED: 'true', TESTFORGE_E2E_DATA_ROOT: dataRoot };
const servers = [];
const args = process.argv.slice(2);
const postgres = args[0] === '--postgres';
if (postgres) args.shift();
const split = args[0] === '--split';
if (split) { args.shift(); if (!postgres) throw new Error('Split mode requires --postgres'); }
let containerId;
async function database() {
  const password = randomBytes(32).toString('hex');
  const docker = (...params) => execFileSync('docker', params, { encoding: 'utf8', windowsHide: true,
    env: { ...process.env, POSTGRES_PASSWORD: password }, stdio: ['ignore','pipe','pipe'] }).trim();
  containerId = docker('run', '--rm', '-d', '-e', 'POSTGRES_PASSWORD', '-p', '127.0.0.1::5432',
    '--tmpfs', '/var/lib/postgresql/data', 'postgres:16-alpine');
  const port = docker('port', containerId, '5432/tcp').split(':').pop();
  for (let i = 0; i < 80; i++) {
    try {
      docker('exec', containerId, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres');
      return { NODE_ENV: 'development', TESTFORGE_PROJECT_DATABASE_TLS: 'false',
        TESTFORGE_PROJECT_DATABASE_URL: 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/postgres',
        TESTFORGE_E2E_POSTGRES: 'true' };
    } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  throw new Error('Temporary PostgreSQL failed to start');
}
let diagnostic = '';
function start(args, cwd = root, env = {}) {
  const child = spawn(process.execPath, args, { cwd, env: {...environment,...env}, stdio:['ignore','pipe','pipe'], windowsHide:true });
  child.stdout.on('data', chunk => {diagnostic = (diagnostic + chunk).slice(-16000);});
  child.stderr.on('data', chunk => {diagnostic = (diagnostic + chunk).slice(-16000);});
  child.on('error', error => {diagnostic += error.message;});
  servers.push(child);
  return child;
}
async function ready(port, child) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('E2E server exited before readiness: ' + diagnostic);
    try { if ((await fetch('http://127.0.0.1:' + port + (port === 3101 ? '/' : '/health'))).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('E2E server readiness timeout: ' + diagnostic);
}
async function stop(child) {
  if (child.exitCode !== null) return;
  await new Promise(resolve => {
    const timeout = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.once('exit', () => {clearTimeout(timeout);resolve();});
    child.kill('SIGTERM');
  });
}
try {
  await Promise.all([3100,3101,3102].map(port => new Promise((resolve,reject) => {
    const probe = createServer();
    probe.once('error', () => reject(new Error('E2E port ' + port + ' is already in use')));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  })));
  const fixture = start([join(root,'e2e/fixture-api-server.mjs')]);
  const storage = postgres ? await database() : { NODE_ENV: 'production', TESTFORGE_E2E_POSTGRES: 'false' };
  Object.assign(environment, storage);
  const backend = start([join(root,'e2e/backend-server.mjs')], root, {
    ...storage, TESTFORGE_EXECUTION_ROLE: split ? 'api' : 'embedded', PORT:'3100', CORS_ORIGIN:'http://127.0.0.1:3101', RATE_LIMIT_ENABLED:'false',
    TESTFORGE_JWT_SECRET:'e2e-only-jwt-secret-not-for-production',
    TESTFORGE_SECRET_STORE_KEY:'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
    TESTFORGE_ALLOW_SINGLE_NODE_JSON:'true', AI_ENABLED:'false',RAG_ENABLED:'false',EMBEDDING_ENABLED:'false',
  });
  const frontend = start([join(root,'node_modules/vite/bin/vite.js'),'preview','--host','127.0.0.1','--port','3101'], join(root,'frontend'), { TESTFORGE_E2E_BACKEND_URL:'http://127.0.0.1:3100' });
  await Promise.all([ready(3100,backend),ready(3101,frontend),ready(3102,fixture)]);
  if (split) {
    const worker = start([join(root,'e2e/worker-server.mjs')], root, { ...storage, PERSISTENCE_DRIVER: 'postgres', TESTFORGE_EXECUTION_ROLE: 'worker',
      TESTFORGE_SECRET_STORE_KEY: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
      TESTFORGE_JWT_SECRET: 'e2e-only-jwt-secret-not-for-production', PORT: '3100',
      TESTFORGE_ALLOW_SINGLE_NODE_JSON: 'true', AI_ENABLED: 'false', RAG_ENABLED: 'false', EMBEDDING_ENABLED: 'false' });
    await new Promise(resolve => setTimeout(resolve, 1500));
    if (worker.exitCode !== null) throw new Error('Execution worker exited: ' + diagnostic);
  }
  const runner = spawn(process.execPath,[join(dirname(require.resolve('playwright/package.json')),'cli.js'),'test',...args], { cwd:root, env:environment, stdio:'inherit',windowsHide:true });
  process.exitCode = await new Promise((resolve,reject) => {runner.once('exit',code=>resolve(code ?? 1));runner.once('error',reject);});
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await Promise.all(servers.map(stop));
  if (containerId) execFileSync('docker', ['rm', '-f', containerId], { windowsHide: true });
}
