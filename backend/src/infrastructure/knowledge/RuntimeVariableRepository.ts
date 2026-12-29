import { workspaceDirectories, readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';
// RuntimeVariableRepository - File-based repository implementation for Runtime Variables
import * as path from 'path';
import { RuntimeVariable } from '../../domain/knowledge/RuntimeVariableEntity.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'knowledge');
}

export class RuntimeVariableRepository {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'runtime-variables.json');
  }

  async create(variable: RuntimeVariable): Promise<RuntimeVariable> {
    const filePath = this.getFilePath(variable.projectId);
    const items = await this.readItems(filePath);
    items.push(variable);
    await writeJsonArray(filePath, items);
    return variable;
  }

  async update(id: string, data: Partial<RuntimeVariable>): Promise<RuntimeVariable> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const index = items.findIndex((v: RuntimeVariable) => v.id === id);
      if (index !== -1) {
        const updated = { ...items[index], ...data, updatedAt: Date.now() };
        items[index] = updated;
        await writeJsonArray(filePath, items);
        return updated;
      }
    }
    throw new Error(`Runtime Variable with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const filtered = items.filter((v: RuntimeVariable) => v.id !== id);
      if (filtered.length !== items.length) {
        await writeJsonArray(filePath, filtered);
        return;
      }
    }
  }

  async findById(id: string): Promise<RuntimeVariable | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const variable = items.find((v: RuntimeVariable) => v.id === id);
      if (variable) return variable;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<RuntimeVariable[]> {
    const filePath = this.getFilePath(projectId);
    return this.readItems(filePath);
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const filePath = this.getFilePath(projectId);
    const items = await this.readItems(filePath);
    return items.some((v: RuntimeVariable) => v.name.toLowerCase() === name.toLowerCase());
  }

  async list(): Promise<RuntimeVariable[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allItems: RuntimeVariable[] = [];
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      allItems.push(...items);
    }
    return allItems;
  }

  private async readItems(filePath: string): Promise<RuntimeVariable[]> {
    const variables = await readJsonArray<RuntimeVariable>(filePath);
    return variables.filter((variable) => variable && typeof variable.name === 'string' && variable.name.trim().length > 0);
  }
}

export default RuntimeVariableRepository;
