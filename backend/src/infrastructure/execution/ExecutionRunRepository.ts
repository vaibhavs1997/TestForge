import { ExecutionHistoryRepository } from './ExecutionHistoryRepository.js';
import { workspaceDirectories, readJsonArray, updateJsonArray } from '../persistence/WorkspaceStore.js';
// ExecutionRunRepository - File-based repository implementation
import * as path from 'path';
import { ExecutionRunEntity } from '../../domain/execution/ExecutionRunEntity.js';

function cloneForStorage<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'executions');
}

export class ExecutionRunRepository {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getRunsFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'runs.json');
  }

  async create(run: ExecutionRunEntity): Promise<ExecutionRunEntity> {
    const filePath = this.getRunsFilePath(run.projectId);
    const stored = cloneForStorage(run);
    await updateJsonArray<ExecutionRunEntity>(filePath, [], (items) => [...items, stored]);
    await new ExecutionHistoryRepository().append(stored);
    return stored;
  }

  async update(id: string, data: Partial<ExecutionRunEntity>): Promise<ExecutionRunEntity> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getRunsFilePath(projectId);
      let updated: ExecutionRunEntity | null = null;
      await updateJsonArray<ExecutionRunEntity>(filePath, [], (items) => {
        const index = items.findIndex((r) => r.id === id);
        if (index === -1) {
          return items;
        }
        updated = {
          ...items[index],
          ...cloneForStorage(data),
          // Approved input definitions are captured at creation and never replaced.
          suiteSnapshot: items[index].suiteSnapshot,
          testCaseReferences: items[index].testCaseReferences,
          dependencyGraph: items[index].dependencyGraph,
          updatedAt: Date.now(),
        };
        const next = [...items];
        next[index] = updated;
        return next;
      });
      if (updated) {
        await new ExecutionHistoryRepository().append(updated);
        return updated;
      }
    }
    throw new Error(`Execution Run with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const items = await this.readRuns(projectId);
      const next = items.filter((run) => run.id !== id);
      if (next.length !== items.length) {
        await updateJsonArray<ExecutionRunEntity>(this.getRunsFilePath(projectId), [], () => next);
        return;
      }
    }
    throw new Error(`Execution Run with id ${id} not found`);
  }

  async deleteByProject(projectId: string): Promise<number> {
    const items = await this.readRuns(projectId);
    if (items.length === 0) return 0;
    await updateJsonArray<ExecutionRunEntity>(this.getRunsFilePath(projectId), [], () => []);
    return items.length;
  }

  async findById(id: string): Promise<ExecutionRunEntity | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const items = await this.readRuns(projectId);
      const run = items.find(r => r.id === id);
      if (run) return run;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<ExecutionRunEntity[]> {
    const items = await this.readRuns(projectId);
    return Array.isArray(items) ? items : [];
  }

  async findByRequirement(requirementId: string): Promise<ExecutionRunEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const results: ExecutionRunEntity[] = [];
    for (const projectId of projectIds) {
      const items = await this.readRuns(projectId);
      const filtered = items.filter(r => r.requirementId === requirementId);
      results.push(...filtered);
    }
    return results;
  }

  async list(): Promise<ExecutionRunEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allItems: ExecutionRunEntity[] = [];
    for (const projectId of projectIds) {
      const items = await this.readRuns(projectId);
      allItems.push(...items);
    }
    return allItems;
  }

  private async readRuns(projectId: string): Promise<ExecutionRunEntity[]> {
    const filePath = this.getRunsFilePath(projectId);
    return readJsonArray(filePath);
  }
}

export default ExecutionRunRepository;
