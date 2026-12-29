// Always provision a fresh database. Never use developer credentials or a live data directory.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createServer } from 'node:net';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { WorkspaceStore, readJsonArray, writeJsonArray } from '../backend/dist/infrastructure/persistence/WorkspaceStore.js';
import { TestCaseVersionService } from '../backend/dist/application/requirements/TestCaseVersionService.js';
import { TestCaseHistoryService } from '../backend/dist/application/requirements/TestCaseHistoryService.js';
import { TestCaseHistoryRepository } from '../backend/dist/infrastructure/test-case-history/TestCaseHistoryRepository.js';
import { benchmarkWorkspaceWrites } from '../backend/dist/infrastructure/benchmark/WorkspaceWriteBenchmark.js';
import { deploymentPreflight } from '../backend/dist/infrastructure/readiness/DeploymentPreflight.js';
import { migrateTestHistory } from '../backend/dist/infrastructure/test-case-history/TestCaseHistoryMigration.js';
import { migrateSecrets, rotateSecrets } from '../backend/dist/infrastructure/security/SecretStoreMigration.js';
import { PostgresSecretStore } from '../backend/dist/infrastructure/security/PostgresSecretStore.js';
import { LocalSecretStore } from '../backend/dist/infrastructure/security/LocalSecretStore.js';
import { migrateExecutionHistory } from '../backend/dist/infrastructure/execution/ExecutionHistoryMigration.js';
import { ExecutionHistoryRepository, historyDigest } from '../backend/dist/infrastructure/execution/ExecutionHistoryRepository.js';
import { InMemoryPluginRepository } from '../backend/dist/infrastructure/plugin/PluginRepository.js';
import { PromptRepository } from '../backend/dist/infrastructure/prompt/PromptRepository.js';
import { InMemoryNotificationRepository } from '../backend/dist/infrastructure/notification/NotificationRepository.js';
import { InMemoryVersionRepository } from '../backend/dist/infrastructure/versioning/VersionRepository.js';
import { RelationshipRepository } from '../backend/dist/infrastructure/test-data/RelationshipRepository.js';
import { PostgresDurableJobRepository } from '../backend/dist/infrastructure/jobs/PostgresDurableJobRepository.js';
import { PostgresDistributedLeaseRepository } from '../backend/dist/infrastructure/jobs/PostgresDistributedLeaseRepository.js';
import { newJob } from '../backend/dist/infrastructure/jobs/JsonDurableJobRepository.js';
import { migrateAudit } from '../backend/dist/infrastructure/audit/AuditMigration.js';
import { PostgresAuditLogRepository } from '../backend/dist/infrastructure/audit/PostgresAuditLogRepository.js';
import { AuditLogEntity } from '../backend/dist/domain/audit/AuditLogEntity.js';
import jwt from 'jsonwebtoken';
import { PostgresConnection } from '../backend/dist/infrastructure/database/PostgresConnection.js';
import { PostgresProjectRepository } from '../backend/dist/infrastructure/project/PostgresProjectRepository.js';
import { checkProjectDatabase } from '../backend/dist/infrastructure/project/ProjectMigration.js';

const drill = process.argv.includes('--recovery-drill');
if (process.argv.slice(2).some(arg => arg !== '--recovery-drill')) throw new Error('Invalid smoke arguments.');

const temp = mkdtempSync(join(tmpdir(), 'forge-pg-'));
const name = 'testforge-pg-' + randomBytes(6).toString('hex');
const secret = () => randomBytes(32).toString('hex');
const password = secret();
const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8', windowsHide: true, env: { ...process.env, POSTGRES_PASSWORD: password },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const dist = resolve('backend/dist');
const original = process.cwd();
let db, server, worker, containerId;
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return;
  const exited = once(server, 'exit');
  server.kill();
  await exited;
}
async function eventually(check) {
  for (let i = 0; i < 80; i++) {
    try { if (await check()) return; } catch { /* startup in progress */ }
    await wait(250);
  }
  throw new Error('Test service did not reach the expected state.');
}

