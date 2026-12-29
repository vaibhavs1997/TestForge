import { describe, expect, it } from 'vitest';
import { TestCaseHistoryService } from './TestCaseHistoryService.js';
import { type TestCaseHistorySnapshot } from './TestCaseVersionService.js';

function fixture() {
  const rows = new Map<string, TestCaseHistorySnapshot>();
  let tail: Promise<unknown> = Promise.resolve();
  const workspace = {
    isDatabaseBacked: () => true,
    run: <T>(fn: () => Promise<T>) => {
      const result = tail.then(fn);
      tail = result.catch(() => undefined);
      return result;
    },
  };
  const repository = {
    load: async (id: string) => structuredClone(rows.get(id) ?? null),
    save: async (id: string, snapshot: TestCaseHistorySnapshot) => { rows.set(id, structuredClone(snapshot)); },
  };
  const create = () => new TestCaseHistoryService(workspace as any, repository as any, true);
  return { rows, create };
}
const content = { requirementId: 'r', operationId: 'o', scenarioIntent: 'Test', payload: {}, assertions: [], mapping: {} };
describe('shared test history boundary', () => {
  it('persists revisions across instances and isolates projects', async () => {
    const { create } = fixture();
    const first = await create().recordDesign('p', 'd', content);
    const second = await create().recordDesign('p', 'd', { ...content, assertions: [201] });
    expect(second.version).toBe(2);
    expect((await create().getVersion('p', first.id)).content.assertions).toEqual([]);
    await expect(create().getVersion('other', first.id)).rejects.toThrow('not found');
    await expect(create().edit('other', first.id, { assertions: [] })).rejects.toThrow('not found');
    expect((await create().coverage('other')).testCases).toBe(0);
  });
  it('serializes concurrent writes and retains both revisions', async () => {
    const { create, rows } = fixture();
    await create().recordDesign('p', 'd', content);
    await Promise.all([
      create().recordDesign('p', 'd', { ...content, assertions: [201] }),
      create().recordDesign('p', 'd', { ...content, assertions: [202] }),
    ]);
    expect(rows.get('p')?.versions.map(v => v.version)).toEqual([1,2,3]);
  });
  it('fails closed when shared storage is unavailable', async () => {
    const service = new TestCaseHistoryService({ isDatabaseBacked: () => false, run: async (fn: () => Promise<unknown>) => fn() } as any, {} as any, true);
    await expect(service.recordDesign('p', 'd', content)).rejects.toThrow('requires PostgreSQL');
  });
});
