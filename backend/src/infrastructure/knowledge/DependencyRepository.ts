import { workspaceDirectories, readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';
// DependencyRepository - File-based repository implementation for Dependencies
import * as path from 'path';
import { Dependency } from '../../domain/knowledge/DependencyEntity.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'knowledge');
}

export class DependencyRepository {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'dependencies.json');
  }

  async create(dependency: Dependency): Promise<Dependency> {
    const filePath = this.getFilePath(dependency.projectId);
    const items = await this.readItems(filePath);
    items.push(dependency);
    await writeJsonArray(filePath, items);
    return dependency;
  }

  async update(id: string, data: Partial<Dependency>): Promise<Dependency> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const index = items.findIndex((d: Dependency) => d.id === id);
      if (index !== -1) {
        const updated = { ...items[index], ...data, updatedAt: Date.now() };
        items[index] = updated;
        await writeJsonArray(filePath, items);
        return updated;
      }
    }
    throw new Error(`Dependency with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const filtered = items.filter((d: Dependency) => d.id !== id);
      if (filtered.length !== items.length) {
        await writeJsonArray(filePath, filtered);
        return;
      }
    }
  }

  async findById(id: string): Promise<Dependency | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const dep = items.find((d: Dependency) => d.id === id);
      if (dep) return dep;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<Dependency[]> {
    const filePath = this.getFilePath(projectId);
    return this.readItems(filePath);
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const filePath = this.getFilePath(projectId);
    const items = await this.readItems(filePath);
    return items.some((d: Dependency) => d.name.toLowerCase() === name.toLowerCase());
  }

  async list(): Promise<Dependency[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allItems: Dependency[] = [];
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      allItems.push(...items);
    }
    return allItems;
  }

  private async readItems(filePath: string): Promise<Dependency[]> {
    const dependencies = await readJsonArray<Dependency>(filePath);
    return dependencies.filter((dependency) => dependency && typeof dependency.name === 'string' && dependency.name.trim().length > 0);
  }
}

export default DependencyRepository;
