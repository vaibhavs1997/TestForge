import { workspaceDirectories, readJsonArray, updateJsonArray, readDatasetRowPage, readDatasetRowDuplicate, writeDatasetRows, changeDatasetRow, removeDatasetRow, claimDatasetRow, findDatasetRow } from '../persistence/WorkspaceStore.js';
// DatasetRowRepository - File-based repository implementation for Dataset Rows
import { pageRows, type RowPageOptions } from '../../application/test-data/RowPage.js';
import { randomUUID } from 'node:crypto';
import * as path from 'path';
import { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';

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

  async create(row: Omit<DatasetRowEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<DatasetRowEntity> {
    const filePath = this.getFilePath(row.projectId);
    const now = Date.now();
    const newRow: DatasetRowEntity = {
      ...row,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    if (!(await writeDatasetRows(row.projectId, [newRow])))
      await updateJsonArray<DatasetRowEntity>(filePath, [], current => [...current, newRow]);
    return newRow;
  }

  async createMany(projectId: string, datasetId: string, values: Record<string, unknown>[]): Promise<DatasetRowEntity[]> {
    const now = Date.now();
    const rows = values.map(value => ({ id: randomUUID(), projectId, datasetId, values: value, createdAt: now, updatedAt: now }));
    if (!(await writeDatasetRows(projectId, rows)))
      await updateJsonArray<DatasetRowEntity>(this.getFilePath(projectId), [], current => [...current, ...rows]);
    return rows;
  }

  async update(id: string, data: Partial<Omit<DatasetRowEntity, 'id' | 'projectId' | 'datasetId' | 'createdAt'>>): Promise<DatasetRowEntity> {
    const changed = await changeDatasetRow(id, { ...data, updatedAt: Date.now() });
    if (changed) {
      if (!changed.row) throw new Error(`Dataset Row with id ${id} not found`);
      return changed.row;
    }
    const projectIds = await workspaceDirectories(getDataRoot());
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
    if (await removeDatasetRow(id)) return;
    const projectIds = await workspaceDirectories(getDataRoot());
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
    const found = await findDatasetRow(id);
    if (found) return found.row;
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const row = items.find((r: DatasetRowEntity) => r.id === id);
      if (row) return row;
    }
    return null;
  }

  async list(datasetId: string): Promise<DatasetRowEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const results: DatasetRowEntity[] = [];
    for (const projectId of projectIds) {
      const filePath = this.getFilePath(projectId);
      const items = await this.readItems(filePath);
      const rows = items.filter((r: DatasetRowEntity) => r.datasetId === datasetId);
      results.push(...rows);
    }
    return results;
  }

  async hasDuplicate(projectId: string, datasetId: string, rowId: string, field: string, value: string | number | boolean) {
    const duplicate = await readDatasetRowDuplicate(projectId, datasetId, rowId, field, value);
    if (duplicate !== null) return duplicate;
    const rows = await this.listByProject(projectId);
    return rows.some(row => row.datasetId === datasetId && row.id !== rowId && row.values[field] === value);
  }

  async listPage(projectId: string, datasetId: string, options: RowPageOptions) {
    const page = await readDatasetRowPage(projectId, datasetId, options);
    if (page) return page;
    const rows = (await this.listByProject(projectId)).filter(row => row.datasetId === datasetId);
    return pageRows(rows, options);
  }

  async listByProject(projectId: string): Promise<DatasetRowEntity[]> {
    const filePath = this.getFilePath(projectId);
    return this.readItems(filePath);
  }

  async reserveFirstAvailable(projectId: string, datasetId: string, consumerId: string): Promise<DatasetRowEntity | null> {
    const claimed = await claimDatasetRow(projectId, datasetId, consumerId);
    if (claimed) return claimed.row;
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

  private async readItems(filePath: string): Promise<DatasetRowEntity[]> {
    return readJsonArray(filePath);
  }
}

export default DatasetRowRepository;
