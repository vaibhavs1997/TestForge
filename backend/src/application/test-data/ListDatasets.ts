// ListDatasets - Application Use Case
import type { IDatasetRowRepository } from '../../domain/test-data/DatasetRowRepository.js';
import type { ColumnRepository } from '../../domain/test-data/ColumnRepository.js';
import { DatasetRepository } from '../../domain/test-data/DatasetRepository.js';

export class ListDatasets {
  constructor(private readonly datasetRepository: DatasetRepository,
    private readonly rows: Pick<IDatasetRowRepository, 'listByProject'>,
    private readonly columns: ColumnRepository) {}

  async execute(params: {
    projectId?: string;
  }): Promise<any[]> {
    if (params.projectId) {
      const datasets = await this.datasetRepository.findByProject(params.projectId);
      const counts = new Map<string, number>();
      for (const row of await this.rows.listByProject(params.projectId)) {
        if (row.projectId === params.projectId) counts.set(row.datasetId, (counts.get(row.datasetId) ?? 0) + 1);
      }
      return Promise.all(datasets.map(async dataset => ({
        ...dataset, rowCount: counts.get(dataset.id) ?? 0,
        columnCount: (await this.columns.findByDataset(dataset.id)).length,
      })));
    }
    return this.datasetRepository.list();
  }
}

export default ListDatasets;