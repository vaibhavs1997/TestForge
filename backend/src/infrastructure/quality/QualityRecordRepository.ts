import path from 'node:path';
import { readJsonArray, updateJsonArray } from '../persistence/WorkspaceStore.js';

export type QualityCollection = 'evaluation-datasets' | 'evaluation-runs' | 'reviews' | 'test-proposals' | 'ai-routing' | 'ai-usage';
export class QualityRecordRepository {
  private file(projectId: string, collection: QualityCollection) {
    if (!/^[\w-]{1,128}$/.test(projectId)) throw new Error('Invalid project identifier');
    return path.join(process.cwd(), 'data', 'quality', projectId, collection + '.json');
  }
  async list<T extends { projectId: string }>(projectId: string, collection: QualityCollection): Promise<T[]> {
    return (await readJsonArray<T>(this.file(projectId, collection))).filter(row => row.projectId === projectId);
  }
  async append<T extends { projectId: string }>(projectId: string, collection: QualityCollection, record: T) {
    if (record.projectId !== projectId) throw new Error('Project mismatch');
    await updateJsonArray<T>(this.file(projectId, collection), [], rows => [...rows, record]);
    return record;
  }
  async mergeReviews<T extends { projectId: string; key: string }>(projectId: string, candidates: T[]) {
    let result: T[] = [];
    await updateJsonArray<T>(this.file(projectId, 'reviews'), [], rows => {
      const keys = new Set(rows.filter(r => r.projectId === projectId).map(r => r.key));
      const added = candidates.filter(r => {
        if (r.projectId !== projectId || keys.has(r.key)) return false;
        keys.add(r.key); return true;
      });
      result = [...rows.filter(r => r.projectId === projectId), ...added];
      return [...rows, ...added];
    });
    return result;
  }
  async mutate<T extends { projectId: string }, R>(projectId: string, collection: QualityCollection,
    change: (rows: T[]) => { rows: T[]; result: R }): Promise<R> {
    let result!: R;
    await updateJsonArray<T>(this.file(projectId, collection), [], rows => {
      const next = change(rows);
      if (next.rows.some(row => row.projectId !== projectId)) throw new Error('Project mismatch');
      result = next.result;
      return next.rows;
    });
    return result;
  }
  async updateReview<T extends { id: string; projectId: string }>(projectId: string, id: string, change: (record: T) => T) {
    let result: T | undefined;
    await updateJsonArray<T>(this.file(projectId, 'reviews'), [], rows => rows.map(row => {
      if (row.id !== id || row.projectId !== projectId) return row;
      result = change(row); return result;
    }));
    return result;
  }
}
