import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { replaceCollection } from '../persistence/WorkspaceCollections.js';
import { TestCaseVersionService, validateHistorySnapshot, type TestCaseHistorySnapshot } from '../../application/requirements/TestCaseVersionService.js';
import type { TestCaseEntity, TestCaseVersionEntity } from '../../domain/test-case/TestCaseEntity.js';
import { checkProjectDatabase } from '../project/ProjectMigration.js';

const sourcePath = () => join(process.cwd(), 'data', 'runtime', 'test-case-versions.json');
export function readLegacyTestHistory(allowEmpty = false, file = sourcePath()): { snapshots: Map<string, TestCaseHistorySnapshot>; hash: string } {
  if (!existsSync(file)) {
    if (!allowEmpty) throw new Error('Test history source is missing. Use --empty only for a fresh installation.');
    return { snapshots: new Map(), hash: createHash('sha256').update('empty').digest('hex') };
  }
  if (allowEmpty || !lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()) throw new Error('Invalid test history source.');
  const raw = readFileSync(file, 'utf8');
  const data = JSON.parse(raw.replace(/^\uFEFF/, '')) as { cases: TestCaseEntity[]; versions: TestCaseVersionEntity[]; suiteMembership?: TestCaseHistorySnapshot['suiteMembership'] };
  if (!Array.isArray(data.cases) || !Array.isArray(data.versions) ||
    (data.suiteMembership !== undefined && !Array.isArray(data.suiteMembership))) throw new Error('Invalid test history source.');
  const owners = new Map<string, string>(), versionIds = new Set<string>();
  for (const c of data.cases) {
    if (!c || typeof c.projectId !== 'string' || !/^[\w-]{1,128}$/.test(c.projectId) || owners.has(c.id)) throw new Error('Invalid test case ownership.');
    owners.set(c.id, c.projectId);
  }
  for (const v of data.versions) {
    if (!v || !owners.has(v.testCaseId) || versionIds.has(v.id)) throw new Error('Invalid test version ownership.');
    versionIds.add(v.id);
  }
  const snapshots = new Map<string, TestCaseHistorySnapshot>();
  for (const projectId of new Set(owners.values())) {
    snapshots.set(projectId, { cases: data.cases.filter(c => c.projectId === projectId),
      versions: data.versions.filter(v => owners.get(v.testCaseId) === projectId), suiteMembership: [] });
  }
  const suiteIds = new Set<string>();
  for (const entry of data.suiteMembership ?? []) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || suiteIds.has(entry[0]) || !Array.isArray(entry[1])) throw new Error('Invalid suite history.');
    suiteIds.add(entry[0]);
    const projects = new Set(entry[1].map(m => owners.get(m.testCaseId)));
    if (projects.has(undefined) || projects.size > 1) throw new Error('Invalid suite ownership.');
    const projectId = [...projects][0];
    if (projectId) snapshots.get(projectId)!.suiteMembership.push(entry);
  }
  for (const [id, snapshot] of snapshots) {
    validateHistorySnapshot(id, snapshot);
    new TestCaseVersionService(null).importProject(id, snapshot);
  }
  return { snapshots, hash: createHash('sha256').update(raw).digest('hex') };
}
export async function migrateTestHistory(db: PostgresConnection, apply: boolean, allowEmpty = false) {
  await checkProjectDatabase(db, true);
  const { snapshots, hash } = readLegacyTestHistory(allowEmpty);
  const rollback = new Error('Validation rollback');
  let count = 0;
  try {
    return await db.withTransaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(74632012)');
      const registry = await client.query('SELECT version FROM testforge.project_registry FOR UPDATE');
      if (![2,3].includes(registry.rows[0]?.version)) throw new Error('Workspace version 2 or 3 is required.');
      await client.query(`CREATE TABLE IF NOT EXISTS testforge.test_history_migration (
        singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), source_hash text NOT NULL, migrated_at timestamptz NOT NULL DEFAULT now())`);
      const marker = await client.query('SELECT source_hash FROM testforge.test_history_migration');
      if (marker.rows.length) return { count: 0, status: 'already applied' };
      const existing = await client.query("SELECT count(*)::int AS count FROM testforge.workspace_records WHERE collection='test-case-history/history'");
      if (existing.rows[0].count) throw new Error('Existing shared history requires manual reconciliation.');
      for (const [projectId, snapshot] of snapshots) {
        const project = await client.query('SELECT id FROM testforge.projects WHERE id=$1', [projectId]);
        if (!project.rows.length) throw new Error('History references an unknown project.');
        const requirements = [...new Set(snapshot.versions.map(v => v.content.requirementId))];
        if (requirements.length) {
          const owned = await client.query(`SELECT payload->>'id' AS id FROM testforge.workspace_records
            WHERE collection='requirements/requirements' AND project_id=$1 AND payload->>'id'=ANY($2::text[])`, [projectId, requirements]);
          if (owned.rows.length !== requirements.length) throw new Error('History references missing or foreign requirements.');
        }
        await replaceCollection(client, { name: 'test-case-history/history', scope: projectId },
          [{ id: 'history', projectId, snapshot }]);
        count += snapshot.versions.length;
      }
      await client.query('INSERT INTO testforge.test_history_migration(singleton,source_hash) VALUES (true,$1)', [hash]);
      if (!apply) throw rollback;
      return { count, status: 'applied' };
    });
  } catch (error) {
    if (error === rollback) return { count, status: 'validated and rolled back' };
    throw error;
  }
}
export async function checkSharedTestHistory(db?: PostgresConnection) {
  if (process.env.TESTFORGE_SHARED_TEST_HISTORY !== 'true') return;
  if (!db) throw new Error('Shared test history requires PostgreSQL.');
  try {
    const result = await db.query(`SELECT 1 FROM testforge.test_history_migration m
      WHERE m.singleton AND EXISTS (SELECT 1 FROM testforge.project_registry WHERE version IN (2,3))`);
    if (!result.rows.length) throw new Error();
  } catch { throw new Error('Shared test history is unavailable. Run the offline test-history migration first.'); }
}
