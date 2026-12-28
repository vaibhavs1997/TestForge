import path from 'node:path';
import { createHash } from 'node:crypto';
import { readJsonArray, updateJsonArray } from '../persistence/WorkspaceStore.js';
import type { ExecutionRunEntity } from '../../domain/execution/ExecutionRunEntity.js';
import { sensitiveDataRedactor } from '../security/SensitiveDataRedactionService.js';

export interface HistoryEntry {
  runId: string;
  projectId: string;
  recordedAt: number;
  evidence: Record<string, unknown>;
  sha256: string;
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, canonical(item)]));
  return value;
}
export function historyDigest(entry: Omit<HistoryEntry, 'sha256'>): string {
  return createHash('sha256').update(JSON.stringify(canonical(entry))).digest('hex');
}
export class ExecutionHistoryRepository {
  private file(projectId: string) {
    if (!/^[\w-]{1,128}$/.test(projectId)) throw new Error('Invalid project identifier');
    return path.join(process.cwd(), 'data', 'execution-history', projectId, 'entries.json');
  }
  async append(run: ExecutionRunEntity): Promise<void> {
    if (!['Completed', 'Failed', 'Cancelled'].includes(run.status)) return;
    const evidence = sensitiveDataRedactor.redact({
      status: run.status, createdAt: run.createdAt, completedAt: run.completedAt,
      executionPlanIds: run.executionPlanIds, suiteId: run.suiteId, suiteSnapshot: run.suiteSnapshot,
      testCaseReferences: run.testCaseReferences, dependencyGraph: run.dependencyGraph, summary: run.summary,
      steps: run.stepResults.map(s => ({ stepId: s.stepId, executionOrder: s.executionOrder, status: s.status,
        request: s.request, response: s.response, assertions: s.assertions, validations: s.validations,
        attempts: s.attempts, error: s.error, startedAt: s.startedAt, completedAt: s.completedAt,
        executionSnapshot: s.executionSnapshot })),
    });
    const entry = { runId: run.id, projectId: run.projectId, recordedAt: Date.now(), evidence };
    await updateJsonArray<HistoryEntry>(this.file(run.projectId), [], rows =>
      rows.some(row => row.runId === run.id) ? rows : [...rows, { ...entry, sha256: historyDigest(entry) }]);
  }
  async list(projectId: string) {
    const rows = await readJsonArray<HistoryEntry>(this.file(projectId));
    return rows.filter(row => row.projectId === projectId).map(row => {
      const { sha256, ...entry } = row;
      return { ...row, integrityValid: historyDigest(entry) === sha256 };
    });
  }
}
