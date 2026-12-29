import { workspaceDirectories, readJsonArray, updateJsonArray } from '../persistence/WorkspaceStore.js';
// DatasetRepository - File-based repository implementation
import * as path from 'path';
import { DatasetEntity } from '../../domain/test-data/DatasetEntity.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'test-data');
}

export class DatasetRepository {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getDatasetsFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'datasets.json');
  }

  async create(dataset: DatasetEntity): Promise<DatasetEntity> {
    const filePath = this.getDatasetsFilePath(dataset.projectId);
    await updateJsonArray<DatasetEntity>(filePath, [], current => [...current, dataset]);
    return dataset;
  }

  async update(id: string, data: Partial<DatasetEntity>): Promise<DatasetEntity> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const datasets = await this.readDatasets(projectId);
      const index = datasets.findIndex(d => d.id === id);
      if (index !== -1) {
        const saved = await updateJsonArray<DatasetEntity>(this.getDatasetsFilePath(projectId), [], current => {
          const position = current.findIndex(item => item.id === id);
          if (position < 0) throw new Error('Dataset no longer exists');
          current[position] = { ...current[position], ...data, updatedAt: Date.now() };
          return current;
        });
        return saved.find(item => item.id === id)!;
      }
    }
    throw new Error(`Dataset with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const datasets = await this.readDatasets(projectId);
      const filtered = datasets.filter(d => d.id !== id);
      if (filtered.length !== datasets.length) {
        const filePath = this.getDatasetsFilePath(projectId);
        await updateJsonArray<DatasetEntity>(filePath, [], current => current.filter(item => item.id !== id));
        return;
      }
    }
  }

  async findById(id: string): Promise<DatasetEntity | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const datasets = await this.readDatasets(projectId);
      const dataset = datasets.find(d => d.id === id);
      if (dataset) return dataset;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<DatasetEntity[]> {
    return this.readDatasets(projectId);
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const datasets = await this.readDatasets(projectId);
    return datasets.some(d => d.name.toLowerCase() === name.toLowerCase());
  }

  async list(): Promise<DatasetEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allDatasets: DatasetEntity[] = [];
    for (const projectId of projectIds) {
      const datasets = await this.readDatasets(projectId);
      allDatasets.push(...datasets);
    }
    return allDatasets;
  }

  private async readDatasets(projectId: string): Promise<DatasetEntity[]> {
    const filePath = this.getDatasetsFilePath(projectId);
    return readJsonArray(filePath);
  }
}

export default DatasetRepository;