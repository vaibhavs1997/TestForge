import { workspaceDirectories, readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';
// BusinessRuleRepository - File-based repository implementation for Business Rules
import * as path from 'path';
import { BusinessRule } from '../../domain/knowledge/BusinessRuleEntity.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'knowledge');
}

export class BusinessRuleRepository {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getFilePath(projectId: string, fileName: string): string {
    return path.join(this.getProjectDir(projectId), fileName);
  }

  async create(rule: BusinessRule): Promise<BusinessRule> {
    const filePath = this.getFilePath(rule.projectId, 'business-rules.json');
    const items = await this.readItems(filePath);
    items.push(rule);
    await writeJsonArray(filePath, items);
    return rule;
  }

  async update(id: string, data: Partial<BusinessRule>): Promise<BusinessRule> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId, 'business-rules.json');
      const items = await this.readItems(filePath);
      const index = items.findIndex((r: BusinessRule) => r.id === id);
      if (index !== -1) {
        const updated = { ...items[index], ...data, updatedAt: Date.now() };
        items[index] = updated;
        await writeJsonArray(filePath, items);
        return updated;
      }
    }
    throw new Error(`Business Rule with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId, 'business-rules.json');
      const items = await this.readItems(filePath);
      const filtered = items.filter((r: BusinessRule) => r.id !== id);
      if (filtered.length !== items.length) {
        await writeJsonArray(filePath, filtered);
        return;
      }
    }
  }

  async findById(id: string): Promise<BusinessRule | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId, 'business-rules.json');
      const items = await this.readItems(filePath);
      const rule = items.find((r: BusinessRule) => r.id === id);
      if (rule) return rule;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<BusinessRule[]> {
    const filePath = this.getFilePath(projectId, 'business-rules.json');
    return this.readItems(filePath);
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const filePath = this.getFilePath(projectId, 'business-rules.json');
    const items = await this.readItems(filePath);
    return items.some((r: BusinessRule) => r.name.toLowerCase() === name.toLowerCase());
  }

  async list(): Promise<BusinessRule[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allItems: BusinessRule[] = [];
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId, 'business-rules.json');
      const items = await this.readItems(filePath);
      allItems.push(...items);
    }
    return allItems;
  }

  private async readItems(filePath: string): Promise<BusinessRule[]> {
    const rules = await readJsonArray<BusinessRule>(filePath);
    return rules.filter((rule) => rule && typeof rule.name === 'string' && rule.name.trim().length > 0);
  }
}

export default BusinessRuleRepository;
