// DatasetRowRepository - File-based repository implementation for Dataset Rows
import { randomUUID } from 'node:crypto';
import * as fs from 'fs';
import * as path from 'path';
import { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import { readJsonArray, updateJsonArray } from '../persistence/JsonFileStore.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'test-data');
}

export class DatasetRowRepository {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'rows.json');
  }

  private ensureProjectDir(projectId: string): void {
    const dir = this.getProjectDir(projectId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  async create(row: Omit<DatasetRowEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<DatasetRowEntity> {
    this.ensureProjectDir(row.projectId);
    const filePath = this.getFilePath(row.projectId);
    const now = Date.now();
    const newRow: DatasetRowEntity = {
      ...row,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    await updateJsonArray<DatasetRowEntity>(filePath, [], current => [...current, newRow]);
    return newRow;
  }

  async update(id: string, data: Partial<Omit<DatasetRowEntity, 'id' | 'projectId' | 'datasetId' | 'createdAt'>>): Promise<DatasetRowEntity> {
    const projectIds = this.listProjectIds();
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const index = items.findIndex((r: DatasetRowEntity) => r.id === id);
      if (index !== -1) {
        const saved = await updateJsonArray<DatasetRowEntity>(this.getFilePath(projectId), [], current => {
          const position = current.findIndex(item => item.id === id);
          if (position < 0) throw new Error('DatasetRow no longer exists');
          current[position] = { ...current[position], ...data, updatedAt: Date.now() };
          return current;
        });
        return saved.find(item => item.id === id)!;
      }
    }
    throw new Error(`Dataset Row with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = this.listProjectIds();
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const filtered = items.filter((r: DatasetRowEntity) => r.id !== id);
      if (filtered.length !== items.length) {
        await updateJsonArray<DatasetRowEntity>(filePath, [], current => current.filter(item => item.id !== id));
        return;
      }
    }
  }

  async findById(id: string): Promise<DatasetRowEntity | null> {
    const projectIds = this.listProjectIds();
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const row = items.find((r: DatasetRowEntity) => r.id === id);
      if (row) return row;
    }
    return null;
  }

  async list(datasetId: string): Promise<DatasetRowEntity[]> {
    const projectIds = this.listProjectIds();
    const results: DatasetRowEntity[] = [];
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const rows = items.filter((r: DatasetRowEntity) => r.datasetId === datasetId);
      results.push(...rows);
    }
    return results;
  }

  async listByProject(projectId: string): Promise<DatasetRowEntity[]> {
    const filePath = this.getFilePath(projectId);
    return this.readItems(filePath);
  }

  async reserveFirstAvailable(projectId: string, datasetId: string, consumerId: string): Promise<DatasetRowEntity | null> {
    this.ensureProjectDir(projectId);
    let reserved: DatasetRowEntity | null = null;
    await updateJsonArray<DatasetRowEntity>(this.getFilePath(projectId), [], rows => {
      const index = rows.findIndex(row => row.datasetId === datasetId && !row.reservedBy);
      if (index >= 0) {
        reserved = { ...rows[index], reservedBy: consumerId, reservedAt: Date.now(), updatedAt: Date.now() };
        rows[index] = reserved;
      }
      return rows;
    });
    return reserved;
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const filePath = this.getFilePath(projectId);
    const items = await this.readItems(filePath);
    return items.some((r: DatasetRowEntity) => {
      const value = Object.values(r.values)[0];
      return String(value).toLowerCase() === name.toLowerCase();
    });
  }

  private listProjectIds(): string[] {
    if (!fs.existsSync(getDataRoot())) return [];
    return fs.readdirSync(getDataRoot()).filter((name) => {
      const fullPath = path.join(getDataRoot(), name);
      return fs.statSync(fullPath).isDirectory();
    });
  }

  private async readItems(filePath: string): Promise<DatasetRowEntity[]> {
    return readJsonArray(filePath);
  }
}

export default DatasetRowRepository;
