import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TestCaseVersionService } from '../../application/requirements/TestCaseVersionService.js';
import { readLegacyTestHistory, checkSharedTestHistory } from './TestCaseHistoryMigration.js';
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
describe('test history migration validation', () => {
  it('partitions legacy history and rejects orphan versions and cross-project suites', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tf-history-')); dirs.push(dir);
    const file = join(dir, 'history.json');
    const service = new TestCaseVersionService(null);
    const content = { requirementId: 'r', operationId: 'o', scenarioIntent: 'Test', payload: {}, assertions: [], mapping: {} };
    const a = service.recordDesign('p', 'a', content), b = service.recordDesign('q', 'b', content);
    const p = service.exportProject('p'), q = service.exportProject('q');
    const data = { cases: [...p.cases, ...q.cases], versions: [...p.versions, ...q.versions] };
    writeFileSync(file, JSON.stringify(data));
    const result = readLegacyTestHistory(false, file);
    expect([...result.snapshots.keys()]).toEqual(['p','q']);
    expect(result.snapshots.get('p')?.versions[0].id).toBe(a.id);
    writeFileSync(file, JSON.stringify({ ...data, suiteMembership: [['suite', [
      { testCaseId: a.testCaseId, testCaseVersionId: a.id }, { testCaseId: b.testCaseId, testCaseVersionId: b.id },
    ]]] }));
    expect(() => readLegacyTestHistory(false, file)).toThrow('suite ownership');
    writeFileSync(file, JSON.stringify({ ...data, versions: [...data.versions, { ...a, id: 'orphan', testCaseId: 'missing' }] }));
    expect(() => readLegacyTestHistory(false, file)).toThrow('version ownership');
  });
  it('rejects missing sources unless explicitly initialized empty', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tf-history-')); dirs.push(dir);
    expect(() => readLegacyTestHistory(false, join(dir, 'missing'))).toThrow();
    expect(readLegacyTestHistory(true, join(dir, 'missing')).snapshots.size).toBe(0);
  });
  it('does not require a database when disabled', async () => {
    const previous = process.env.TESTFORGE_SHARED_TEST_HISTORY;
    delete process.env.TESTFORGE_SHARED_TEST_HISTORY;
    try { await expect(checkSharedTestHistory()).resolves.toBeUndefined(); }
    finally { if (previous !== undefined) process.env.TESTFORGE_SHARED_TEST_HISTORY = previous; }
  });
});
