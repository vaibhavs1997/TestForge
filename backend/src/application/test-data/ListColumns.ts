// ListColumns - Application Use Case
import type { DatasetRepository } from '../../domain/test-data/DatasetRepository.js';
import { ColumnRepository } from '../../domain/test-data/ColumnRepository.js';

export class ListColumns {
  constructor(private readonly columnRepository: ColumnRepository, private readonly datasets: DatasetRepository) {}

  async execute(params: {
    projectId: string;
    datasetId?: string;
  }): Promise<any[]> {
    const owned = await this.datasets.findByProject(params.projectId);
    const ids = owned.filter(d => !params.datasetId || d.id === params.datasetId).map(d => d.id);
    return (await Promise.all(ids.map(id => this.columnRepository.findByDataset(id)))).flat();
  }
}

export default ListColumns;