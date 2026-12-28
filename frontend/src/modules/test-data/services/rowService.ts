// Row service for Dataset Row management
import { AxiosProgressEvent } from 'axios';
import { ApiClient } from '../../../services/ApiClient';
import type { DatasetRow, CreateRowInput } from '../types';
import type { ImportResult, ImportTemplate, ColumnMapping } from '../types/import';
import type { DatasetRowDto } from '../../../types/moduleContracts';
import { normalizeDatasetRow } from '../../../utils/moduleAdapters';

class RowService extends ApiClient<DatasetRowDto> {
  constructor() {
    super('/projects/:projectId/test-data/rows');
  }

  async listRows(projectId: string, datasetId: string): Promise<DatasetRow[]> {
    return (await this.list(projectId, { datasetId })).map(normalizeDatasetRow);
  }

  async listPage(projectId: string, datasetId: string, options: {
    offset: number; limit: number; search: string; sortBy: string; direction: 'asc' | 'desc';
  }): Promise<{ items: DatasetRow[]; total: number }> {
    const page = await this.getCustom<{ items: DatasetRowDto[]; total: number }>(
      '/projects/' + projectId + '/test-data/rows', { datasetId, ...options }
    );
    return { ...page, items: page.items.map(normalizeDatasetRow) };
  }

  async checkUnique(projectId: string, datasetId: string, rowId: string, field: string, value: string): Promise<boolean> {
    const result = await this.post<{ duplicate: boolean }>(
      '/projects/' + projectId + '/test-data/rows/check-unique', { datasetId, rowId, field, value }
    );
    return result.duplicate;
  }

  async reserveRow(projectId: string, datasetId: string, consumerId: string): Promise<DatasetRow> {
    return normalizeDatasetRow(await this.post(`/projects/${projectId}/test-data/rows/reserve`, { datasetId, consumerId }));
  }

  async getRow(projectId: string, rowId: string): Promise<DatasetRow> {
    return normalizeDatasetRow(await this.get(projectId, rowId));
  }

  async createRow(projectId: string, input: CreateRowInput): Promise<DatasetRow> {
    return normalizeDatasetRow(await this.create(projectId, input));
  }

  async updateRow(projectId: string, rowId: string, values: Record<string, any>): Promise<DatasetRow> {
    return normalizeDatasetRow(await this.patch(projectId, rowId, { values }));
  }

  async deleteRow(projectId: string, rowId: string): Promise<void> {
    return this.delete(projectId, rowId);
  }

  async importData(
    projectId: string,
    datasetId: string,
    file: File,
    options: {
      mode: 'append' | 'replace' | 'skipDuplicates';
      onError: 'stop' | 'continue';
      skipEmptyRows: boolean;
    }
  ): Promise<ImportResult> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', options.mode);
    formData.append('onError', options.onError);
    formData.append('skipEmptyRows', String(options.skipEmptyRows));

    const path = `/projects/${projectId}/test-data/datasets/${datasetId}/import`;
    // Let the browser set multipart boundary (do not set Content-Type manually).
    return this.post(path, formData);
  }

  async getImportTemplate(projectId: string, datasetId: string): Promise<ImportTemplate> {
    const path = `/projects/${projectId}/test-data/datasets/${datasetId}/import/template`;
    return this.getCustom(path);
  }
}

export const rowService = new RowService();

export default rowService;