try {
  process.chdir(temp);
  containerId = docker('run', '--rm', '-d', '--name', name, '-e', 'POSTGRES_PASSWORD',
    '-p', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql/data', 'postgres:16-alpine').trim();
  const port = docker('port', containerId, '5432/tcp').trim().split(':').pop();
  const databaseUrl = 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/postgres';
  db = new PostgresConnection({ enabled: true, databaseUrl, ssl: false, maxPoolSize: 5, connectionTimeoutMs: 1500 });
  await eventually(async () => { await db.verifyConnection(); return true; });
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const httpPort = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const env = {
    ...process.env, NODE_ENV: 'development', PORT: String(httpPort), TESTFORGE_BIND_HOST: '127.0.0.1',
    TESTFORGE_PROJECT_DATABASE_URL: databaseUrl, TESTFORGE_PROJECT_DATABASE_TLS: 'false',
    PERSISTENCE_DRIVER: 'postgres', TESTFORGE_AUTH_ENABLED: 'true', TESTFORGE_JWT_SECRET: secret(),
    TESTFORGE_SECRET_STORE_KEY: randomBytes(32).toString('base64'), DB_PATH: './data/testforge.db',
    TESTFORGE_API_KEY: '', MONGODB_URI: '', RAG_ENABLED: 'false', EMBEDDING_ENABLED: 'false',
    AI_ENABLED: 'false', BACKUP_DIR: './data/backups', TESTFORGE_VOLUME_LOCK: 'false',
  };
  const migrate = (...args) => spawnSync(process.execPath, [join(dist,'commands/migrateProjects.js'), ...args],
    { env, windowsHide: true, encoding: 'utf8', timeout: 15000 });
  mkdirSync('data/projects', { recursive: true });
  const source = 'data/projects/projects.json';
  const project = { id: 'P_01', projectKey: 'existing', name: 'Existing', ownerId: 'owner',
    tenantId: 'organization', status: 'archived', lastOpenedAt: 50, createdAt: 1, updatedAt: 100 };
  const raw = JSON.stringify([project]);
  writeFileSync(source, raw);
  assert.equal(migrate().status, 0);
  assert.equal(existsSync('data/projects/postgres-volume-id'), false);
  assert.equal((await db.query("SELECT to_regclass('testforge.projects') AS table_name")).rows[0].table_name, null);
  // The second record fails at the database boundary. No partial rows or schema may survive.
  writeFileSync(source, JSON.stringify([project, { ...project, id: 'P_02', projectKey: 'second', name: 'bad\0name' }]));
  assert.equal(migrate('--apply').status, 1);
  assert.equal((await db.query("SELECT to_regclass('testforge.projects') AS table_name")).rows[0].table_name, null);
  writeFileSync(source, raw);
  assert.equal(migrate('--apply').status, 0);
  assert.match(migrate('--apply').stdout, /already applied/);
  assert.equal(readFileSync(source, 'utf8'), raw);
  await checkProjectDatabase(db, true);
  const repo = new PostgresProjectRepository(db);
  assert.deepEqual(JSON.parse(JSON.stringify(await repo.findById(project.id))), project);
  const created = await Promise.all(Array.from({ length: 8 }, () => repo.create({ name: 'Parallel' })));
  assert.equal(new Set(created.map(row => row.id)).size, 8);
  assert.equal(new Set(created.map(row => row.projectKey)).size, 8);
  await Promise.all([repo.update(project.id, { name: 'Updated' }), repo.update(project.id, { lastOpenedAt: 345 })]);
  const updated = await repo.findById(project.id);
  assert.equal(updated.name, 'Updated');
  assert.equal(updated.lastOpenedAt, 345);
  await assert.rejects(repo.create({ name: 'Duplicate', projectKey: 'EXISTING' }), /already in use/);
  await repo.delete(created[0].id);
  await assert.rejects(repo.create({ name: 'Retired', id: created[0].id }), /retired/);
  await assert.rejects(repo.create({ name: 'Bad', id: '../invalid' }), /Invalid/);
  writeFileSync(source, '[]');
  await assert.rejects(checkProjectDatabase(db, true), /unmatched/);
  assert.equal(migrate('--apply').status, 1);
  writeFileSync(source, raw);
  assert.match(migrate('--apply').stdout, /already applied/);
  assert.equal((await repo.findById(project.id)).name, 'Updated');

  const file = 'data/test-data/P_01/datasets.json';
  const dataset = { id: 'abc-xyz', projectId: project.id, name: 'Fixture' };
  mkdirSync('data/test-data/P_01', { recursive: true });
  mkdirSync('data/test-data/abc');
  writeFileSync(file, JSON.stringify([dataset]));
  const columns = 'data/test-data/abc/columns.json';
  writeFileSync(columns, JSON.stringify([{ id: 'col', datasetId: 'abc-missing' }]));
  const workspaceTable = async () => (await db.query("SELECT to_regclass('testforge.workspace_records') AS name")).rows[0].name;
  assert.equal(migrate('--workspaces', '--apply').status, 1);
  assert.equal(await workspaceTable(), null);
  writeFileSync(columns, JSON.stringify([{ id: 'col', datasetId: dataset.id }]));
  assert.equal(migrate('--workspaces').status, 0);
  assert.equal(await workspaceTable(), null);
  assert.equal(migrate('--workspaces', '--apply').status, 0);
  assert.match(migrate('--workspaces', '--apply').stdout, /already applied/);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), [dataset]);
  writeFileSync(file, '[]');
  const store = new WorkspaceStore(db);
  await store.initialize();
  assert.deepEqual(await store.run(() => readJsonArray(file)), [dataset]);
  assert.equal((await store.run(() => readJsonArray(columns)))[0].datasetId, dataset.id);
  // Offline history migration validates ownership, rolls back dry runs and preserves revisions.
  const historySource = 'data/runtime/test-case-versions.json';
  mkdirSync('data/runtime', { recursive: true });
  const legacy = new TestCaseVersionService(null);
  const content = { requirementId: 'history-req', operationId: 'op', scenarioIntent: 'History',
    payload: {}, assertions: [], mapping: {} };
  const firstVersion = legacy.recordDesign(project.id, 'history-design', content);
  const snapshot = legacy.exportProject(project.id);
  writeFileSync(historySource, JSON.stringify({ cases: snapshot.cases, versions: snapshot.versions, suiteMembership: [] }));
  await assert.rejects(migrateTestHistory(db, true), /missing or foreign requirements/);
  assert.equal((await db.query("SELECT to_regclass('testforge.test_history_migration') AS name")).rows[0].name, null);
  await store.run(() => writeJsonArray(join(process.cwd(), 'data', 'requirements', project.id, 'requirements.json'),
    [{ id: 'history-req', projectId: project.id, title: 'History requirement' }]));
  assert.equal((await migrateTestHistory(db, false)).status, 'validated and rolled back');
  assert.equal((await db.query("SELECT to_regclass('testforge.test_history_migration') AS name")).rows[0].name, null);
  assert.equal((await migrateTestHistory(db, true)).status, 'applied');
  assert.equal((await migrateTestHistory(db, true)).status, 'already applied');
  const history = new TestCaseHistoryService(store, new TestCaseHistoryRepository(), true);
  const historyStore = new WorkspaceStore(db);
  await historyStore.initialize();
  const otherHistory = new TestCaseHistoryService(historyStore, new TestCaseHistoryRepository(), true);
  assert.equal((await otherHistory.getVersion(project.id, firstVersion.id)).version, 1);
  await Promise.all([
    history.recordDesign(project.id, 'history-design', { ...content, assertions: [201] }),
    otherHistory.recordDesign(project.id, 'history-design', { ...content, assertions: [202] }),
  ]);
  assert.equal((await history.coverage(project.id)).testCases, 1);
  assert.equal((await store.run(() => new TestCaseHistoryRepository().load(project.id), false)).versions.length, 3);
  await assert.rejects(otherHistory.getVersion(created[0].id, firstVersion.id), /not found/);
  // Independent processes contend on the same project history lock.
  const moduleUrl = file => pathToFileURL(join(dist, file)).href;
  const childCode = `
    import { PostgresConnection } from ${JSON.stringify(moduleUrl('infrastructure/database/PostgresConnection.js'))};
    import { WorkspaceStore } from ${JSON.stringify(moduleUrl('infrastructure/persistence/WorkspaceStore.js'))};
    import { TestCaseHistoryService } from ${JSON.stringify(moduleUrl('application/requirements/TestCaseHistoryService.js'))};
    import { TestCaseHistoryRepository } from ${JSON.stringify(moduleUrl('infrastructure/test-case-history/TestCaseHistoryRepository.js'))};
    const db = new PostgresConnection({ enabled: true, databaseUrl: process.env.TESTFORGE_PROJECT_DATABASE_URL,
      ssl: false, maxPoolSize: 3, connectionTimeoutMs: 3000 });
    const store = new WorkspaceStore(db);
    await store.initialize();
    const history = new TestCaseHistoryService(store, new TestCaseHistoryRepository(), true);
    await history.recordDesign(process.env.TEST_PROJECT, 'history-design', JSON.parse(process.env.TEST_CONTENT));
    await db.close();
  `;
  const children = [301, 302].map(n => spawn(process.execPath, ['--input-type=module', '-e', childCode], {
    env: { ...env, TEST_PROJECT: project.id, TEST_CONTENT: JSON.stringify({ ...content, assertions: [n] }) },
    stdio: 'ignore', windowsHide: true,
  }));
  const exits = await Promise.all(children.map(child => once(child, 'exit')));
  assert.ok(exits.every(([code]) => code === 0));
  assert.equal((await historyStore.run(() => new TestCaseHistoryRepository().load(project.id), false)).versions.length, 5);

  // A process lost before COMMIT must not leave partial history behind.
  const crashCode = `
    import { PostgresConnection } from ${JSON.stringify(moduleUrl('infrastructure/database/PostgresConnection.js'))};
    const db = new PostgresConnection({ enabled: true, databaseUrl: process.env.TESTFORGE_PROJECT_DATABASE_URL,
      ssl: false, maxPoolSize: 2, connectionTimeoutMs: 3000 });
    await db.withTransaction(async client => {
      await client.query('INSERT INTO testforge.execution_history(project_id,run_id,recorded_at,payload) VALUES ($1,$2,1,$3)',
        [process.env.TEST_PROJECT, 'crash-run', '{}']);
      process.stdout.write('inserted');
      await new Promise(() => { setInterval(() => {}, 1000); });
    });
  `;
  const crashing = spawn(process.execPath, ['--input-type=module', '-e', crashCode], {
    env: { ...env, TEST_PROJECT: project.id }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let inserted = false;
  crashing.stdout.on('data', () => { inserted = true; });
  try { await eventually(() => inserted); }
  finally {
    if (crashing.exitCode === null && !crashing.signalCode) {
      const done = once(crashing, 'exit'); crashing.kill(); await done;
    }
  }
  await eventually(async () => (await db.query(
    'SELECT run_id FROM testforge.execution_history WHERE project_id=$1 AND run_id=$2', [project.id, 'crash-run'])).rows.length === 0);
  env.TESTFORGE_SHARED_TEST_HISTORY = 'true';
  // Verify encrypted migration, rotation, old-key rejection and rollback.
  process.env.TESTFORGE_SECRET_STORE_KEY = env.TESTFORGE_SECRET_STORE_KEY;
  await new LocalSecretStore().set({ id: 'smoke-secret', projectId: project.id, value: 'private-value' });
  assert.equal((await migrateSecrets(db, false, false)).status, 'validated and rolled back');
  assert.equal((await db.query("SELECT to_regclass('testforge.shared_secrets') AS name")).rows[0].name, null);
  assert.equal((await migrateSecrets(db, true, false)).status, 'applied');
  const secrets = new PostgresSecretStore(db);
  assert.equal(await secrets.get('smoke-secret'), 'private-value');
  const nextKey = randomBytes(32);
  assert.equal((await rotateSecrets(db, nextKey, false)).status, 'validated and rolled back');
  assert.equal(await secrets.get('smoke-secret'), 'private-value');
  await rotateSecrets(db, nextKey, true);
  await assert.rejects(secrets.get('smoke-secret'));
  process.env.TESTFORGE_SECRET_STORE_KEY = env.TESTFORGE_SECRET_STORE_KEY = nextKey.toString('base64');
  assert.equal(await secrets.get('smoke-secret'), 'private-value');
  assert.equal((await migrateSecrets(db, true, false)).status, 'already applied');

  const body = { runId: 'original-run', projectId: project.id, recordedAt: 1, evidence: { status: 'Completed' } };
  mkdirSync('data/execution-history/' + project.id, { recursive: true });
  writeFileSync('data/execution-history/' + project.id + '/entries.json', JSON.stringify([{ ...body, sha256: historyDigest(body) }]));
  assert.equal((await migrateExecutionHistory(db, false)).status, 'validated and rolled back');
  assert.equal((await db.query("SELECT to_regclass('testforge.execution_history') AS name")).rows[0].name, null);
  assert.equal((await migrateExecutionHistory(db, true)).status, 'applied');
  assert.equal((await migrateExecutionHistory(db, true)).status, 'already applied');
  process.env.TESTFORGE_SHARED_EXECUTION_HISTORY = 'true';
  const executionHistory = new ExecutionHistoryRepository();
  assert.equal((await historyStore.run(() => executionHistory.page(project.id, 1), false)).items[0].integrityValid, true);
  await assert.rejects(historyStore.run(async () => {
    await executionHistory.append({ id: 'rollback-run', projectId: project.id, status: 'Completed',
      createdAt: 1, completedAt: 2, executionPlanIds: [], stepResults: [], summary: {} });
    throw new Error('rollback');
  }));
  assert.equal((await historyStore.run(() => executionHistory.list(project.id), false)).length, 1);
  env.TESTFORGE_SHARED_EXECUTION_HISTORY = 'true';
  env.TESTFORGE_SHARED_SECRETS = 'true';
  env.TESTFORGE_POSTGRES_AUDIT = 'true';
  const plugins = store.entities('plugins', () => new InMemoryPluginRepository());
  const plugin = id => ({ id, projectId: project.id, enabled: true });
  await Promise.all(created.map(({ id }) => plugins.create(plugin(id))));
  await assert.rejects(store.run(async () => {
    await plugins.create(plugin('rollback'));
    throw new Error('Force rollback');
  }));
  const fresh = new WorkspaceStore(db);
  await fresh.initialize();
  const restored = fresh.entities('plugins', () => new InMemoryPluginRepository());
  assert.equal((await restored.list()).length, created.length);
  assert.equal(await restored.findById('rollback'), null);
  assert.deepEqual(await restored.findById(created[0].id), plugin(created[0].id));

  const owner = created[1].id;
  for (const [name, factory, method] of [
    ['prompts', () => new PromptRepository(), 'createPrompt'],
    ['notifications', () => new InMemoryNotificationRepository(), 'create'],
    ['versions', () => new InMemoryVersionRepository(), 'create'],
    ['relationships', () => new RelationshipRepository(), 'create'],
  ]) {
    const item = await store.entities(name, factory)[method]({
      id: name, projectId: owner, entityType: 'suite', entityId: 'sample',
      parentDatasetId: 'parent', childDatasetId: 'child', enabled: true,
    });
    const reloaded = await fresh.entities(name, factory).findById(item.id);
    assert.equal(reloaded.projectId, owner);
    assert.equal(reloaded.id, item.id);
  }
  await repo.delete(owner);
  assert.equal((await db.query('SELECT id FROM testforge.workspace_entities WHERE project_id=$1', [owner])).rows.length, 0);
  assert.equal((await restored.list()).length, created.length);

  assert.equal(migrate('--jobs').status, 0);
  assert.equal((await db.query("SELECT to_regclass('testforge.durable_jobs') AS name")).rows[0].name, null);
  assert.equal(migrate('--jobs', '--apply').status, 0);
  assert.match(migrate('--jobs', '--apply').stdout, /already applied/);
  await checkProjectDatabase(db, true);
  const jobs = new PostgresDurableJobRepository(db);
  const input = () => newJob({ projectId: project.id, jobType: 'SUITE_EXECUTION', payload: {},
    createdBy: 'smoke', maxAttempts: 2, idempotencyKey: 'smoke-job' });
  const duplicates = await Promise.all(Array.from({ length: 8 }, () => jobs.enqueue(input())));
  assert.equal(new Set(duplicates.map(j => j.jobId)).size, 1);
  const claims = await Promise.all(Array.from({ length: 8 }, (_, i) => jobs.claim('worker-' + i, 30000)));
  assert.equal(claims.filter(Boolean).length, 1);
  const claim = claims.find(Boolean);
  await assert.rejects(jobs.acknowledge(claim.jobId, 'intruder'), /lease/);
  await jobs.updatePayload(claim.jobId, claim.leaseOwner, { executionRunId: 'run' });
  await jobs.fail(claim.jobId, claim.leaseOwner, { token: 'secret' });
  const retry = await jobs.claim('retry', 30000);
  assert.equal(retry.attempt, 2);
  assert.equal(retry.payload.executionRunId, 'run');
  await jobs.acknowledge(retry.jobId, 'retry');
  assert.equal((await jobs.findById(retry.jobId)).status, 'SUCCEEDED');
  const exhausted = await jobs.enqueue({ ...input(), idempotencyKey: 'exhausted', maxAttempts: 1 });
  await jobs.claim('crashed', 1);
  await wait(20);
  assert.equal(await jobs.claim('recovery', 30000), null);
  assert.equal((await jobs.findById(exhausted.jobId)).status, 'FAILED');
  const cancelled = await jobs.enqueue({ ...input(), idempotencyKey: 'cancelled' });
  await jobs.cancel(cancelled.jobId);
  assert.equal(await jobs.claim('worker', 30000), null);
  if (drill) {
    // Kill a real worker process after it has claimed a durable job.
    const abandoned = await jobs.enqueue({ ...input(), idempotencyKey: 'process-loss', maxAttempts: 2 });
    const jobCode = `
      import { PostgresConnection } from ${JSON.stringify(moduleUrl('infrastructure/database/PostgresConnection.js'))};
      import { PostgresDurableJobRepository } from ${JSON.stringify(moduleUrl('infrastructure/jobs/PostgresDurableJobRepository.js'))};
      const db = new PostgresConnection({ enabled: true, databaseUrl: process.env.TESTFORGE_PROJECT_DATABASE_URL,
        ssl: false, maxPoolSize: 2, connectionTimeoutMs: 3000 });
      const job = await new PostgresDurableJobRepository(db).claim('lost-worker', 2000);
      if (!job) process.exit(1);
      process.stdout.write('claimed');
      setInterval(() => {}, 1000);
    `;
    const child = spawn(process.execPath, ['--input-type=module', '-e', jobCode], {
      env, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let claimed = false;
    child.stdout.on('data', () => { claimed = true; });
    try { await eventually(() => claimed); }
    finally {
      if (child.exitCode === null && !child.signalCode) {
        const done = once(child, 'exit'); child.kill(); await done;
      }
    }
    let recovered = null;
    await eventually(async () => { recovered = await jobs.claim('recovery-worker', 30000); return Boolean(recovered); });
    assert.equal(recovered.jobId, abandoned.jobId);
    assert.equal(recovered.attempt, 2);
    await assert.rejects(jobs.acknowledge(abandoned.jobId, 'lost-worker'), /lease/);
    await jobs.acknowledge(abandoned.jobId, 'recovery-worker');
  }
  const leases = new PostgresDistributedLeaseRepository(db);
  const acquired = await Promise.all(Array.from({ length: 8 }, (_, i) => leases.acquire('test', 'owner-' + i, 30000)));
  assert.equal(acquired.filter(Boolean).length, 1);
  const leaseOwner = 'owner-' + acquired.indexOf(true);
  assert.equal(await leases.renew('test', 'intruder', 1000), false);
  assert.equal(await leases.renew('test', leaseOwner, 1), true);
  await wait(20);
  assert.equal(await leases.acquire('test', 'replacement', 30000), true);
  await leases.release('test', leaseOwner);
  assert.equal(await leases.acquire('test', 'intruder', 30000), false);
  await leases.release('test', 'replacement');

  assert.equal((await migrateAudit(db, false)).status, 'validated and rolled back');
  assert.equal((await db.query("SELECT to_regclass('testforge.audit_events') AS name")).rows[0].name, null);
  await migrateAudit(db, true);
  assert.equal((await migrateAudit(db, true)).status, 'already applied');
  const audit = new PostgresAuditLogRepository(db);
  const event = new AuditLogEntity('audit-1', project.id, 'Project', 'Project', project.id,
    'UPDATE', 'owner', Date.now(), null, { name: 'updated' }, {});
  await audit.create(event);
  assert.equal((await new PostgresAuditLogRepository(db).findById(event.id)).projectId, project.id);
  await assert.rejects(audit.delete(event.id), /append-only/);

  // Verify the real catalog and runtime privileges without modifying application data.
  await db.query(readFileSync(join(original, 'docs/ci/phase8-rate-limits.sql'), 'utf8'));
  const preflightEnv = { ...env, NODE_ENV: 'staging', CORS_ORIGIN: 'https://example.test',
    TESTFORGE_ALLOW_SINGLE_NODE_JSON: 'true', TESTFORGE_SHARED_TEST_HISTORY: 'true',
    TESTFORGE_SHARED_SECRETS: 'true', TESTFORGE_SHARED_EXECUTION_HISTORY: 'true',
    TESTFORGE_POSTGRES_AUDIT: 'true', TESTFORGE_SHARED_RATE_LIMIT: 'true' };
  if (drill) {
    const before = (await db.query('SELECT count(*)::int AS count FROM testforge.projects')).rows[0].count;
    const benchmark = await benchmarkWorkspaceWrites(db, { requests: 3, concurrency: 2, records: 2 });
    assert.equal(benchmark.writesCommitted, false);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM testforge.projects')).rows[0].count, before);
  }
  const preflight = await deploymentPreflight(preflightEnv, 'single', db);
  assert.equal(preflight.status, 'ready', JSON.stringify(preflight.checks.filter(c => c.status === 'fail')));
  assert.equal((await deploymentPreflight(preflightEnv, 'multi', db)).status, 'blocked');

  if (drill) {
    // Back up and restore only the disposable container created by this script.
    const dump = execFileSync('docker', ['exec', containerId, 'pg_dump', '-U', 'postgres', '-Fc', 'postgres'],
      { windowsHide: true, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    docker('exec', containerId, 'createdb', '-U', 'postgres', 'restore_drill');
    execFileSync('docker', ['exec', '-i', containerId, 'pg_restore', '-U', 'postgres', '--no-owner',
      '--no-privileges', '--exit-on-error', '-d', 'restore_drill'], {
      input: dump, windowsHide: true, maxBuffer: 16 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
    });
    const restoredUrl = new URL(databaseUrl);
    restoredUrl.pathname = '/restore_drill';
    const restoredDb = new PostgresConnection({ enabled: true, databaseUrl: restoredUrl.toString(),
      ssl: false, maxPoolSize: 2, connectionTimeoutMs: 3000 });
    try {
      for (const table of ['projects', 'workspace_records', 'workspace_entities', 'durable_jobs',
        'shared_secrets', 'execution_history', 'audit_events']) {
        const count = async connection => (await connection.query('SELECT count(*)::text AS count FROM testforge.' + table)).rows[0].count;
        assert.equal(await count(restoredDb), await count(db));
      }
      for (const table of ['workspace_records', 'workspace_entities', 'durable_jobs', 'shared_secrets', 'execution_history']) {
        const orphaned = await restoredDb.query('SELECT count(*)::int AS count FROM testforge.' + table +
          ' AS r LEFT JOIN testforge.projects AS p ON p.id=r.project_id WHERE r.project_id IS NOT NULL AND p.id IS NULL');
        assert.equal(orphaned.rows[0].count, 0);
      }
      assert.equal(await new PostgresSecretStore(restoredDb).get('smoke-secret'), 'private-value');
    } finally { await restoredDb.close(); }
  }

  const origin = 'http://127.0.0.1:' + httpPort;
  const headers = projects => ({ Authorization: 'Bearer ' + jwt.sign({ sub: 'smoke', projects }, env.TESTFORGE_JWT_SECRET) });
  server = spawn(process.execPath, [join(dist, 'index.js')], { env: { ...env, TESTFORGE_EXECUTION_ROLE: 'api' }, stdio: 'ignore', windowsHide: true });
  await eventually(async () => (await fetch(origin + '/ready')).ok);
  worker = spawn(process.execPath, [join(dist, 'worker.js')], {
    env: { ...env, TESTFORGE_EXECUTION_ROLE: 'worker' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let workerOutput = '';
  worker.stdout.on('data', chunk => { workerOutput = (workerOutput + chunk).slice(-4000); });
  await eventually(() => workerOutput.includes('Execution worker started.') && worker.exitCode === null);
  const duplicate = spawnSync(process.execPath, [join(dist, 'worker.js')], {
    env: { ...env, TESTFORGE_EXECUTION_ROLE: 'worker' }, timeout: 10000, windowsHide: true });
  assert.equal(duplicate.status, 1);
  const url = origin + '/api/projects/' + project.id;
  assert.equal((await fetch(url)).status, 401);
  assert.ok([403,404].includes((await fetch(url, { headers: headers(['unrelated']) })).status));
  const allowed = await fetch(url, { headers: headers([project.id]) });
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).data.name, 'Updated');
  assert.equal(migrate('--apply').status, 1);
  await db.query('ALTER TABLE testforge.workspace_records RENAME TO offline');
  assert.equal((await fetch(origin + '/ready')).status, 503);
  await assert.rejects(store.run(() => readJsonArray(file)), /unavailable/);
  await db.query('ALTER TABLE testforge.offline RENAME TO workspace_records');
  await db.query('ALTER TABLE testforge.projects RENAME TO unavailable');
  assert.equal((await fetch(origin + '/ready')).status, 503);
  await db.query('ALTER TABLE testforge.unavailable RENAME TO projects');
  assert.equal((await fetch(origin + '/ready')).status, 200);
  if (drill) console.log(JSON.stringify({ status: 'passed', scope: 'disposable-postgres',
    topology: 'single-host', checks: ['migration-rollback', 'process-transaction-loss',
      'job-lease-recovery', 'stale-worker-fencing', 'scheduler-lease-fencing', 'project-isolation', 'database-restore'] }));
  else console.log('PostgreSQL migration, rollback, concurrent writes, ownership, access and readiness passed.');
} finally {
  if (worker && worker.exitCode === null && !worker.signalCode) { const done = once(worker, 'exit'); worker.kill(); await done; }
  await stop();
  await db?.close();
  process.chdir(original);
  if (containerId) docker('rm', '-f', containerId);
  rmSync(temp, { recursive: true, force: true });
}
