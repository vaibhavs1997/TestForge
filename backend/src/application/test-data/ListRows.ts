// ListRows - Application Use Case for listing Dataset Rows
import { DatasetRowRepository } from '../../infrastructure/test-data/DatasetRowRepository.js';

export class ListRows {
  constructor(private readonly datasetRowRepository: DatasetRowRepository) {}

  async execute(datasetId: string, projectId?: string): Promise<any[]> {
    if (!datasetId) {
      throw new Error('datasetId is required');
    }
    if (projectId) return (await this.datasetRowRepository.listByProject(projectId)).filter(row => row.datasetId === datasetId);
    return this.datasetRowRepository.list(datasetId);
  }
}

export default ListRows;