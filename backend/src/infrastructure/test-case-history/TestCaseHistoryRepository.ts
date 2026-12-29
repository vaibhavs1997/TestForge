import path from 'node:path';
import type { TestCaseHistorySnapshot } from '../../application/requirements/TestCaseVersionService.js';
import { validateHistorySnapshot } from '../../application/requirements/TestCaseVersionService.js';
import { readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';

type HistoryRecord = { id: string; projectId: string; snapshot: TestCaseHistorySnapshot };
/** Used inside a WorkspaceStore transaction. PostgreSQL owns the write lock. */
export class TestCaseHistoryRepository {
  private file(projectId: string) {
    if (!/^[\w-]{1,128}$/.test(projectId)) throw new Error('Invalid project identifier.');
    return path.join(process.cwd(), 'data', 'test-case-history', projectId, 'history.json');
  }
  async load(projectId: string): Promise<TestCaseHistorySnapshot | null> {
    const rows = await readJsonArray<HistoryRecord>(this.file(projectId));
    if (!rows.length) return null;
    if (rows.length !== 1 || rows[0].id !== 'history' || rows[0].projectId !== projectId) throw new Error('Invalid test history record.');
    validateHistorySnapshot(projectId, rows[0].snapshot);
    return rows[0].snapshot;
  }
  async save(projectId: string, snapshot: TestCaseHistorySnapshot) {
    validateHistorySnapshot(projectId, snapshot);
    await writeJsonArray(this.file(projectId), [{ id: 'history', projectId, snapshot }]);
  }
}
