import { workspaceDirectories, readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';
// KnowledgeFlowRepository - File-based repository implementation
import * as path from 'path';
import { KnowledgeFlowEntity } from '../../domain/knowledge/KnowledgeFlowEntity.js';
import { VersionService } from '../../application/versioning/VersionService.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'knowledge');
}

export class KnowledgeFlowRepository {
  constructor(private readonly versionService?: VersionService) {}
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getFlowsFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'flows.json');
  }

  async create(flow: KnowledgeFlowEntity): Promise<KnowledgeFlowEntity> {
    const filePath = this.getFlowsFilePath(flow.projectId);
    const flows = await this.readFlows(flow.projectId);
    flows.push(flow);
    await writeJsonArray(filePath, flows);
    return flow;
  }

  async update(id: string, data: Partial<KnowledgeFlowEntity>): Promise<KnowledgeFlowEntity> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const flows = await this.readFlows(projectId);
      const index = flows.findIndex(f => f.id === id);
      if (index !== -1) {
        const updated = { ...flows[index], ...data, updatedAt: Date.now() };
        flows[index] = updated;
        const filePath = this.getFlowsFilePath(projectId);
        await writeJsonArray(filePath, flows);
        return updated;
      }
    }
    throw new Error(`Flow with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const flows = await this.readFlows(projectId);
      const filtered = flows.filter(f => f.id !== id);
      if (filtered.length !== flows.length) {
        const filePath = this.getFlowsFilePath(projectId);
        await writeJsonArray(filePath, filtered);
        return;
      }
    }
  }

  async findById(id: string): Promise<KnowledgeFlowEntity | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const flows = await this.readFlows(projectId);
      const flow = flows.find(f => f.id === id);
      if (flow) return flow;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<KnowledgeFlowEntity[]> {
    return this.readFlows(projectId);
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const flows = await this.readFlows(projectId);
    return flows.some(f => f.name.toLowerCase() === name.toLowerCase());
  }

  async list(): Promise<KnowledgeFlowEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allFlows: KnowledgeFlowEntity[] = [];
    for (const projectId of projectIds) {
      const flows = await this.readFlows(projectId);
      allFlows.push(...flows);
    }
    return allFlows;
  }

  private async readFlows(projectId: string): Promise<KnowledgeFlowEntity[]> {
    const filePath = this.getFlowsFilePath(projectId);
    const flows = await readJsonArray<KnowledgeFlowEntity>(filePath);
    return flows.filter((flow) => flow && typeof flow.name === 'string' && flow.name.trim().length > 0);
  }
}

export default KnowledgeFlowRepository;
