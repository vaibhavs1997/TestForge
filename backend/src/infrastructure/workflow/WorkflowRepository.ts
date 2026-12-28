import { NotFoundError } from '../../shared/errors.js';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJsonArray, updateJsonArray } from '../persistence/WorkspaceStore.js';
import type { WorkflowDefinition, WorkflowNode } from '../../domain/workflow/Workflow.js';

export class WorkflowRepository {
  private file(projectId: string) {
    if (!/^[\w-]{1,128}$/.test(projectId)) throw new Error('Invalid project identifier');
    return path.join(process.cwd(), 'data', 'automation', projectId, 'workflows.json');
  }
  async list(projectId: string) { return (await readJsonArray<WorkflowDefinition>(this.file(projectId))).filter(row => row.projectId === projectId); }
  async save(projectId: string, data: { name: string; nodes: WorkflowNode[] }, id?: string) {
    let result: WorkflowDefinition | undefined;
    await updateJsonArray<WorkflowDefinition>(this.file(projectId), [], rows => {
      const old = id ? rows.find(row => row.id === id && row.projectId === projectId) : undefined;
      if (id && !old) throw new NotFoundError('Workflow not found');
      result = { ...data, id: old?.id ?? randomUUID(), projectId, createdAt: old?.createdAt ?? Date.now(), updatedAt: Date.now() };
      return [...rows.filter(row => row.id !== result!.id || row.projectId !== projectId), result];
    });
    return result!;
  }
  async remove(projectId: string, id: string) {
    let found = false;
    await updateJsonArray<WorkflowDefinition>(this.file(projectId), [], rows => rows.filter(row => {
      if (row.id === id && row.projectId === projectId) { found = true; return false; } return true;
    }));
    return found;
  }
}
