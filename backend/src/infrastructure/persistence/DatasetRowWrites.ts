import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

/** Called inside the existing workspace write transaction and writer lock. */
export async function insertDatasetRows(client: PostgresClient, projectId: string, rows: DatasetRowEntity[]): Promise<void> {
  if (!rows.length) return;
  if (rows.some(row => row.projectId !== projectId)) throw new Error('Project ownership mismatch.');
  await client.query(`
    INSERT INTO testforge.workspace_records(collection, scope, ordinal, project_id, payload)
    SELECT 'test-data/rows', $1, COALESCE((
      SELECT max(ordinal)+1 FROM testforge.workspace_records WHERE collection='test-data/rows' AND scope=$1
    ),0) + (position-1)::integer, $1, entry
    FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS entries(entry,position)
  `, [projectId, JSON.stringify(rows)]);
}
