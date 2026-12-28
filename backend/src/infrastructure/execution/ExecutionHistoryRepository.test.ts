import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ExecutionHistoryRepository, historyDigest } from './ExecutionHistoryRepository.js';

let directory = '';
afterEach(() => { vi.restoreAllMocks(); if (directory) rmSync(directory, { recursive: true, force: true }); directory = ''; });
describe('execution history', () => {
  it('retains first terminal evidence and detects tampering', async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'tf-history-'));
    vi.spyOn(process, 'cwd').mockReturnValue(directory);
    const repository = new ExecutionHistoryRepository();
    const run: any = { id: 'r', projectId: 'p', status: 'Completed', createdAt: 1, completedAt: 2,
      executionPlanIds: ['a'], stepResults: [{ stepId: 'a', status: 'Passed', request: { headers: { authorization: 'secret' } } }], summary: {} };
    await repository.append(run);
    await repository.append({ ...run, status: 'Failed' });
    const entries = await repository.list('p');
    expect(entries).toHaveLength(1);
    expect(entries[0].integrityValid).toBe(true);
    expect(JSON.stringify(entries)).not.toContain('"secret"');
    const file = path.join(directory, 'data', 'execution-history', 'p', 'entries.json');
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    raw[0].evidence.status = 'Failed';
    writeFileSync(file, JSON.stringify(raw));
    expect((await repository.list('p'))[0].integrityValid).toBe(false);
  });
  it('uses stable digests independent of object key order', () => {
    const base: any = { runId: 'r', projectId: 'p', recordedAt: 1 };
    expect(historyDigest({ ...base, evidence: { a: 1, b: 2 } })).toBe(historyDigest({ ...base, evidence: { b: 2, a: 1 } }));
  });
});
