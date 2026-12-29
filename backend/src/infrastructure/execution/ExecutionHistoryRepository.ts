import path from 'node:path';
import { ValidationError } from '../../shared/errors.js';
import { createHash } from 'node:crypto';
import { readJsonArray, updateJsonArray, workspaceTransactionClient } from '../persistence/WorkspaceStore.js';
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
    if (process.env.TESTFORGE_SHARED_EXECUTION_HISTORY === 'true') {
      await workspaceTransactionClient().query(
        'INSERT INTO testforge.execution_history(project_id,run_id,recorded_at,payload) VALUES ($1,$2,$3,$4) ON CONFLICT (project_id,run_id) DO NOTHING',
        [run.projectId, run.id, entry.recordedAt, JSON.stringify({ ...entry, sha256: historyDigest(entry) })]);
      return;
    }
    await updateJsonArray<HistoryEntry>(this.file(run.projectId), [], rows =>
      rows.some(row => row.runId === run.id) ? rows : [...rows, { ...entry, sha256: historyDigest(entry) }]);
  }
  async list(projectId: string) {
    const rows = process.env.TESTFORGE_SHARED_EXECUTION_HISTORY === 'true'
      ? (await workspaceTransactionClient().query<{ payload: HistoryEntry }>(
        'SELECT payload FROM testforge.execution_history WHERE project_id=$1 ORDER BY recorded_at,run_id', [projectId])).rows.map(row => row.payload)
      : await readJsonArray<HistoryEntry>(this.file(projectId));
    return rows.filter(row => row.projectId === projectId).map(row => {
      const { sha256, ...entry } = row;
      return { ...row, integrityValid: historyDigest(entry) === sha256 };
    });
  }

  async page(projectId: string, limit: number, cursor?: string) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new ValidationError('Invalid history limit.');
    let before: { recordedAt: number; runId: string } | undefined;
    if (cursor) {
      try {
        before = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
        if (!before || !Number.isSafeInteger(before.recordedAt) || typeof before.runId !== 'string' || !before.runId) throw new Error();
      } catch { throw new ValidationError('Invalid history cursor.'); }
    }
    let entries;
    if (process.env.TESTFORGE_SHARED_EXECUTION_HISTORY === 'true') {
      const result = await workspaceTransactionClient().query<{ payload: HistoryEntry }>(
        `SELECT payload FROM testforge.execution_history WHERE project_id=$1
          AND ($2::bigint IS NULL OR (recorded_at,run_id)<($2::bigint,$3::text))
          ORDER BY recorded_at DESC,run_id DESC LIMIT $4`,
        [projectId, before?.recordedAt ?? null, before?.runId ?? null, limit + 1]);
      entries = result.rows.map(({ payload }) => {
        const { sha256, ...entry } = payload;
        return { ...payload, integrityValid: historyDigest(entry) === sha256 };
      });
    } else {
      entries = (await this.list(projectId)).sort((a, b) => b.recordedAt - a.recordedAt || b.runId.localeCompare(a.runId))
        .filter(row => !before || row.recordedAt < before.recordedAt ||
          (row.recordedAt === before.recordedAt && row.runId.localeCompare(before.runId) < 0)).slice(0, limit + 1);
    }
    const items = entries.slice(0, limit);
    const last = items.at(-1);
    return { items, nextCursor: entries.length > limit && last
      ? Buffer.from(JSON.stringify({ recordedAt: last.recordedAt, runId: last.runId })).toString('base64url') : null };
  }

}
