import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJsonArray, updateJsonArray } from '../persistence/WorkspaceStore.js';
import { ValidationError } from '../../shared/errors.js';

export interface MockDefinition {
  id: string; projectId: string; method: string; path: string; status: number; body: unknown;
}
export function validateMock(input: any): Omit<MockDefinition, 'id' | 'projectId'> {
  if (!input || !['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(input.method) ||
      typeof input.path !== 'string' || !/^\/(?:[A-Za-z0-9_-]+|:[A-Za-z_][A-Za-z0-9_]*)(?:\/(?:[A-Za-z0-9_-]+|:[A-Za-z_][A-Za-z0-9_]*))*$/.test(input.path) ||
      input.path.length > 200 || !Number.isInteger(input.status) || input.status < 200 || input.status > 599 ||
      JSON.stringify(input.body ?? null).length > 65536) throw new ValidationError('Invalid mock definition');
  return { method: input.method, path: input.path, status: input.status, body: input.body ?? null };
}
export function mockMatches(mock: MockDefinition, method: string, pathname: string): boolean {
  if (mock.method !== method && !(method === 'HEAD' && mock.method === 'GET')) return false;
  const pattern = mock.path.split('/'), actual = pathname.split('/');
  return pattern.length === actual.length && pattern.every((part, index) =>
    part.startsWith(':') ? Boolean(actual[index]) : part === actual[index]);
}
export class MockRepository {
  private file(projectId: string) {
    if (!/^[\w-]{1,128}$/.test(projectId)) throw new Error('Invalid project identifier');
    return path.join(process.cwd(), 'data', 'automation', projectId, 'mocks.json');
  }
  async list(projectId: string) { return (await readJsonArray<MockDefinition>(this.file(projectId))).filter(row => row.projectId === projectId); }
  async create(projectId: string, data: Omit<MockDefinition, 'id' | 'projectId'>) {
    const mock = { ...data, id: randomUUID(), projectId };
    await updateJsonArray<MockDefinition>(this.file(projectId), [], rows => {
      if (rows.some(row => row.method === mock.method && row.path === mock.path)) throw new ValidationError('Mock route already exists');
      return [...rows, mock];
    });
    return mock;
  }
  async remove(projectId: string, id: string) {
    let found = false;
    await updateJsonArray<MockDefinition>(this.file(projectId), [], rows => rows.filter(row => {
      if (row.id === id && row.projectId === projectId) { found = true; return false; } return true;
    }));
    return found;
  }
}
