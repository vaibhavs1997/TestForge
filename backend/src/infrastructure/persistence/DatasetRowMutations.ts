import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

export async function updateDatasetRow(client: PostgresClient, id: string, patch: Partial<DatasetRowEntity>) {
  const result = await client.query<{ payload: DatasetRowEntity }>(`
    UPDATE testforge.workspace_records
    SET payload = payload || $2::jsonb
    WHERE collection='test-data/rows' AND (scope, ordinal) = (
      SELECT scope, ordinal FROM testforge.workspace_records
      WHERE collection='test-data/rows' AND payload->>'id'=$1 ORDER BY scope, ordinal LIMIT 1
    ) RETURNING payload
  `, [id, JSON.stringify(patch)]);
  return result.rows[0]?.payload ?? null;
}
export async function deleteDatasetRow(client: PostgresClient, id: string) {
  await client.query(`DELETE FROM testforge.workspace_records
    WHERE collection='test-data/rows' AND (scope, ordinal) = (
      SELECT scope, ordinal FROM testforge.workspace_records
      WHERE collection='test-data/rows' AND payload->>'id'=$1 ORDER BY scope, ordinal LIMIT 1
    )`, [id]);
}
export async function reserveDatasetRow(client: PostgresClient, projectId: string, datasetId: string, consumerId: string) {
  const now = Date.now();
  const result = await client.query<{ payload: DatasetRowEntity }>(`
    UPDATE testforge.workspace_records
    SET payload = payload || $3::jsonb
    WHERE collection='test-data/rows' AND scope=$1 AND project_id=$1 AND ordinal = (
      SELECT ordinal FROM testforge.workspace_records
      WHERE collection='test-data/rows' AND scope=$1 AND project_id=$1
        AND payload->>'datasetId'=$2 AND COALESCE(payload->>'reservedBy','')=''
      ORDER BY ordinal LIMIT 1 FOR UPDATE
    ) RETURNING payload
  `, [projectId, datasetId, JSON.stringify({ reservedBy: consumerId, reservedAt: now, updatedAt: now })]);
  return result.rows[0]?.payload ?? null;
}
