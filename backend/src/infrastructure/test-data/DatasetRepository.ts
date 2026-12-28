// DatasetRepository - File-based repository implementation
import * as fs from 'fs';
import * as path from 'path';
import { DatasetEntity } from '../../domain/test-data/DatasetEntity.js';
import { readJsonArray, updateJsonArray } from '../persistence/JsonFileStore.js';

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

  private ensureProjectDir(projectId: string): void {
    const dir = this.getProjectDir(projectId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  async create(dataset: DatasetEntity): Promise<DatasetEntity> {
    this.ensureProjectDir(dataset.projectId);
    const filePath = this.getDatasetsFilePath(dataset.projectId);
    await updateJsonArray<DatasetEntity>(filePath, [], current => [...current, dataset]);
    return dataset;
  }

  async update(id: string, data: Partial<DatasetEntity>): Promise<DatasetEntity> {
    const projectIds = this.listProjectIds();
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
    const projectIds = this.listProjectIds();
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
    const projectIds = this.listProjectIds();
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
    const projectIds = this.listProjectIds();
    const allDatasets: DatasetEntity[] = [];
    for (const projectId of projectIds) {
      const datasets = await this.readDatasets(projectId);
      allDatasets.push(...datasets);
    }
    return allDatasets;
  }

  private listProjectIds(): string[] {
    if (!fs.existsSync(getDataRoot())) return [];
    return fs.readdirSync(getDataRoot()).filter(name => {
      const fullPath = path.join(getDataRoot(), name);
      return fs.statSync(fullPath).isDirectory();
    });
  }

  private async readDatasets(projectId: string): Promise<DatasetEntity[]> {
    const filePath = this.getDatasetsFilePath(projectId);
    return readJsonArray(filePath);
  }
}

export default DatasetRepository;